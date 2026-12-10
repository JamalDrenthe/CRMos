import type { Firestore } from 'firebase-admin/firestore';
import { decodeRecordingEntry, type RecordingEntry } from './recordingPlayback.js';
import type { RecordingCatalogPublisher } from './recordingWorker.js';

export function recordingCatalogCollection(db: Firestore, organizationId: string) {
  return db.collection('telephony_recording_catalog').doc(organizationId).collection('private_recording_entries');
}

interface RecordingCatalogWriter {
  create(entry: RecordingEntry): Promise<void>;
  get(organizationId: string, recordingId: string): Promise<RecordingEntry | null>;
}

export function createRecordingCatalogPublisher(writer: RecordingCatalogWriter): RecordingCatalogPublisher {
  return async (job, verified) => {
    const entry = decodeRecordingEntry(job.recordingId, {
      status: 'uploaded',
      organizationId: job.organizationId,
      callId: job.callId,
      agentUid: job.catalogDetails?.agentUid,
      recordedAtMs: job.catalogDetails?.recordedAtMs,
      durationSeconds: job.catalogDetails?.durationSeconds,
      direction: job.catalogDetails?.direction,
      storageGeneration: verified.generation,
      size: verified.size,
      sha256: verified.sha256,
    });
    if (!entry || entry.organizationId !== job.organizationId || entry.callId !== job.callId) {
      throw new Error('Invalid finalized recording catalog metadata.');
    }
    try {
      await writer.create(entry);
    } catch (error) {
      // A retry can observe a completed prior create. Do not patch, reassign
      // or replace the entry if the immutable call/upload identity changed.
      if (!error || typeof error !== 'object' || !('code' in error) ||
        (error.code !== 6 && error.code !== 'already-exists')) throw error;
      const previous = await writer.get(entry.organizationId, entry.id);
      if (!previous || !(Object.keys(entry) as Array<keyof RecordingEntry>).every((key) => entry[key] === previous[key])) {
        throw new Error('Recording catalog entry conflicts with the verified upload.');
      }
    }
  };
}

export function createFirestoreRecordingCatalogPublisher(db: Firestore): RecordingCatalogPublisher {
  return createRecordingCatalogPublisher({
    async create(entry) {
      const { id, ...fields } = entry;
      await recordingCatalogCollection(db, entry.organizationId).doc(id).create({ status: 'uploaded', ...fields });
    },
    async get(organizationId, recordingId) {
      const existing = await recordingCatalogCollection(db, organizationId).doc(recordingId).get();
      return decodeRecordingEntry(recordingId, existing.data());
    },
  });
}
