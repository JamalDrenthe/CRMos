import path from 'node:path';
import type { FinalizedCallMetadata, RecordingJob } from './recordingWorker.js';
import { validRecordingName } from './recordingIntake.js';

const leaseMs = 5 * 60_000;
export const leaseHeartbeatMs = 30_000;
export const recordingMaxAttempts = 5;
const id = /^[A-Za-z0-9_-]{1,128}$/;

export interface PendingRecording {
  recordingId: string;
  organizationId: string;
  callId: string;
  catalogDetails: FinalizedCallMetadata;
  attempts: number;
}

export interface RecordingLease {
  job: PendingRecording;
  token: string;
}

export interface RecordingQueue {
  claim(): Promise<RecordingLease | null>;
  renew(lease: RecordingLease): Promise<boolean>;
  complete(lease: RecordingLease): Promise<boolean>;
  retry(lease: RecordingLease): Promise<boolean>;
}

export interface QueueState {
  state: 'queued' | 'leased' | 'complete' | 'failed';
  attempts: number;
  availableAtMs?: number;
  token?: string;
}

export interface QueueChange {
  state: QueueState['state'];
  attempts: number;
  availableAtMs?: number;
  token?: string;
}

export function leaseAvailable(state: QueueState, now: number): boolean {
  return (state.state === 'queued' || state.state === 'leased') &&
    typeof state.availableAtMs === 'number' && state.availableAtMs <= now;
}

export function claimRecording(state: QueueState, now: number, token: string): QueueChange | null {
  if (!leaseAvailable(state, now) || !Number.isInteger(state.attempts) || state.attempts < 0) return null;
  if (state.attempts >= recordingMaxAttempts) return { state: 'failed', attempts: state.attempts };
  return { state: 'leased', attempts: state.attempts + 1, availableAtMs: now + leaseMs, token };
}

export function transitionRecording(
  state: QueueState, now: number, token: string, operation: 'renew' | 'complete' | 'retry',
): QueueChange | null {
  if (state.state !== 'leased' || state.token !== token ||
    typeof state.availableAtMs !== 'number' || state.availableAtMs <= now) return null;
  if (operation === 'renew') {
    return { state: 'leased', attempts: state.attempts, availableAtMs: now + leaseMs, token };
  }
  if (operation === 'complete') return { state: 'complete', attempts: state.attempts };
  if (state.attempts >= recordingMaxAttempts) return { state: 'failed', attempts: state.attempts };
  return { state: 'queued', attempts: state.attempts, availableAtMs: now + 5_000 * (2 ** (state.attempts - 1)) };
}

export function asRecordingJob(lease: RecordingLease, spoolRoot: string): RecordingJob {
  const { job } = lease;
  if (!validRecordingName(job.recordingId) || !path.isAbsolute(spoolRoot) ||
    !id.test(job.organizationId) || !id.test(job.callId) || !id.test(job.catalogDetails.agentUid)) {
    throw new Error('Invalid queued recording.');
  }
  return {
    recordingId: job.recordingId,
    organizationId: job.organizationId,
    callId: job.callId,
    catalogDetails: job.catalogDetails,
    // Derive local disk names solely from the validated ARI name and worker
    // spool. Never load a path from Firestore, an event payload or a browser.
    localFilePath: path.join(spoolRoot, job.recordingId + '.wav'),
    attempts: job.attempts - 1,
    maxAttempts: recordingMaxAttempts,
    status: 'queued',
  };
}

export type ProcessRecording = (
  job: RecordingJob,
  acknowledgeBeforeCleanup: () => Promise<void>,
) => Promise<RecordingJob>;

export async function consumeOneRecording(
  queue: RecordingQueue,
  process: ProcessRecording,
  spoolRoot: string,
  report: (event: 'lease_lost' | 'cleanup_pending') => void = () => undefined,
  heartbeatMs = leaseHeartbeatMs,
): Promise<boolean> {
  const lease = await queue.claim();
  if (!lease) return false;

  let renewing = false;
  let completed = false;
  let lost = false;
  const renewal = setInterval(() => {
    if (renewing || lost || completed) return;
    renewing = true;
    void queue.renew(lease).then(
      (ok) => { if (!ok) lost = true; },
      () => { lost = true; },
    ).finally(() => { renewing = false; });
  }, heartbeatMs);

  try {
    const job = asRecordingJob(lease, spoolRoot);
    const processed = await process(job, async () => {
      if (lost || !(await queue.complete(lease))) {
        lost = true;
        throw new Error('Recording lease expired before completion.');
      }
      completed = true;
    });
    if (completed) {
      if (processed.error) report('cleanup_pending');
    } else if (lost || !(await queue.retry(lease))) {
      report('lease_lost');
    }
    return true;
  } finally {
    clearInterval(renewal);
  }
}
