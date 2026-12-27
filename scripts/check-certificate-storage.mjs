import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Storage } from "@google-cloud/storage";
import { readDeployedStorageEnv, parseStorageCheckOptions } from "./check-video-storage-access.mjs";

export async function checkCertificateStorage(env) {
  const bucketName = env.CERTIFICATE_STORAGE_BUCKET?.trim() || env.FIREBASE_STORAGE_BUCKET?.trim();
  if (!bucketName || !env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY)
    throw new Error("Certificate Storage configuration is incomplete. Deployment stopped.");
  const storage = new Storage({projectId:env.FIREBASE_PROJECT_ID, credentials:{client_email:env.FIREBASE_CLIENT_EMAIL, private_key:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,"\n")}});
  const permissions = ["storage.buckets.get","storage.objects.create","storage.objects.get","storage.objects.delete"];
  const [allowed] = await storage.bucket(bucketName).iam.testPermissions(permissions);
  if (permissions.some(p => !allowed[p])) throw new Error(`Certificate Storage access is incomplete on ${bucketName}. Deployment stopped.`);
  await storage.bucket(bucketName).getMetadata();
  return {bucket:bucketName};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await checkCertificateStorage(readDeployedStorageEnv(parseStorageCheckOptions(process.argv.slice(2))));
    console.log(`Certificate Storage preflight passed for ${result.bucket}.`);
  } catch { console.error("Certificate Storage preflight failed. Verify the configured bucket and Firebase service account permissions."); process.exitCode=1; }
}
