import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertPrivateRecordingBucket,
  FirebaseRecordingStorageUploader,
  productionRecordingBucketName,
} from './firebaseRecordingStorage.js';
import { RecordingPipelineWorker } from './recordingWorker.js';

const bucketName = 'existing-firebase-recording-bucket';
const organizationId = 'org_fixture';
const callId = 'call_fixture';
const recordingId = 'rec_fixture';
const objectPath = `private/recordings/${organizationId}/${callId}/${recordingId}.m4a`;
const generation = 1765432198765432;
const contents = Buffer.from('local test audio fixture');
const digest = createHash('sha256').update(contents).digest('hex');
const metadata = { organizationId, callId, recordingId, sha256: digest };

type File = ReturnType<ConstructorParameters<typeof FirebaseRecordingStorageUploader>[0]['file']>;
type ObjectMetadata = Awaited<ReturnType<File['getMetadata']>>[0];

function fakeBucket(options: { existing?: boolean; mutateRead?: boolean; uploadCode?: number;
    metadataOverride?: ObjectMetadata; failGet?: boolean } = {}) {
  const events: string[] = [];
  let uploaded = options.existing ? contents : undefined;
  let stored: ObjectMetadata = {
    bucket: bucketName, name: objectPath, generation: String(generation), size: contents.length,
    contentType: 'audio/mp4', cacheControl: 'private, no-store, max-age=0', metadata: { ...metadata },
    ...options.metadataOverride,
  };

  const bucket: ConstructorParameters<typeof FirebaseRecordingStorageUploader>[0] = {
    name: bucketName,
    file(requestedObjectPath, fileOptions) {
      assert.equal(requestedObjectPath, objectPath);
      return {
        createWriteStream(opts) {
          events.push('create-only');
          assert.equal(fileOptions, undefined);
          assert.deepEqual(opts.preconditionOpts, { ifGenerationMatch: 0 });
          assert.equal(opts.validation, false);
          assert.equal(opts.resumable, false);
          assert.equal(opts.metadata.contentType, 'audio/mp4');
          assert.equal(opts.metadata.cacheControl, 'private, no-store, max-age=0');
          assert.deepEqual(Object.keys(opts.metadata.metadata).sort(),
            ['callId', 'organizationId', 'recordingId', 'sha256']);
          const chunks: Buffer[] = [];
          return new Writable({
            write(chunk: Buffer, _encoding, done) { chunks.push(chunk); done(); },
            final(done) {
              if (uploaded || options.uploadCode) {
                done(Object.assign(new Error('simulated GCS response'), { code: options.uploadCode ?? 412 }));
                return;
              }
              uploaded = Buffer.concat(chunks);
              stored = { ...stored, size: String(uploaded.length), metadata: opts.metadata.metadata };
              done();
            },
          });
        },
        async getMetadata() {
          events.push('object-metadata');
          assert.equal(fileOptions, undefined);
          assert.ok(uploaded);
          if (options.failGet) throw new Error('simulated metadata rejection');
          return [stored];
        },
        createReadStream(opts) {
          events.push('generation-read');
          assert.deepEqual(fileOptions, { generation });
          assert.deepEqual(opts, { decompress: false });
          assert.ok(uploaded);
          if (options.mutateRead) {
            const other = Buffer.from(uploaded);
            other[0] ^= 0xff;
            return Readable.from([other]);
          }
          return Readable.from([uploaded]);
        },
      };
    },
  };
  return { uploader: new FirebaseRecordingStorageUploader(bucket), events };
}

async function makeSource(): Promise<{ dir: string; source: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'crmos-gcs-storage-test-'));
  const source = path.join(dir, 'fixture.m4a');
  await writeFile(source, contents);
  return { dir, source };
}

test('private recording create and same-byte retries use a single object and exact generation readback', async (t) => {
  const { dir, source } = await makeSource();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { uploader, events } = fakeBucket();
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.deepEqual(await uploader.uploadPrivateRecording(source, objectPath, digest, metadata), {
      verified: true, generation: String(generation),
    });
  }
  assert.deepEqual(events, [
    'create-only', 'object-metadata', 'generation-read',
    'create-only', 'object-metadata', 'generation-read',
  ]);
  assert.deepEqual(await readFile(source), contents, 'only the worker may clean up local audio');
});

test('recording verification denies a same-size, same-metadata object with different bytes', async (t) => {
  const { dir, source } = await makeSource();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { uploader, events } = fakeBucket({ existing: true, mutateRead: true });
  assert.deepEqual(await uploader.uploadPrivateRecording(source, objectPath, digest, metadata), { verified: false });
  assert.deepEqual(events, ['create-only', 'object-metadata', 'generation-read']);
});

test('recording verification stops before readback for mismatched scope, metadata or generation', async (t) => {
  const { dir, source } = await makeSource();
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const metadataOverride of [
    { metadata: { ...metadata, organizationId: 'other_org' } },
    { metadata: { ...metadata, firebaseStorageDownloadTokens: 'not-allowed' } },
    { generation: '9007199254740993' },
    { contentEncoding: 'gzip' },
    { bucket: 'other-bucket' },
  ]) {
    const { uploader, events } = fakeBucket({ existing: true, metadataOverride });
    assert.deepEqual(await uploader.uploadPrivateRecording(source, objectPath, digest, metadata), { verified: false });
    assert.deepEqual(events, ['create-only', 'object-metadata']);
  }
  const { uploader, events } = fakeBucket();
  assert.deepEqual(await uploader.uploadPrivateRecording(
    source, 'private/recordings/other_org/call_fixture/rec_fixture.m4a', digest, metadata,
  ), { verified: false });
  assert.deepEqual(events, []);
});

test('no read or cleanup follows an unrelated upload failure', async (t) => {
  const { dir, source } = await makeSource();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { uploader, events } = fakeBucket({ uploadCode: 503 });
  assert.deepEqual(await uploader.uploadPrivateRecording(source, objectPath, digest, metadata), { verified: false });
  assert.deepEqual(events, ['create-only']);
  assert.deepEqual(await readFile(source), contents);
});

test('recording worker keeps the WAV on failed verification and records the generation on success', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'crmos-gcs-worker-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const localFilePath = path.join(dir, 'source.wav');
  const data = Buffer.alloc(1600);
  const wav = Buffer.alloc(44);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(data.length, 40);
  await writeFile(localFilePath, Buffer.concat([wav, data]));
  const job = {
    recordingId, organizationId, callId, localFilePath, attempts: 0, maxAttempts: 2, status: 'queued' as const,
  };

  const failingStore = fakeBucket({ mutateRead: true });
  const queued = await new RecordingPipelineWorker(failingStore.uploader, dir).processJob(job);
  assert.equal(queued.status, 'queued');
  assert.equal(queued.storageGeneration, undefined);
  assert.ok((await stat(localFilePath)).size > 0);
  assert.deepEqual(failingStore.events, ['create-only', 'object-metadata', 'generation-read']);

  const workingStore = fakeBucket();
  const completed = await new RecordingPipelineWorker(workingStore.uploader, dir).processJob(queued);
  assert.equal(completed.status, 'uploaded');
  assert.equal(completed.storageObjectPath, objectPath);
  assert.equal(completed.storageGeneration, String(generation));
  await assert.rejects(stat(localFilePath), { code: 'ENOENT' });
});

test('production recording requires an explicit existing bucket and verifies privacy policy', () => {
  const env = { FIREBASE_PROJECT_ID: 'crmosone-dev' };
  assert.throws(() => productionRecordingBucketName(env), /supplied explicitly/);
  assert.throws(() => productionRecordingBucketName({
    ...env, RECORDING_STORAGE_BUCKET: 'gs://public-bucket',
  }), /supplied explicitly/);
  assert.throws(() => productionRecordingBucketName({
    ...env, RECORDING_STORAGE_BUCKET: bucketName, STORAGE_EMULATOR_HOST: 'http://localhost',
  }), /emulator configuration/);
  assert.equal(productionRecordingBucketName({ ...env, RECORDING_STORAGE_BUCKET: bucketName }), bucketName);
  assert.throws(() => assertPrivateRecordingBucket({ iamConfiguration: {
    publicAccessPrevention: 'inherited', uniformBucketLevelAccess: { enabled: true },
  } }), /requires uniform/);
  assert.throws(() => assertPrivateRecordingBucket({ iamConfiguration: {
    publicAccessPrevention: 'enforced', uniformBucketLevelAccess: { enabled: false },
  } }), /requires uniform/);
  assert.doesNotThrow(() => assertPrivateRecordingBucket({ iamConfiguration: {
    publicAccessPrevention: 'enforced', uniformBucketLevelAccess: { enabled: true },
  } }));
});
