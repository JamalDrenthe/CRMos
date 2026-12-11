import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRecordingIntake, matchesFinalizedRecording, parseAriFinishedRecording, type RecordingIntent } from './recordingIntake.js';
import { asRecordingJob, claimRecording, consumeOneRecording, transitionRecording, type RecordingLease } from './recordingQueue.js';
import { RecordingPipelineWorker } from './recordingWorker.js';

const start = 1_767_000_000_000;
const recordingId = 'rec_98abe832-6b03-4479-a5b1-dd81d40af567';
const intent: RecordingIntent = {
  recordingId, organizationId: 'org-a', agentUid: 'agent-a', callId: 'call-1',
  approvalId: 'approval-1', bridgeId: 'bridge.1', direction: 'outbound', recordedAtMs: start,
};
const rawEvent = {
  type: 'RecordingFinished', application: 'crmos-ari', timestamp: new Date(start + 61_000).toISOString(),
  recording: { format: 'wav', name: recordingId, state: 'done', duration: 60, target_uri: 'bridge:bridge.1' },
};

test('recording intake validates ARI completion and matches only the approved recorded bridge', () => {
  const valid = parseAriFinishedRecording(rawEvent, 'crmos-ari');
  assert.ok(valid);
  assert.equal(matchesFinalizedRecording(intent, valid), true);
  assert.equal(matchesFinalizedRecording({ ...intent, bridgeId: 'bridge.2' }, valid), false);
  assert.equal(matchesFinalizedRecording({ ...intent, recordedAtMs: start + 40_000 }, valid), false);
  for (const raw of [
    { ...rawEvent, application: 'other-app' },
    { ...rawEvent, recording: { ...rawEvent.recording, state: 'failed' } },
    { ...rawEvent, recording: { ...rawEvent.recording, duration: 0 } },
    { ...rawEvent, recording: { ...rawEvent.recording, name: '../untrusted.wav' } },
  ]) assert.equal(parseAriFinishedRecording(raw, 'crmos-ari'), null);
});

test('recording intake persists call ownership before requesting ARI and skips when disabled', async () => {
  let saved: RecordingIntent | undefined;
  const store = {
    async saveIntent(intent: RecordingIntent) { saved = intent; },
    async finalize() { return 'queued' as const; },
  };
  const enabled = createRecordingIntake(store, { enabled: true, ariApp: 'crmos-ari' }, async (started) => {
    assert.equal(started.recordingId, saved?.recordingId);
    assert.equal(started.bridgeId, saved?.bridgeId);
  }, () => start);
  const started = await enabled.startAfterApproval({ ...intent, policyDecision: 'approved' });
  assert.equal(started, saved?.recordingId);
  assert.notEqual(started, recordingId);
  const disabled = createRecordingIntake(store, { enabled: false, ariApp: 'crmos-ari' }, async () => assert.fail());
  await assert.rejects(disabled.startAfterApproval({ ...intent, policyDecision: 'approved' }), /not authorized/);
  assert.equal(await disabled.onAriEvent(rawEvent), 'ignored');
});

test('expired or replaced recording leases cannot renew, finish or retry work', () => {
  const first = claimRecording({ state: 'queued', attempts: 0, availableAtMs: start }, start, 'first');
  assert.ok(first?.availableAtMs);
  assert.equal(claimRecording(first, start, 'second'), null);
  const second = claimRecording(first, first.availableAtMs, 'second');
  assert.ok(second);
  assert.equal(second.attempts, 2);
  assert.equal(transitionRecording(second, first.availableAtMs, 'first', 'complete'), null);
  assert.equal(transitionRecording(first, first.availableAtMs, 'first', 'retry'), null);
  assert.equal(transitionRecording(second, first.availableAtMs + 1, 'second', 'complete')?.state, 'complete');
  assert.equal(claimRecording({ ...second, attempts: 5 }, second.availableAtMs!, 'third')?.state, 'failed');
});

test('recording worker keeps WAV after lost durable acknowledgement and removes only after a valid lease completes', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'crmos-queue-worker-fixture-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const lease: RecordingLease = {
    token: 'test-lease',
    job: { organizationId: intent.organizationId, recordingId, callId: intent.callId, attempts: 1,
      catalogDetails: { agentUid: intent.agentUid, durationSeconds: 1, direction: 'outbound', recordedAtMs: start } },
  };
  const job = asRecordingJob(lease, dir);
  assert.equal(job.localFilePath, path.join(dir, recordingId + '.wav'));
  const wav = Buffer.alloc(16044);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  await writeFile(job.localFilePath, wav);

  const steps: string[] = [];
  let authorizeCompletion = false;
  const queue = {
    async claim() { return lease; },
    async renew() { return true; },
    async complete() {
      steps.push('acknowledge');
      assert.ok((await stat(job.localFilePath)).size);
      return authorizeCompletion;
    },
    async retry() { assert.fail('a stale owner must not reschedule'); },
  };
  const worker = new RecordingPipelineWorker({
    async uploadPrivateRecording() { steps.push('upload'); return { verified: true, generation: '1765432198765432' }; },
  }, dir, async () => { steps.push('catalog'); });
  const consume = () => consumeOneRecording(queue, (job, ack) => worker.processJob(job, ack), dir, (event) => steps.push(event));
  assert.equal(await consume(), true);
  assert.ok((await stat(job.localFilePath)).size);
  authorizeCompletion = true;
  assert.equal(await consume(), true);
  assert.deepEqual(steps, ['upload', 'catalog', 'acknowledge', 'lease_lost', 'upload', 'catalog', 'acknowledge']);
  await assert.rejects(stat(job.localFilePath), { code: 'ENOENT' });
});

test('worker executable stays off by default even if recording and production are enabled', () => {
  const executable = fileURLToPath(new URL('./startRecordingWorker.js', import.meta.url));
  const child = spawnSync(process.execPath, [executable], {
    env: { ...process.env, NODE_ENV: 'production', RECORDING_ENABLED: 'true', RECORDING_WORKER_ENABLED: 'false' },
    timeout: 5000, encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /"event":"worker_disabled"/);
  assert.doesNotMatch(child.stdout, /worker_started/);
});
