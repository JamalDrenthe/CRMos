import { randomUUID } from 'node:crypto';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { AsteriskAriClient } from '../ari/ariClient.js';
import { productionFirebaseProjectId } from '../auth/firebaseAuth.js';
import {
  createRecordingIntake, matchesFinalizedRecording, validRecordingIntent, validRecordingName,
  type FinishedAriRecording, type RecordingIntakeStore, type RecordingIntent,
} from './recordingIntake.js';
import {
  claimRecording, transitionRecording, type PendingRecording, type QueueChange, type QueueState,
  type RecordingLease, type RecordingQueue,
} from './recordingQueue.js';

const key = /^[A-Za-z0-9_-]{1,128}$/;
const maxDurationSeconds = 1800;

function getState(data: FirebaseFirestore.DocumentData | undefined): QueueState | null {
  if (!data || !['queued', 'leased', 'complete', 'failed'].includes(data.state) ||
    !Number.isSafeInteger(data.attempts) || data.attempts < 0 ||
    (data.availableAtMs !== undefined && !Number.isSafeInteger(data.availableAtMs))) return null;
  return { state: data.state, attempts: data.attempts, availableAtMs: data.availableAtMs, token: data.token };
}

function getPending(id: string, data: FirebaseFirestore.DocumentData | undefined): PendingRecording | null {
  if (!data || !validRecordingName(id) || data.recordingId !== id ||
    typeof data.organizationId !== 'string' || !key.test(data.organizationId) ||
    typeof data.callId !== 'string' || !key.test(data.callId)) return null;
  const detail = data.catalogDetails;
  if (!detail || typeof detail.agentUid !== 'string' || !key.test(detail.agentUid) ||
    !Number.isSafeInteger(detail.recordedAtMs) || detail.recordedAtMs <= 0 ||
    !Number.isSafeInteger(detail.durationSeconds) || detail.durationSeconds < 1 ||
    detail.durationSeconds > maxDurationSeconds || !['inbound', 'outbound'].includes(detail.direction)) return null;
  return {
    recordingId: id, organizationId: data.organizationId, callId: data.callId,
    attempts: data.attempts,
    catalogDetails: {
      agentUid: detail.agentUid, recordedAtMs: detail.recordedAtMs,
      durationSeconds: detail.durationSeconds, direction: detail.direction,
    },
  };
}

function updateFields(change: QueueChange): FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData> {
  return {
    state: change.state, attempts: change.attempts,
    availableAtMs: change.availableAtMs ?? FieldValue.delete(),
    token: change.token ?? FieldValue.delete(),
  };
}

export function createFirestoreRecordingQueue(db: Firestore, now = Date.now): RecordingQueue & RecordingIntakeStore {
  const intents = db.collection('telephony_recording_intents');
  const jobs = db.collection('telephony_recording_jobs');

  async function transition(lease: RecordingLease, operation: 'renew' | 'complete' | 'retry') {
    if (!validRecordingName(lease.job.recordingId)) return false;
    const ref = jobs.doc(lease.job.recordingId);
    return db.runTransaction(async (tx) => {
      const current = getState((await tx.get(ref)).data());
      const change = current ? transitionRecording(current, now(), lease.token, operation) : null;
      if (!change) return false;
      tx.update(ref, updateFields(change));
      return true;
    });
  }

  return {
    async saveIntent(intent) {
      if (!validRecordingIntent(intent)) throw new Error('Invalid recording intent.');
      // Never replace ownership, consent or timestamp for an existing ARI name.
      await intents.doc(intent.recordingId).create({ ...intent, state: 'expected' });
    },

    async finalize(event: FinishedAriRecording) {
      if (!validRecordingName(event.recordingId)) return 'ignored';
      const intentRef = intents.doc(event.recordingId);
      const jobRef = jobs.doc(event.recordingId);
      return db.runTransaction(async (tx) => {
        const [intentSnapshot, jobSnapshot] = await tx.getAll(intentRef, jobRef);
        const data = intentSnapshot.data();
        if (!data || !matchesFinalizedRecording(data as RecordingIntent, event)) return 'ignored';
        if (data.state === 'finalized' && jobSnapshot.exists) {
          return data.durationSeconds === event.durationSeconds && data.endedAtMs === event.endedAtMs
            ? 'duplicate' : 'ignored';
        }
        if (data.state !== 'expected' || jobSnapshot.exists) return 'ignored';
        const intent = data as RecordingIntent;
        const job: PendingRecording & QueueState = {
          recordingId: intent.recordingId, organizationId: intent.organizationId, callId: intent.callId,
          catalogDetails: {
            agentUid: intent.agentUid, direction: intent.direction,
            recordedAtMs: intent.recordedAtMs, durationSeconds: event.durationSeconds,
          },
          state: 'queued', attempts: 0, availableAtMs: now(),
        };
        tx.create(jobRef, job);
        tx.update(intentRef, { state: 'finalized', endedAtMs: event.endedAtMs, durationSeconds: event.durationSeconds });
        return 'queued';
      });
    },

    async claim() {
      const candidates = await jobs.where('availableAtMs', '<=', now()).orderBy('availableAtMs', 'asc').limit(10).get();
      for (const candidate of candidates.docs) {
        const token = randomUUID();
        const claim = await db.runTransaction(async (tx) => {
          const snapshot = await tx.get(candidate.ref);
          const data = snapshot.data();
          const state = getState(data);
          const job = getPending(snapshot.id, data);
          if (!state || !job) {
            if (snapshot.exists) tx.update(candidate.ref, updateFields({ state: 'failed', attempts: state?.attempts ?? 0 }));
            return null;
          }
          const change = claimRecording(state, now(), token);
          if (!change) return null;
          tx.update(candidate.ref, updateFields(change));
          return change.state === 'leased' ? { job: { ...job, attempts: change.attempts }, token } : null;
        });
        if (claim) return claim;
      }
      return null;
    },

    renew: (lease) => transition(lease, 'renew'),
    complete: (lease) => transition(lease, 'complete'),
    retry: (lease) => transition(lease, 'retry'),
  };
}

export function createProductionRecordingQueue(env: NodeJS.ProcessEnv = process.env) {
  const projectId = productionFirebaseProjectId(env);
  const name = 'crmos-telephony-recording-queue';
  const existing = getApps().find((app) => app.name === name);
  if (existing && existing.options.projectId !== projectId) throw new Error('Unexpected recording queue project.');
  const app = existing ?? initializeApp({ projectId, credential: applicationDefault() }, name);
  return createFirestoreRecordingQueue(getFirestore(app));
}

export function createProductionRecordingIntake(client: AsteriskAriClient, env: NodeJS.ProcessEnv = process.env) {
  const ariApp = env.ASTERISK_ARI_APP;
  if (!ariApp) throw new Error('An explicit ASTERISK_ARI_APP is required for recording intake.');
  return createRecordingIntake(createProductionRecordingQueue(env), {
    enabled: env.NODE_ENV === 'production' && env.RECORDING_ENABLED === 'true',
    ariApp,
  }, ({ bridgeId, recordingId }) => client.startBridgeRecording(bridgeId, recordingId));
}
