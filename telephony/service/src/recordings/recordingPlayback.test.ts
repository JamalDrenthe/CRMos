import assert from 'node:assert/strict';
import { type AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createTelephonyServer, type AuthenticatedPrincipal } from '../server.js';
import { createProductionRecordingPlaybackStore } from './firebaseRecordingPlayback.js';
import {
  canonicalRecordingKey, decodeRecordingEntry, MAX_PLAYBACK_BYTES, RECORDING_LIST_LIMIT,
  type RecordingEntry, type RecordingPlaybackStore, type RecordingScope, parseRecordingCursor,
} from './recordingPlayback.js';

const audioBytes = Buffer.from('local playback bytes');
const entry: RecordingEntry = {
  id: 'rec-local', organizationId: 'org-a', agentUid: 'agent-a', callId: 'call-local',
  recordedAtMs: 1_767_000_000_000, durationSeconds: 30, direction: 'outbound',
  storageGeneration: '1765432198765432', size: audioBytes.length, sha256: 'a'.repeat(64),
};
const otherAgent = { ...entry, id: 'other-agent-clip', agentUid: 'agent-c' };
const otherOrg = { ...entry, id: 'other-org-clip', organizationId: 'org-b', agentUid: 'agent-b' };
const principals: Record<string, AuthenticatedPrincipal> = {
  agent: { uid: 'agent-a', organizationId: 'org-a', role: 'agent', entitlements: [] },
  admin: { uid: 'admin-a', organizationId: 'org-a', role: 'org_admin', entitlements: [] },
};
const listPath = '/api/v1/telephony/recordings';
const authHeaders = { Authorization: 'Bearer agent', Origin: 'https://crmos.one' };

async function listen(t: { after(fn: () => void): void }, store?: RecordingPlaybackStore) {
  const server = createTelephonyServer({
    verifyToken: async (id) => Object.hasOwn(principals, id) ? principals[id] : null,
    recordingPlayback: store,
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}${listPath}`;
}

test('recording catalog and playback enforce authenticated organization and agent scope', async (t) => {
  const scopes: RecordingScope[] = [];
  const opened: string[] = [];
  const store: RecordingPlaybackStore = {
    async list(scope, limit) { scopes.push(scope); assert.equal(limit, RECORDING_LIST_LIMIT); return { entries: [entry, otherAgent, otherOrg], nextCursor: null }; },
    async lookup(scope, id) { scopes.push(scope); return [entry, otherAgent, otherOrg].find((item) => item.id === id) ?? null; },
    async open(recording) { opened.push(recording.id); return Readable.from([audioBytes]); },
  };
  const url = await listen(t, store);
  const ownList = await fetch(url, { headers: authHeaders });
  assert.equal(ownList.status, 200);
  assert.match(ownList.headers.get('cache-control') ?? '', /no-store/);
  assert.equal(ownList.headers.get('access-control-allow-origin'), 'https://crmos.one');
  assert.deepEqual(await ownList.json(), { recordings: [{
    id: entry.id, recordedAtMs: entry.recordedAtMs, durationSeconds: 30, direction: 'outbound',
  }], nextCursor: null });
  assert.deepEqual(scopes[0], { organizationId: 'org-a', agentUid: 'agent-a' });

  const otherAgentResponse = await fetch(`${url}/${otherAgent.id}/audio`, { headers: authHeaders });
  assert.equal(otherAgentResponse.status, 404);
  assert.equal(opened.length, 0);
  const adminHeaders = { Authorization: 'Bearer admin' };
  const organizationList = await fetch(url, { headers: adminHeaders });
  assert.deepEqual((await organizationList.json() as { recordings: RecordingEntry[] }).recordings.map((item) => item.id),
    [entry.id, otherAgent.id]);
  assert.equal((await fetch(`${url}/${otherOrg.id}/audio`, { headers: adminHeaders })).status, 404);
  assert.deepEqual(scopes.find((scope) => scope.agentUid === undefined), { organizationId: 'org-a', agentUid: undefined });

  const playback = await fetch(`${url}/${entry.id}/audio`, { headers: authHeaders });
  assert.equal(playback.status, 200);
  assert.equal(playback.headers.get('content-type'), 'audio/mp4');
  assert.equal(playback.headers.get('content-length'), String(audioBytes.length));
  assert.equal(playback.headers.get('location'), null);
  assert.deepEqual(Buffer.from(await playback.arrayBuffer()), audioBytes);
  assert.deepEqual(opened, [entry.id]);
});

test('recording requests fail closed without credentials, allowed origin or configured store', async (t) => {
  const url = await listen(t);
  const preflight = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://crmos.one' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'Authorization');
  const denied = await fetch(url, { headers: { ...authHeaders, Origin: 'https://other.invalid' } });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: authHeaders })).status, 503);
});

test('recording HTTP layer refuses oversized entries and hides backing store errors', async (t) => {
  const url = await listen(t, {
    async list() { throw new Error('test-only private backing store information'); },
    async lookup() { return { ...entry, size: MAX_PLAYBACK_BYTES + 1 }; },
    async open() { assert.fail('oversized objects must not reach storage'); },
  });
  const result = await fetch(url, { headers: authHeaders });
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: 'Recording service unavailable.' });
  assert.equal((await fetch(`${url}/${entry.id}/audio`, { headers: authHeaders })).status, 404);
});

test('only uploaded, bounded catalog records yield the canonical private object key', () => {
  const complete = { ...entry, status: 'uploaded', publicUrl: 'ignored', storageObjectPath: 'ignored' };
  assert.deepEqual(decodeRecordingEntry(entry.id, complete), entry);
  assert.equal(canonicalRecordingKey(entry), 'private/recordings/org-a/call-local/rec-local.m4a');
  assert.equal(decodeRecordingEntry(entry.id, { ...complete, status: 'processing' }), null);
  assert.equal(decodeRecordingEntry(entry.id, { ...complete, storageGeneration: '9007199254740993' }), null);
  assert.equal(decodeRecordingEntry(entry.id, { ...complete, agentUid: 'org/path' }), null);
  assert.equal(decodeRecordingEntry(entry.id, { ...complete, durationSeconds: 0 }), null);
});

test('production playback refuses missing bucket and storage emulator without network calls', async () => {
  const env = { FIREBASE_PROJECT_ID: 'crmosone-dev' };
  await assert.rejects(createProductionRecordingPlaybackStore(env), /RECORDING_STORAGE_BUCKET/);
  await assert.rejects(createProductionRecordingPlaybackStore({
    ...env, RECORDING_STORAGE_BUCKET: 'test-recording-bucket', STORAGE_EMULATOR_HOST: 'http://localhost:9000',
  }), /emulator configuration/);
});

test('recording pages use a validated stable timestamp-and-ID cursor under the same caller scope', async (t) => {
  const boundary = { recordedAtMs: entry.recordedAtMs, id: entry.id };
  const url = await listen(t, {
    async list(scope, limit, cursor) {
      assert.deepEqual(scope, { organizationId: 'org-a', agentUid: 'agent-a' });
      assert.equal(limit, RECORDING_LIST_LIMIT);
      if (cursor) {
        assert.deepEqual(cursor, boundary);
        return { entries: [], nextCursor: null };
      }
      return { entries: [entry], nextCursor: boundary };
    },
    async lookup() { return null; },
    async open() { return null; },
  });
  const result = await fetch(url, { headers: authHeaders });
  const { nextCursor } = await result.json() as { nextCursor: string };
  assert.deepEqual(parseRecordingCursor(nextCursor), boundary);
  const next = await fetch(`${url}?cursor=${encodeURIComponent(nextCursor)}`, { headers: authHeaders });
  assert.deepEqual(await next.json(), { recordings: [], nextCursor: null });
  assert.equal((await fetch(`${url}?cursor=not-valid-json`, { headers: authHeaders })).status, 400);
  assert.equal((await fetch(`${url}?cursor=${nextCursor}&cursor=${nextCursor}`, { headers: authHeaders })).status, 400);
});
