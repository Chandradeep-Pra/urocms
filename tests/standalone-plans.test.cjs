const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, mocks = {}) {
  const source = fs.readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("require", "exports", outputText)(
    (name) => mocks[name] ?? require(name),
    exports,
  );
  return exports;
}
const model = load("lib/server/planBenefits.ts");
const ledger = load("lib/paypal-payments.ts");
const user = { uid: "u", name: "Test User", email: "user@example.test" };
const plan = { name: "EAU Guidelines Masterclass", selectedContent: { videoIds: ["v1"] },
  versions: [{ id: "month", price: 12, months: 1 }] };

test("checkout and pricing agree on individual, course and empty plans", async () => {
  let current = plan;
  const db = { collection: name => ({ doc: id => ({ get: async () => ({
    id, exists: name === "pricingPlans" || id === "c", data: () => name === "pricingPlans" ? current : { title: "Course" },
  }) }) }) };
  const mocks = {
    "@/lib/server/planBenefits": model, "@/lib/firebaseAdmin": { getAdminDb: () => db },
    "@/lib/server/appSession": { requireAppUser: async () => ({ user }) },
    "@/lib/server/paypalService": { paypalPublicConfig: () => ({}) },
    "@/lib/server/paypalPaymentHttp": { paymentJson: data => data },
    "next/server": { NextResponse: { json: data => data } },
    "@/lib/server/adminActivity": {}, "firebase-admin/firestore": {},
    "@/lib/paypal-payments": ledger, "./paypalService": {},
  };
  const { GET } = load("app/api/app/checkout/route.ts", mocks);
  const { resolvePurchasePricing } = load("lib/server/purchaseService.ts", mocks);
  const params = { planId: "p", versionId: "month" };
  const checkout = () => GET({ nextUrl: { searchParams: new URLSearchParams(params) } });
  assert.equal((await checkout()).plan.courseId, null);
  const price = await resolvePurchasePricing(params);
  assert.equal(price.courseId, null);
  assert.equal(price.originalAmount, 12);
  await assert.rejects(resolvePurchasePricing({ ...params, courseId: "c" }), /does not belong/);
  current = { ...plan, selectedContent: {}, accessScopes: { courseIds: ["c"] } };
  assert.equal((await checkout()).plan.courseId, "c");
  assert.equal((await resolvePurchasePricing({ ...params, courseId: "c" })).courseName, "Course");
  current = { ...plan, selectedContent: {} };
  assert.equal((await checkout()).purchaseAvailable, false);
  await assert.rejects(resolvePurchasePricing(params), /unavailable/);
});

test("collections, individual items and minutes qualify independently", () => {
  for (const key of ["videoIds","chapterIds","quizIds","mockIds","vivaCaseIds"])
    assert.ok(model.planBenefits({ selectedContent: { [key]: ["x"] } }).available);
  for (const key of ["chapterGroupIds","videoSectionIds","vivaFolderIds"])
    assert.ok(model.planBenefits({ accessScopes: { [key]: ["x"] } }).available);
  assert.ok(model.planBenefits({ vivaMinutes: 5 }).available);
  assert.equal(model.planBenefits({ vivaMinutes: 0, selectedContent: { videoIds: [" "] } }).available, false);
});

test("renewals stay isolated by plan or existing course and refunds remove access", () => {
  const grant = { userId: "u", courseId: null, planId: "a", status: "COMPLETED", environment: "live",
    purchasedAt: "2026-01-01", durationMonths: 1, verificationVersion: 3 };
  const rows = [grant, grant, { ...grant, planId: "b" }, { ...grant, courseId: "a" },
    { ...grant, courseId: "a", planId: "b" }, { ...grant, courseId: undefined },
    { ...grant, status: "REFUNDED" }].map((r,i) => ({ ...r, id: String(i) }));
  assert.deepEqual(ledger.paypalAccessPeriods(rows, "u").map(r => r.accessEndsAt.slice(0,7)),
    ["2026-02","2026-03","2026-02","2026-02","2026-03"]);
});

test("mentor requests require authentication and use the profile, never posted contact details", async () => {
  let auth = { response: 401 }, record, notification;
  const { POST } = load("app/api/app/marketplace/connect-to-mentor/route.ts", {
    "firebase-admin/firestore": { FieldValue: { serverTimestamp: Date.now } },
    "@/lib/server/appSession": { requireAppUser: async () => auth },
    "@/lib/firebaseAdmin": { getAdminDb: () => ({ collection: () => ({ add: data => { record = data; return { id: "q" }; } }) }) },
    "@/lib/server/adminActivity": { notifyAdmin: event => { notification = event; } },
    "@/lib/server/paypalPaymentHttp": { limitPaymentRequests() {}, paymentJson: (_,status) => status },
  });
  assert.equal(await POST({}), 401);
  auth = { user: { ...user, email: null } };
  assert.equal(await POST({}), 400);
  assert.equal(record, undefined);
  auth = { user };
  assert.equal(await POST({ email: "wrong@example.test" }), 201);
  assert.equal(record.email, user.email);
  assert.equal(record.name, user.name);
  assert.equal(notification.group, "Purchase Query");
  assert.ok(notification.detail.includes(user.email));
});

test("Drive preflight rejects missing credentials and inaccessible video libraries", async () => {
  const { checkDriveAccess } = await import("../scripts/check-video-storage-access.mjs");
  const env = { GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL: "test@example.test",
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----dummy-----END PRIVATE KEY-----" };
  let files = [];
  class Client { async request() { return { data: { files } }; } }
  await assert.rejects(checkDriveAccess({}, Client));
  await assert.rejects(checkDriveAccess(env, Client));
  files = [{ capabilities: { canDownload: true } }];
  await assert.rejects(checkDriveAccess({ ...env, FIREBASE_CLIENT_EMAIL: env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL }, Client));
  await checkDriveAccess(env, Client);
});
