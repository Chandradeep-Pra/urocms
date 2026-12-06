const { test } = require('node:test');
const assert = require('node:assert/strict');
const loadServerModule = require('./helpers/load-server-module.cjs');

test('profile completion preserves a saved phone and accepts profiles without one', async () => {
  const users = new Map([
    ['existing', { phone: 'saved-number', tier: 'guest' }],
    ['linked', { canonicalUserId: 'existing' }],
  ]);
  const db = {
    collection: () => ({ doc: uid => uid }),
    runTransaction: callback => callback({
      get: async uid => ({ data: () => users.get(uid) }),
      set: (uid, patch, options) => {
        assert.equal(options.merge, true);
        users.set(uid, { ...users.get(uid), ...patch });
      },
    }),
  };
  const { completeAppUserProfile } = loadServerModule({
    '@/lib/firebaseAdmin': { getAdminDb: () => db },
    '@/lib/server/userIdentity': { normalizeEmail: value => value?.trim().toLowerCase() || null },
  })('lib/server/appOnboardingService.ts');

  await completeAppUserProfile({ uid: 'new-user', name: 'Learner' });
  assert.equal(users.get('new-user').tier, 'free');
  assert.equal(Object.hasOwn(users.get('new-user'), 'phone'), false);

  await completeAppUserProfile({ uid: 'existing', name: 'Learner' });
  assert.equal(users.get('existing').phone, 'saved-number');
  await completeAppUserProfile({ uid: 'linked', name: 'Learner', phone: '' });
  assert.equal(users.get('existing').phone, 'saved-number');

  await completeAppUserProfile({ uid: 'existing', name: 'Learner', phone: ' new-number ' });
  assert.equal(users.get('existing').phone, 'new-number');
});
