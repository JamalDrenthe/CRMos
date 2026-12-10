import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createFirebaseTokenVerifier, productionFirebaseProjectId } from './firebaseAuth.js';

const verified = { uid: 'uid-1', email_verified: true };
const agentProfile = { org_id: 'org-owned', role: 'agent' };
const autoCall = { uid: verified.uid, service: 'auto_call', status: 'active' };
const recording = { uid: verified.uid, service: 'recording', status: 'active' };

test('Firebase access adapter scopes a verified CRMos agent to the stored organization and active add-ons', async () => {
  const authorize = createFirebaseTokenVerifier({
    async verifyIdToken(token, checkRevoked) {
      assert.equal(token, 'opaque-token-fixture');
      assert.equal(checkRevoked, true);
      return verified;
    },
    async readAccessRecords(uid) {
      assert.equal(uid, verified.uid);
      return { profile: agentProfile, autoCall, recording };
    },
  });
  assert.deepEqual(await authorize('opaque-token-fixture'), {
    uid: verified.uid,
    organizationId: 'org-owned',
    role: 'agent',
    entitlements: ['auto_call', 'recording'],
  });
});

test('Firebase access adapter withholds recording when the protected prerequisite is inactive', async () => {
  const authorize = createFirebaseTokenVerifier({
    async verifyIdToken() { return verified; },
    async readAccessRecords() {
      return { profile: agentProfile, autoCall: { ...autoCall, status: 'pending' }, recording };
    },
  });
  assert.deepEqual((await authorize('opaque-token-fixture'))?.entitlements, []);
});

test('Firebase access adapter does not treat the CRMos admin role as global telephony authority', async () => {
  const authWith = (claim: unknown) => createFirebaseTokenVerifier({
    async verifyIdToken() {
      return { ...verified, admin: true, organizationId: 'not-source-of-truth', telephony_platform_admin: claim };
    },
    async readAccessRecords() {
      return {
        profile: { ...agentProfile, role: 'admin', is_super_admin: true },
        autoCall: undefined, recording: undefined,
      };
    },
  });
  assert.equal((await authWith('true')('opaque-token-fixture'))?.role, 'org_admin');
  assert.equal((await authWith(true)('opaque-token-fixture'))?.role, 'platform_admin');
});

test('Firebase access adapter fails closed on unverifiable identity or missing profile', async () => {
  let profileReads = 0;
  const authWith = (verifier: () => Promise<{ uid: string; email_verified?: boolean }>) =>
    createFirebaseTokenVerifier({
      verifyIdToken: verifier,
      async readAccessRecords() {
        profileReads++;
        return { profile: undefined, autoCall, recording };
      },
    });
  assert.equal(await authWith(async () => { throw new Error('SDK rejected token'); })('fixture'), null);
  assert.equal(await authWith(async () => ({ ...verified, email_verified: false }))('fixture'), null);
  assert.equal(profileReads, 0);
  assert.equal(await authWith(async () => verified)('fixture'), null);
  assert.equal(profileReads, 1);
});

test('production requires the existing Firebase project and rejects emulator configuration', () => {
  assert.equal(productionFirebaseProjectId({ FIREBASE_PROJECT_ID: 'crmosone-dev' }), 'crmosone-dev');
  assert.throws(() => productionFirebaseProjectId({}), /FIREBASE_PROJECT_ID/);
  assert.throws(() => productionFirebaseProjectId({ FIREBASE_PROJECT_ID: 'crmos-telephony-prod' }), /FIREBASE_PROJECT_ID/);
  assert.throws(() => productionFirebaseProjectId({
    FIREBASE_PROJECT_ID: 'crmosone-dev',
    FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099',
  }), /emulator configuration/);
  assert.throws(() => productionFirebaseProjectId({
    FIREBASE_PROJECT_ID: 'crmosone-dev',
    FIRESTORE_EMULATOR_HOST: 'localhost:8080',
  }), /emulator configuration/);
});

test('the actual production server entrypoint refuses to start without explicit Firebase configuration', () => {
  const env = { ...process.env, NODE_ENV: 'production' };
  const entrypoint = fileURLToPath(new URL('../server.js', import.meta.url));
  const result = spawnSync(process.execPath, [entrypoint], {
    env: { ...env, FIREBASE_PROJECT_ID: '' },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(result.status, 1, result.error?.message ?? result.stderr);
  assert.match(result.stderr, /FIREBASE_PROJECT_ID must identify/);
  assert.doesNotMatch(result.stdout, /telephony_service_started/);
});
