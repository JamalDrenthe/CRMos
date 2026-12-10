import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { productionFirebaseProjectId } from '../auth/firebaseAuth.js';
import { recordingCatalogCollection } from './firebaseRecordingCatalog.js';
import { assertPrivateRecordingBucket, productionRecordingBucketName } from './firebaseRecordingStorage.js';
import {
  canonicalRecordingKey,
  decodeRecordingEntry,
  validRecordingTimestamp,
  type RecordingEntry,
  type RecordingPlaybackStore,
} from './recordingPlayback.js';

export async function createProductionRecordingPlaybackStore(
  env: NodeJS.ProcessEnv = process.env,
): Promise<RecordingPlaybackStore> {
  const projectId = productionFirebaseProjectId(env);
  const bucketName = productionRecordingBucketName(env);

  const name = 'crmos-telephony-playback';
  const existing = getApps().find((app) => app.name === name);
  if (existing && (existing.options.projectId !== projectId || existing.options.storageBucket !== bucketName)) {
    throw new Error('Existing playback app uses unexpected configuration.');
  }
  const app = existing ?? initializeApp({
    projectId, storageBucket: bucketName, credential: applicationDefault(),
  }, name);
  const db = getFirestore(app);
  const bucket = getStorage(app).bucket(bucketName);
  const [bucketMetadata] = await bucket.getMetadata();
  assertPrivateRecordingBucket(bucketMetadata);
  const catalog = (orgId: string) => recordingCatalogCollection(db, orgId);

  return {
    async list(scope, limit, cursor) {
      const references = catalog(scope.organizationId);
      const filtered = scope.agentUid === undefined ? references : references.where('agentUid', '==', scope.agentUid);
      const ordered = filtered.orderBy('recordedAtMs', 'desc').orderBy(FieldPath.documentId(), 'desc');
      const query = cursor ? ordered.startAfter(cursor.recordedAtMs, cursor.id) : ordered;
      const snapshot = await query.limit(limit + 1).get();
      const page = snapshot.docs.slice(0, limit);
      const boundary = page.at(-1);
      const recordedAtMs = boundary?.get('recordedAtMs') as unknown;
      if (snapshot.size > limit && (!boundary || !validRecordingTimestamp(recordedAtMs))) {
        throw new Error('Invalid recording catalog order.');
      }
      return {
        entries: page.map((doc) => decodeRecordingEntry(doc.id, doc.data()))
          .filter((entry): entry is RecordingEntry => entry !== null),
        nextCursor: snapshot.size > limit && boundary && validRecordingTimestamp(recordedAtMs)
          ? { recordedAtMs, id: boundary.id }
          : null,
      };
    },
    async lookup(scope, id) {
      const doc = await catalog(scope.organizationId).doc(id).get();
      const entry = decodeRecordingEntry(id, doc.data());
      if (!entry || entry.organizationId !== scope.organizationId ||
        (scope.agentUid !== undefined && entry.agentUid !== scope.agentUid)) return null;
      return entry;
    },
    async open(entry) {
      const key = canonicalRecordingKey(entry);
      const generation = Number(entry.storageGeneration);
      const file = bucket.file(key, { generation });
      const [metadata] = await file.getMetadata();
      if (String(metadata.generation) !== entry.storageGeneration || metadata.name !== key ||
        metadata.bucket !== bucketName || String(metadata.size) !== String(entry.size) ||
        metadata.contentEncoding || metadata.contentType !== 'audio/mp4' ||
        metadata.metadata?.organizationId !== entry.organizationId ||
        metadata.metadata?.callId !== entry.callId ||
        metadata.metadata?.recordingId !== entry.id ||
        metadata.metadata?.sha256 !== entry.sha256 ||
        Object.keys(metadata.metadata).length !== 4) return null;
      // Generation-qualified SDK read; no signed URLs, download tokens or raw keys.
      return file.createReadStream({ decompress: false, validation: 'crc32c' });
    },
  };
}
