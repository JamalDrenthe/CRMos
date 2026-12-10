import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { Writable, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { productionFirebaseProjectId } from '../auth/firebaseAuth.js';
import { createFirestoreRecordingCatalogPublisher } from './firebaseRecordingCatalog.js';
import { RecordingPipelineWorker, type StorageUploader } from './recordingWorker.js';

const segment = /^[A-Za-z0-9_-]{1,128}$/;
const sha256Format = /^[a-f0-9]{64}$/;
const contentType = 'audio/mp4';
const cacheControl = 'private, no-store, max-age=0';
const maxRecordingBytes = 256_000_000;
const transferTimeoutMs = 120_000;

interface RecordingMetadata {
  bucket?: string;
  name?: string;
  generation?: number | string;
  size?: number | string;
  contentType?: string;
  contentEncoding?: string;
  cacheControl?: string;
  metadata?: Record<string, unknown>;
}

interface RecordingFile {
  createWriteStream(options: {
    resumable: false;
    validation: false;
    timeout: number;
    preconditionOpts: { ifGenerationMatch: 0 };
    metadata: { contentType: string; cacheControl: string; metadata: Record<string, string> };
  }): Writable;
  getMetadata(): Promise<[RecordingMetadata, ...unknown[]]>;
  createReadStream(options: { decompress: false }): Readable;
}

interface RecordingBucket {
  readonly name: string;
  file(objectPath: string, options?: { generation: number }): RecordingFile;
}

export function productionRecordingBucketName(env: NodeJS.ProcessEnv): string {
  productionFirebaseProjectId(env);
  if (env.FIREBASE_STORAGE_EMULATOR_HOST !== undefined || env.STORAGE_EMULATOR_HOST !== undefined) {
    throw new Error('Storage emulator configuration is not permitted for production recordings.');
  }
  const bucketName = env.RECORDING_STORAGE_BUCKET;
  if (!bucketName || !/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(bucketName)
    || bucketName.split('.').some((label) => label.length > 63 || label === '')
    || /^\d{1,3}(\.\d{1,3}){3}$/.test(bucketName)) {
    throw new Error('An existing private RECORDING_STORAGE_BUCKET name must be supplied explicitly.');
  }
  return bucketName;
}

export function assertPrivateRecordingBucket(metadata: {
  iamConfiguration?: {
    uniformBucketLevelAccess?: { enabled?: boolean };
    publicAccessPrevention?: string;
  };
}): void {
  if (metadata.iamConfiguration?.uniformBucketLevelAccess?.enabled !== true
    || metadata.iamConfiguration.publicAccessPrevention !== 'enforced') {
    throw new Error('The recording bucket requires uniform bucket-level access and enforced public access prevention.');
  }
}

function positiveSafeInteger(value: number | string | undefined): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^[1-9]\d*$/.test(value))) return;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

function isAlreadyCreated(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  return error.code === 412 || error.code === '412';
}

export class FirebaseRecordingStorageUploader implements StorageUploader {
  constructor(private readonly bucket: RecordingBucket) {}

  async uploadPrivateRecording(
    localPath: string,
    destinationObjectPath: string,
    sha256: string,
    metadata: Record<string, string>,
  ): Promise<{ verified: boolean; generation?: string }> {
    const { organizationId, callId, recordingId } = metadata;
    const validIds = [organizationId, callId, recordingId].every((id) =>
      typeof id === 'string' && segment.test(id));
    const canonicalPath = `private/recordings/${organizationId}/${callId}/${recordingId}.m4a`;
    if (!validIds || destinationObjectPath !== canonicalPath ||
      !sha256Format.test(sha256) || metadata.sha256 !== sha256) {
      return { verified: false };
    }

    const expectedMetadata = { organizationId, callId, recordingId, sha256 };
    try {
      const file = await lstat(localPath);
      if (!file.isFile() || file.size <= 0 || file.size > maxRecordingBytes) {
        return { verified: false };
      }

      const object = this.bucket.file(canonicalPath);
      try {
        await pipeline(
          createReadStream(localPath),
          object.createWriteStream({
            resumable: false,
            // Verify below with the expected SHA-256. Do not let the SDK
            // attempt to delete an object after failed automatic validation.
            validation: false,
            timeout: transferTimeoutMs,
            preconditionOpts: { ifGenerationMatch: 0 },
            metadata: { contentType, cacheControl, metadata: expectedMetadata },
          }),
          { signal: AbortSignal.timeout(transferTimeoutMs) },
        );
      } catch (error) {
        // If a previous attempt committed, verify the existing generation.
        // Never retry with an overwrite, update metadata, or delete an object.
        if (!isAlreadyCreated(error)) return { verified: false };
      }

      const [actual] = await object.getMetadata();
      const generation = positiveSafeInteger(actual.generation);
      if (generation === undefined || actual.bucket !== this.bucket.name || actual.name !== canonicalPath ||
        positiveSafeInteger(actual.size) !== file.size || actual.contentType !== contentType ||
        actual.cacheControl !== cacheControl || actual.contentEncoding ||
        !actual.metadata || Object.keys(actual.metadata).length !== Object.keys(expectedMetadata).length ||
        !Object.entries(expectedMetadata).every(([key, value]) => actual.metadata?.[key] === value)) {
        return { verified: false };
      }

      // Read only the verified object's immutable content generation, not all
      // objects or the floating current version. Never fetch signed/public URLs.
      const hash = createHash('sha256');
      let length = 0;
      const verifier = new Writable({
        write(chunk: Buffer, _encoding, done) {
          length += chunk.length;
          if (length > file.size) return done(new Error('Recording readback exceeds the expected length.'));
          hash.update(chunk);
          done();
        },
      });
      const versioned = this.bucket.file(canonicalPath, { generation });
      await pipeline(versioned.createReadStream({ decompress: false }), verifier, {
        signal: AbortSignal.timeout(transferTimeoutMs),
      });
      if (length !== file.size || hash.digest('hex') !== sha256) return { verified: false };
      return { verified: true, generation: String(generation) };
    } catch {
      // Report a generic failure to the worker; no SDK errors with bucket,
      // object path, credentials, or request details are propagated to jobs.
      return { verified: false };
    }
  }
}

/**
 * Factory for a future trusted queue consumer. It never creates a bucket,
 * changes IAM/privacy, starts a queue consumer or enables recording.
 */
export async function createProductionRecordingWorker(
  env: NodeJS.ProcessEnv = process.env,
): Promise<RecordingPipelineWorker> {
  const bucketName = productionRecordingBucketName(env);
  const spoolRoot = env.RECORDING_SPOOL_DIR;
  if (!spoolRoot?.startsWith('/')) throw new Error('An absolute RECORDING_SPOOL_DIR must be configured.');
  const projectId = productionFirebaseProjectId(env);
  const name = 'crmos-telephony-recordings';
  const existing = getApps().find((app) => app.name === name);
  if (existing && (existing.options.projectId !== projectId || existing.options.storageBucket !== bucketName)) {
    throw new Error('Existing recording worker Firebase app uses an unexpected project or bucket.');
  }
  const app = existing ?? initializeApp({
    projectId,
    storageBucket: bucketName,
    credential: applicationDefault(),
  }, name);
  const bucket = getStorage(app).bucket(bucketName);
  const [metadata] = await bucket.getMetadata();
  assertPrivateRecordingBucket(metadata);
  return new RecordingPipelineWorker(
    new FirebaseRecordingStorageUploader(bucket),
    spoolRoot,
    createFirestoreRecordingCatalogPublisher(getFirestore(app)),
  );
}
