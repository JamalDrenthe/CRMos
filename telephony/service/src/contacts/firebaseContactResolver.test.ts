import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhoneToE164,
  resolveContactDocument,
} from './firebaseContactResolver.js';

test('normalizePhoneToE164 normalizes Dutch local, 00-prefixed, and E.164 numbers', () => {
  assert.equal(normalizePhoneToE164('06-1234 5678'), '+31612345678');
  assert.equal(normalizePhoneToE164('0031 20 123 4567'), '+31201234567');
  assert.equal(normalizePhoneToE164('+31612345678'), '+31612345678');
  assert.equal(normalizePhoneToE164('not-a-phone'), null);
  assert.equal(normalizePhoneToE164(''), null);
});

test('resolveContactDocument enforces strict org_id isolation and suppression flags', () => {
  const valid = resolveContactDocument('org_a', 'contact_1', {
    org_id: 'org_a',
    phone: '0612345678',
  });
  assert.deepEqual(valid, {
    contactRefId: 'contact_1',
    organizationId: 'org_a',
    phoneE164: '+31612345678',
    complianceApproved: true,
  });

  // Cross-tenant contact must return null
  assert.equal(
    resolveContactDocument('org_a', 'contact_1', {
      org_id: 'org_b',
      phone: '+31612345678',
    }),
    null
  );

  // Path traversal or invalid segments must return null
  assert.equal(
    resolveContactDocument('org_a', '../other', {
      org_id: 'org_a',
      phone: '+31612345678',
    }),
    null
  );

  // Do Not Call / opt-out flags must mark complianceApproved = false
  const dnc = resolveContactDocument('org_a', 'contact_2', {
    org_id: 'org_a',
    phone: '+31612345678',
    do_not_call: true,
  });
  assert.equal(dnc?.complianceApproved, false);

  const optedOut = resolveContactDocument('org_a', 'contact_3', {
    org_id: 'org_a',
    phone: '+31612345678',
    call_consent: false,
  });
  assert.equal(optedOut?.complianceApproved, false);
});
