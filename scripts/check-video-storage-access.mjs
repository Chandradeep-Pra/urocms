import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { JWT } from "google-auth-library";
import { Storage } from "@google-cloud/storage";

export const requiredStoragePermissions = [
  "storage.buckets.get", "storage.objects.create", "storage.objects.get",
  "storage.objects.delete", "storage.objects.list",
];

export function readDeployedStorageEnv({
  project = "proud-woods-489814-s6", region = "asia-south1",
  service = "urologics-web", revision,
} = {}, { run = spawnSync } = {}) {
  // Capture configuration in memory: gcloud output can contain credentials.
  const capture = (args) => {
    const result = run("gcloud", args, {
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: false,
      timeout: 30_000, maxBuffer: 4 * 1024 * 1024,
    });
    if (result.error || result.status !== 0) {
      throw new Error("Could not read deployed Storage configuration. Check gcloud authentication and configuration/secret access.");
    }
    return result.stdout;
  };
  let resource;
  try {
    resource = JSON.parse(capture(["run", revision ? "revisions" : "services", "describe",
      revision || service, "--project", project, "--region", region, "--format=json"]));
  } catch {
    throw new Error("Could not read deployed Storage configuration. Check gcloud authentication and configuration/secret access.");
  }
  const entries = resource.spec?.template?.spec?.containers?.[0]?.env
    || resource.spec?.containers?.[0]?.env
    || resource.template?.containers?.[0]?.env
    || resource.containers?.[0]?.env;
  if (!Array.isArray(entries)) throw new Error("Cloud Run configuration has no container environment.");
  const env = {};
  for (const name of ["GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL", "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY", "GOOGLE_APPLICATION_CREDENTIALS_JSON", "GOOGLE_CLOUD_STORAGE_BUCKET", "CERTIFICATE_STORAGE_BUCKET", "FIREBASE_STORAGE_BUCKET", "FIREBASE_PROJECT_ID", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY"]) {
    const entry = entries.find(item => item.name === name);
    if (!entry) continue;
    if (typeof entry.value === "string") {
      env[name] = entry.value;
      continue;
    }
    const secret = entry.valueFrom?.secretKeyRef || entry.valueSource?.secretKeyRef;
    const secretName = secret?.name || secret?.secret;
    const version = secret?.key || secret?.version;
    if (!secretName || !version) throw new Error(`Cannot resolve deployed setting: ${name}`);
    const qualified = /^projects\/([^/]+)\/secrets\/([^/]+)$/.exec(secretName);
    env[name] = capture(["secrets", "versions", "access", version, "--secret",
      qualified ? qualified[2] : secretName, "--project", qualified ? qualified[1] : project]);
  }
  return env;
}

// Bucket access alone does not prove the Drive source is readable.
export async function checkDriveAccess(env, Client = JWT) {
  const email = env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const key = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!email || email === env.FIREBASE_CLIENT_EMAIL || !key?.includes("-----BEGIN PRIVATE KEY-----") || !key.includes("-----END PRIVATE KEY-----")) {
    throw new Error("Restore the dedicated Drive service account and private key on Cloud Run before deploying.");
  }
  try {
    const client = new Client({ email, key, scopes: ["https://www.googleapis.com/auth/drive.readonly"] });
    const { data } = await client.request({
      url: "https://www.googleapis.com/drive/v3/files", timeout: 15000,
      params: { q: "trashed = false and mimeType contains 'video/'", supportsAllDrives: true,
        includeItemsFromAllDrives: true, fields: "files(capabilities/canDownload)", pageSize: 100 },
    });
    if (!data.files?.some(file => file.capabilities?.canDownload)) throw new Error();
  } catch {
    throw new Error("Drive preflight failed. Check the Drive credentials and video sharing before deploying.");
  }
}

export async function checkStorageAccess(env, { StorageClient = Storage } = {}) {
  let credentials;
  try { credentials = JSON.parse(env.GOOGLE_APPLICATION_CREDENTIALS_JSON || ""); }
  catch { throw new Error("Deployed GOOGLE_APPLICATION_CREDENTIALS_JSON is missing or invalid JSON."); }
  if (["project_id", "client_email", "private_key"].some(key => typeof credentials?.[key] !== "string" || !credentials[key].trim())) {
    throw new Error("Deployed Storage credentials require project_id, client_email and private_key.");
  }
  const bucketName = (env.GOOGLE_CLOUD_STORAGE_BUCKET?.trim() || env.FIREBASE_STORAGE_BUCKET?.trim() || "")
    .replace(/^gs:\/\//, "").replace(/\/+$/, "");
  if (!bucketName) throw new Error("Deployed video storage bucket is not configured.");
  const client = new StorageClient({ projectId: credentials.project_id,
    credentials: { client_email: credentials.client_email, private_key: credentials.private_key.replace(/\\n/g, "\n") } });
  const bucket = client.bucket(bucketName);
  let permissions;
  try { [permissions] = await bucket.iam.testPermissions(requiredStoragePermissions); }
  catch { throw new Error(`Could not verify Storage permissions on ${bucketName}. Deployment stopped.`); }
  const missing = requiredStoragePermissions.filter(permission => permissions?.[permission] !== true);
  if (missing.length) {
    throw new Error(`Storage preflight failed for ${credentials.client_email} on ${bucketName}: missing ${missing.join(", ")}. Deployment stopped.`);
  }
  try { await bucket.getMetadata(); }
  catch { throw new Error(`Cannot inspect configured video bucket ${bucketName}. Deployment stopped.`); }
  return { bucket: bucketName, permissions: requiredStoragePermissions };
}

export function parseStorageCheckOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const key = args[index].replace(/^--/, "");
    if (!["project", "region", "service", "revision"].includes(key) || !args[index].startsWith("--")) {
      throw new Error("Usage: node scripts/check-video-storage-access.mjs [--project ID] [--region REGION] [--service NAME] [--revision NAME]");
    }
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for --${key}`);
    options[key] = value;
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const env = readDeployedStorageEnv(parseStorageCheckOptions(process.argv.slice(2)));
    const result = await checkStorageAccess(env);
    await checkDriveAccess(env);
    console.log("Drive preflight passed for downloadable video access.");
    console.log(`Storage preflight passed for ${result.bucket}: bucket inspection and video create/read/delete/list access.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Storage preflight failed.");
    process.exitCode = 1;
  }
}
