import assert from 'node:assert/strict';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createFirestoreRecordingQueue } from '../dist/recordings/firebaseRecordingQueue.js';

if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
  throw new Error('Recording queue integration test requires a loopback Firestore emulator.');
}
const app = initializeApp({ projectId: 'demo-crmos' });
const db = getFirestore(app);
let now = 1_767_000_000_000;
const queue = createFirestoreRecordingQueue(db, () => now);
const recordingId = 'rec_98abe832-6b03-4479-a5b1-dd81d40af567';
const intent = { recordingId, organizationId: 'org-a', agentUid: 'agent-a', callId: 'call-1',
  approvalId: 'approval-1', bridgeId: 'bridge.1', direction: 'outbound', recordedAtMs: now };
const event = { recordingId, bridgeId: intent.bridgeId, endedAtMs: now + 60_000, durationSeconds: 60 };

try {
  assert.equal(await queue.finalize(event), 'ignored');
  await queue.saveIntent(intent);
  assert.equal(await queue.finalize({ ...event, bridgeId: 'other-bridge' }), 'ignored');
  const results = await Promise.all([queue.finalize(event), queue.finalize(event)]);
  assert.deepEqual(results.sort(), ['duplicate', 'queued']);
  const claims = (await Promise.all([queue.claim(), queue.claim()])).filter(Boolean);
  assert.equal(claims.length, 1);
  const old = claims[0];
  assert.equal(old.job.attempts, 1);
  assert.equal(old.job.catalogDetails.agentUid, intent.agentUid);
  assert.equal(await queue.renew(old), true);
  now += 5 * 60_000;
  const replacement = await queue.claim();
  assert.ok(replacement);
  assert.equal(replacement.job.attempts, 2);
  assert.notEqual(replacement.token, old.token);
  assert.equal(await queue.complete(old), false);
  assert.equal(await queue.retry(old), false);
  assert.equal(await queue.complete(replacement), true);
  assert.equal(await queue.claim(), null);
  const stored = (await db.doc(`telephony_recording_jobs/${recordingId}`).get()).data();
  assert.equal(stored.state, 'complete');
  assert.equal(stored.availableAtMs, undefined);
  assert.equal(stored.token, undefined);
  console.log('Firestore recording queue transaction and stale lease integration checks passed.');
} finally {
  await db.terminate();
  await deleteApp(app);
}
