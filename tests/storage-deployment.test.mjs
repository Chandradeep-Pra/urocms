import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { checkStorageAccess, readDeployedStorageEnv, requiredStoragePermissions } from "../scripts/check-video-storage-access.mjs";
import { deployLatestImage } from "../scripts/cloud-run.mjs";

const env = {
  GOOGLE_APPLICATION_CREDENTIALS_JSON: JSON.stringify({ project_id: "test-project", client_email: "storage@example.test", private_key: "SECRET_TEST_KEY" }),
  GOOGLE_CLOUD_STORAGE_BUCKET: "gs://video-test/",
};
const permissions = Object.fromEntries(requiredStoragePermissions.map(permission => [permission, true]));
function storageStub(granted = permissions, failMetadata = false) {
  return class {
    bucket(name) {
      assert.equal(name, "video-test");
      return {
        iam: { testPermissions: async requested => {
          assert.deepEqual(requested, requiredStoragePermissions);
          return [granted];
        } },
        getMetadata: async () => {
          if (failMetadata) throw new Error("SECRET_TEST_KEY");
          return [{}];
        },
      };
    }
  };
}

test("read-only signer cannot pass the sync deployment check", async () => {
  await assert.rejects(checkStorageAccess(env, { StorageClient: storageStub({
    "storage.objects.get": true, "storage.objects.list": true,
  }) }), /missing storage.buckets.get, storage.objects.create, storage.objects.delete/);
});
test("checks bucket existence after permission checks and redacts upstream failures", async () => {
  assert.equal((await checkStorageAccess(env, { StorageClient: storageStub() })).bucket, "video-test");
  await assert.rejects(checkStorageAccess(env, { StorageClient: storageStub(permissions, true) }), error => {
    assert.match(error.message, /Cannot inspect/);
    assert.doesNotMatch(error.message, /SECRET_TEST_KEY/);
    return true;
  });
});
test("missing credentials, missing bucket, and incomplete permission responses fail closed", async () => {
  await assert.rejects(checkStorageAccess({}), /invalid JSON/);
  await assert.rejects(checkStorageAccess({ ...env, GOOGLE_APPLICATION_CREDENTIALS_JSON: "null" }), /credentials require/);
  await assert.rejects(checkStorageAccess({ ...env, GOOGLE_CLOUD_STORAGE_BUCKET: "" }), /not configured/);
  await assert.rejects(checkStorageAccess(env, { StorageClient: storageStub({}) }), /missing storage.buckets.get/);
});
test("reads candidate revision and resolves only Storage secrets without exposing gcloud output", () => {
  const calls = [];
  const result = readDeployedStorageEnv({ revision: "candidate" }, { run(command, args, options) {
    calls.push(args);
    assert.deepEqual(options.stdio, ["ignore", "pipe", "pipe"]);
    if (args[0] === "secrets") return { status: 0, stdout: env.GOOGLE_APPLICATION_CREDENTIALS_JSON };
    return { status: 0, stdout: JSON.stringify({ spec: { containers: [{ env: [
      { name: "GOOGLE_APPLICATION_CREDENTIALS_JSON", valueFrom: { secretKeyRef: { name: "projects/keys-project/secrets/storage", key: "4" } } },
      { name: "GOOGLE_CLOUD_STORAGE_BUCKET", value: "video-test" },
      { name: "UNRELATED_SECRET", valueFrom: { secretKeyRef: { name: "ignored", key: "latest" } } },
    ] }] } }) };
  } });
  assert.equal(result.GOOGLE_APPLICATION_CREDENTIALS_JSON, env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
  assert.deepEqual(calls[0].slice(0, 4), ["run", "revisions", "describe", "candidate"]);
  assert.deepEqual(calls[1], ["secrets", "versions", "access", "4", "--secret", "storage", "--project", "keys-project"]);
  assert.equal(calls.length, 2);
  assert.throws(() => readDeployedStorageEnv({}, { run: () => ({ status: 1, stderr: "SECRET_TEST_KEY" }) }), error => !error.message.includes("SECRET_TEST_KEY"));
});

function exerciseDeployment(failingCheck = 0) {
  const dir = mkdtempSync(join(tmpdir(), "storage-deploy-test-"));
  const envFile = join(dir, ".env.test");
  writeFileSync(envFile, ["NEXT_PUBLIC_FIREBASE_API_KEY=test", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=test.example",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID=test", "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=test", "NEXT_PUBLIC_SITE_URL=https://example.test"].join("\n"));
  const calls = [];
  let checks = 0;
  let error;
  try {
    deployLatestImage({ envFile, check: false }, { log() {}, run(command, args) {
      calls.push({ command, args });
      if (basename(args[0]) === "check-video-storage-access.mjs") {
        checks++;
        return { status: checks === failingCheck ? 1 : 0 };
      }
      if (basename(args[0]) === "cloud-build.mjs") {
        writeFileSync(args[args.indexOf("--image-file") + 1],
          `asia-south1-docker.pkg.dev/proud-woods-489814-s6/cloud-run-source-deploy/urologics-web:test@sha256:${"a".repeat(64)}`);
      }
      return { status: 0 };
    } });
  } catch (caught) { error = caught; }
  finally { rmSync(dir, { recursive: true, force: true }); }
  return { calls, error };
}
test("failed initial Storage check prevents builds and deployments", () => {
  const { calls, error } = exerciseDeployment(1);
  assert.match(error.message, /Storage permission preflight failed/);
  assert.equal(calls.length, 1);
});
test("failed candidate check never switches traffic", () => {
  const { calls, error } = exerciseDeployment(2);
  assert.match(error.message, /Candidate Storage permission preflight failed/);
  const deploy = calls.find(call => call.args[1] === "deploy");
  assert.ok(deploy.args.includes("--no-traffic"));
  assert.equal(calls.some(call => call.args.includes("update-traffic")), false);
});
test("successful deployment checks candidate before traffic and never replaces credentials", () => {
  const { calls, error } = exerciseDeployment();
  assert.equal(error, undefined);
  const candidate = calls.findIndex(call => call.args.includes("--revision"));
  const traffic = calls.findIndex(call => call.args.includes("update-traffic"));
  assert.ok(candidate > 0 && traffic > candidate);
  assert.equal(calls.some(call => call.args.some(arg => /--(env-vars-file|set-env-vars|update-env-vars)/.test(arg))), false);
  const wrapper = readFileSync(new URL("../scripts/deploy-cloud-shell.sh", import.meta.url), "utf8");
  assert.match(wrapper, /exec node scripts\/cloud-run.mjs deploy --env-file/);
  assert.doesNotMatch(wrapper, /--env-vars-file|runtime\.json|gcloud run deploy/);
});
