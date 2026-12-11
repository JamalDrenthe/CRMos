import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCommissioningAri } from './commissioningProbe.js';

const fixture = 'synthetic_ARI_commissioning_fixture_123';

test('accepts a read-only ARI success with an Asterisk 20 version', async () => {
  assert.equal(await verifyCommissioningAri(async () => fixture, async (value) => {
    assert.equal(value, fixture);
    return { ok: true, asteriskVersion: '20.19.0' };
  }), true);
});

test('missing or malformed mounted credentials do not trigger ARI requests', async () => {
  const shouldNotPing = async () => { assert.fail('Unexpected ARI request'); };
  assert.equal(await verifyCommissioningAri(async () => { throw new Error('fixture absent'); }, shouldNotPing), false);
  let called = false;
  assert.equal(await verifyCommissioningAri(async () => fixture + '\n', async () => {
    called = true;
    return { ok: true, asteriskVersion: '20.19.0' };
  }), false);
  assert.equal(called, false);
});

test('a disconnected, incompatible, or unidentified service is not ARI acceptance', async () => {
  for (const result of [{ ok: false }, { ok: true }, { ok: true, asteriskVersion: '22.11.0' }]) {
    assert.equal(await verifyCommissioningAri(async () => fixture, async () => result), false);
  }
});
