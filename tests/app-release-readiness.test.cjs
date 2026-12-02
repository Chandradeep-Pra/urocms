const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, Buffer, console, require: name => {
    if (name in mocks) return mocks[name];
    if (name === 'node:crypto') return require(name);
    throw Error('Unexpected import: ' + name);
  } }); return exports;
}
const next = { NextResponse: { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) } };
const token = (overrides = {}) => ({ uid: 'auth-user', email: 'member@example.org', email_verified: false, auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_provider: 'password', identities: {} }, ...overrides });
function session(decoded) {
  let reads = 0, resolutions = 0;
  const api = load('lib/server/appSession.ts', {
    'next/server': next,
    '@/lib/firebaseAdmin': { getAdminAuth: () => ({ verifyIdToken: async () => decoded }), getAdminDb: () => ({ collection: () => { reads++; return { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }) }; } }) },
    './paypalAccess': { applyPayPalAccess: async (_, user) => user }, './applePurchaseLedger': { applyAppleAccess: async (_, user) => user },
    '@/lib/server/userIdentity': { normalizeEmail: value => value?.trim().toLowerCase() || null, resolveCanonicalUserRecord: async () => { resolutions++; return { uid: 'canonical-member', userData: { tier: 'paid', email: decoded.email } }; } },
  });
  const req = { headers: { get: () => 'Bearer valid-token' } };
  return { api, req, reads: () => reads, resolutions: () => resolutions };
}
test('unverified password email is rejected before membership lookup or canonical identity reconciliation', async () => {
  const h = session(token()); const result = await h.api.requireAppUser(h.req);
  assert.equal(result.response.status, 403); assert.equal(result.response.body.code, 'EMAIL_VERIFICATION_REQUIRED');
  assert.equal(h.reads(), 0); assert.equal(h.resolutions(), 0);
});
test('unverified users can delete only their authenticated UID, never a membership matched by email', async () => {
  const h = session(token()); const result = await h.api.requireAppUser(h.req, { allowUnverifiedEmail: true });
  assert.equal(result.user.uid, 'auth-user'); assert.equal(result.user.authUid, 'auth-user');
  assert.equal(result.user.tier, 'free'); assert.equal(h.reads(), 0); assert.equal(h.resolutions(), 0);
});
test('verified accounts resolve their normal member identity', async () => {
  const h = session(token({ email_verified: true })); const result = await h.api.requireAppUser(h.req);
  assert.equal(result.user.uid, 'canonical-member'); assert.equal(h.resolutions(), 1);
});
test('anonymous starter access does not require verification or claim another email', async () => {
  const h = session(token({ email: undefined, firebase: { sign_in_provider: 'anonymous' } }));
  const result = await h.api.requireAppUser(h.req); assert.equal(result.user.uid, 'auth-user'); assert.equal(result.user.email, null); assert.equal(h.resolutions(), 0);
});
test('Google completion rejects unverified or non-Google tokens before account merging', async () => {
  for (const decoded of [token(), token({ email_verified: true })]) {
    let merged = false;
    const api = load('app/api/auth/google/complete/route.ts', { 'next/server': next,
      '@/lib/firebaseAdmin': { getAdminAuth: () => ({ verifyIdToken: async () => decoded }) },
      '@/lib/server/userIdentity': { normalizeEmail: value => value, resolveCanonicalUserRecord: async () => { merged = true; } } });
    const result = await api.POST({ headers: { get: () => 'Bearer token' } }); assert.equal(result.status, 403); assert.equal(merged, false);
  }
});
function reports() {
  const saved = new Map();
  const api = load('lib/server/experienceFeedbackService.ts', {
    'firebase-admin/firestore': { FieldPath: {} },
    '@/lib/firebaseAdmin': { getAdminDb: () => ({ collection: collection => ({ doc: id => ({ id, collection }) }),
      runTransaction: async fn => fn({ get: async ref => ({ exists: saved.has(ref.id) }), create: (ref, data) => saved.set(ref.id, { ...data, collection: ref.collection }) }) }) },
    '@/lib/server/appContentAccess': { buildAppContentAccessContext: async () => { throw Error('Reports must not require finished assessment access'); } },
  });
  return { api, saved };
}
const report = { kind: 'app', submissionId: 'stable-report-identity', contentReport: { reason: 'offensive', surface: 'viva', caseId: 'case-a', details: 'The generated content was inappropriate.' } };
const reporter = { uid: 'reporter-a', email: 'member@example.org', name: 'Candidate' };
test('AI reports reach the existing admin inbox without a fabricated star rating', async () => {
  const h = reports(); const result = await h.api.submitExperienceFeedback(report, { platform: 'mobile', user: reporter });
  const saved = h.saved.get(result.id); assert.equal(result.success, true); assert.equal(saved.collection, 'app_feedbacks');
  assert.equal(Object.keys(saved.ratings).length, 0); assert.equal(saved.contextTitle, 'AI content report'); assert.equal(saved.reason, null);
  assert.match(saved.comment, /offensive/); assert.match(saved.comment, /case-a/); assert.equal(saved.candidate.uid, 'reporter-a');
});
test('report retries are idempotent and different users cannot overwrite each other', async () => {
  const h = reports(); const a = await h.api.submitExperienceFeedback(report, { platform: 'mobile', user: reporter });
  const again = await h.api.submitExperienceFeedback(report, { platform: 'mobile', user: reporter }); assert.equal(again.id, a.id); assert.equal(again.alreadyRecorded, true);
  await h.api.submitExperienceFeedback(report, { platform: 'mobile', user: { ...reporter, uid: 'reporter-b' } }); assert.equal(h.saved.size, 2);
});
test('anonymous requests, invalid report values and oversized content never reach the inbox', async () => {
  const h = reports();
  await assert.rejects(h.api.submitExperienceFeedback(report, { platform: 'mobile', user: null }), /Sign in/);
  for (const changes of [{ reason: 'unknown' }, { surface: 'other' }, { details: 'short' }, { details: 'x'.repeat(1501) }, { caseId: '../unsafe' }]) {
    await assert.rejects(h.api.submitExperienceFeedback({ ...report, contentReport: { ...report.contentReport, ...changes } }, { platform: 'mobile', user: reporter }));
  }
  assert.equal(h.saved.size, 0);
});
test('normal app feedback still requires an authentic rating', async () => {
  const h = reports(); await assert.rejects(h.api.submitExperienceFeedback({ kind: 'app', submissionId: 'normal-feedback' }, { platform: 'mobile', user: reporter }), /rating/);
  assert.equal(h.saved.size, 0);
});
