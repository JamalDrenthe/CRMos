import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRecordingCatalogPublisher } from './firebaseRecordingCatalog.js';
import { RecordingPipelineWorker, type RecordingJob } from './recordingWorker.js';
import type { RecordingEntry } from './recordingPlayback.js';

const base: RecordingJob = {
  recordingId: 'rec-local', organizationId: 'org-local', callId: 'call-local',
  localFilePath: '/private-fixture.wav', attempts: 0, maxAttempts: 2, status: 'queued',
  catalogDetails: {
    agentUid: 'agent-local', recordedAtMs: 1_767_000_000_000, durationSeconds: 30, direction: 'outbound',
  },
};
const verified = { generation: '1765432198765432', size: 4000, sha256: 'a'.repeat(64) };

test('catalog publishing is immutable and retries only the identical finalized upload', async () => {
  let persisted: RecordingEntry | null = null;
  let creates = 0;
  let gets = 0;
  const publisher = createRecordingCatalogPublisher({
    async create(row) {
      creates++;
      if (persisted) throw Object.assign(new Error('simulated already exists'), { code: 6 });
      persisted = row;
    },
    async get(organizationId, recordingId) {
      gets++;
      assert.equal(organizationId, base.organizationId);
      assert.equal(recordingId, base.recordingId);
      return persisted;
    },
  });
  await publisher(base, verified);
  await publisher(base, verified);
  assert.equal(creates, 2);
  assert.equal(gets, 1);
  assert.equal((persisted as RecordingEntry | null)?.storageGeneration, verified.generation);
  await assert.rejects(publisher(base, { ...verified, generation: '1765432198765433' }), /conflicts/);
  await assert.rejects(publisher({ ...base, catalogDetails: undefined }, verified), /Invalid finalized/);
  assert.equal((persisted as RecordingEntry | null)?.storageGeneration, verified.generation);
});

test('recording worker retains source if catalog publish fails and cleans up only after success', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'crmos-playback-catalog-fixture-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const wav = Buffer.alloc(16044);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  const localFilePath = path.join(dir, 'fixture.wav');
  await writeFile(localFilePath, wav);

  const steps: string[] = [];
  let pending = true;
  const worker = new RecordingPipelineWorker({
    async uploadPrivateRecording() {
      steps.push('verified-upload');
      return { verified: true, generation: verified.generation };
    },
  }, dir, async (job, result) => {
    steps.push('catalog');
    assert.equal(job.catalogDetails?.agentUid, 'agent-local');
    assert.equal(result.generation, verified.generation);
    assert.ok(result.size > 0);
    assert.ok((await stat(localFilePath)).size > 0, 'WAV must still exist while publishing');
    if (pending) throw new Error('test publisher unavailable');
  });
  const retained = await worker.processJob({ ...base, localFilePath });
  assert.equal(retained.status, 'queued');
  assert.match(retained.error ?? '', /catalog publishing failed/);
  assert.ok((await stat(localFilePath)).size > 0);
  pending = false;
  const complete = await worker.processJob(retained);
  assert.equal(complete.status, 'uploaded');
  assert.deepEqual(steps, ['verified-upload', 'catalog', 'verified-upload', 'catalog']);
  await assert.rejects(stat(localFilePath), { code: 'ENOENT' });
});
