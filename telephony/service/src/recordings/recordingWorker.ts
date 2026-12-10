import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const run = promisify(execFile);
const PATH_COMPONENT = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_INPUT_BYTES = 1_000_000_000;

export interface FinalizedCallMetadata {
  agentUid: string;
  recordedAtMs: number;
  durationSeconds: number;
  direction: 'inbound' | 'outbound';
}

export interface RecordingJob {
  // Supplied only by a trusted call-finalization workflow, not by the browser.
  catalogDetails?: FinalizedCallMetadata;
  recordingId: string;
  organizationId: string;
  callId: string;
  localFilePath: string;
  attempts: number;
  maxAttempts: number;
  status: 'queued' | 'processing' | 'uploaded' | 'failed';
  sha256?: string;
  storageObjectPath?: string;
  storageGeneration?: string;
  error?: string;
}

export type RecordingCatalogPublisher = (job: RecordingJob, verified: {
  generation: string;
  size: number;
  sha256: string;
}) => Promise<void>;

export interface StorageUploader {
  uploadPrivateRecording(
    localPath: string,
    destinationObjectPath: string,
    sha256: string,
    metadata: Record<string, string>
  ): Promise<{ verified: boolean; generation?: string }>;
}

/**
 * Processes completed Asterisk WAV recordings only. The caller must enqueue
 * after Asterisk closes the file, and enforce a single lease per recording.
 * A storage adapter must verify the exact bytes before reporting success.
 */
export class RecordingPipelineWorker {
  constructor(
    private readonly uploader: StorageUploader,
    private readonly spoolRoot: string,
    private readonly publish?: RecordingCatalogPublisher,
  ) {}

  public async computeSha256(filePath: string): Promise<string> {
    const hash = crypto.createHash('sha256');
    for await (const chunk of createReadStream(filePath)) hash.update(chunk);
    return hash.digest('hex');
  }

  public async processJob(job: RecordingJob, acknowledgeBeforeCleanup?: () => Promise<void>): Promise<RecordingJob> {
    const updated: RecordingJob = { ...job, status: 'processing', attempts: job.attempts + 1 };
    let tempDir: string | undefined;
    try {
      if (![job.organizationId, job.callId, job.recordingId].every((id) => PATH_COMPONENT.test(id))) {
        throw new Error('Invalid recording identifiers.');
      }
      if (this.publish && !job.catalogDetails) throw new Error('Finalized call metadata is required.');
      const root = await fs.realpath(this.spoolRoot);
      if (!path.isAbsolute(job.localFilePath) || path.extname(job.localFilePath).toLowerCase() !== '.wav') {
        throw new Error('Expected a local WAV recording.');
      }
      const source = await fs.realpath(job.localFilePath);
      const relative = path.relative(root, source);
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)
        || !(await fs.lstat(job.localFilePath)).isFile()) {
        throw new Error('Recording is outside the configured spool or is not a regular file.');
      }
      const stat = await fs.stat(source);
      if (!stat.isFile() || stat.size === 0 || stat.size > MAX_INPUT_BYTES) {
        throw new Error('Recording is empty or outside the supported size limit.');
      }

      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'crmos-encode-'));
      const normalized = path.join(tempDir, 'recording.m4a');
      try {
        await run('ffmpeg', [
          '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror',
          '-protocol_whitelist', 'file', '-f', 'wav', '-i', source,
          '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
          '-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart', normalized,
        ], { timeout: 120_000, maxBuffer: 128_000 });
      } catch {
        throw new Error('FFmpeg could not transcode the WAV recording.');
      }
      const size = (await fs.stat(normalized)).size;
      if (!size) throw new Error('FFmpeg output is empty.');
      await fs.chmod(normalized, 0o600);

      const sha256 = await this.computeSha256(normalized);
      const objectPath = `private/recordings/${job.organizationId}/${job.callId}/${job.recordingId}.m4a`;
      const result = await this.uploader.uploadPrivateRecording(normalized, objectPath, sha256, {
        organizationId: job.organizationId, callId: job.callId, recordingId: job.recordingId, sha256,
      });
      if (!result.verified) throw new Error('Storage upload integrity verification failed; retaining local spool file.');

      if (this.publish) {
        try {
          if (!result.generation) throw new Error('Missing storage generation.');
          await this.publish(job, { generation: result.generation, size, sha256 });
        } catch {
          throw new Error('Recording catalog publishing failed; retaining local spool file.');
        }
      }

      // Transactional lease acknowledgement must precede unlink. If a
      // process lost the lease or Firestore is unavailable, preserve the WAV
      // so its next owner can safely verify/retry the immutable upload.
      if (acknowledgeBeforeCleanup) {
        if (!this.publish || !result.generation) throw new Error('Verified catalog publication is required.');
        await acknowledgeBeforeCleanup();
      }
      const resultJob: RecordingJob = {
        ...updated, status: 'uploaded', sha256, storageObjectPath: objectPath,
        storageGeneration: result.generation, error: undefined,
      };
      try {
        await fs.unlink(source);
      } catch {
        if (!acknowledgeBeforeCleanup) throw new Error('Local recording cleanup failed.');
        // Upload, catalog and durable completion have already committed. An
        // orphan WAV needs operator cleanup, not a second upload.
        resultJob.error = 'Uploaded recording awaiting local cleanup.';
      }
      return resultJob;
    } catch (err) {
      return {
        ...updated,
        status: updated.attempts >= updated.maxAttempts ? 'failed' : 'queued',
        error: err instanceof Error ? err.message : 'Recording processing failed.',
      };
    } finally {
      if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
