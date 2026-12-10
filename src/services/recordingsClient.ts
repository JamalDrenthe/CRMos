import { auth } from '@/lib/firebase';
import { getTelephonyApiBaseUrl } from './telephonyClient';

export type RecordingSummary = {
  id: string;
  recordedAtMs: number;
  durationSeconds: number;
  direction: 'inbound' | 'outbound';
};

const maxPlaybackBytes = 32_000_000;
const recordingId = /^[A-Za-z0-9_-]{1,128}$/;

export class RecordingRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('Recording request failed.');
    this.status = status;
  }
}

async function request(suffix: string, uid: string, signal: AbortSignal): Promise<Response> {
  await auth.authStateReady();
  signal.throwIfAborted();
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new RecordingRequestError(401);
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new RecordingRequestError(401);
  const response = await fetch(`${getTelephonyApiBaseUrl().replace(/\/$/, '')}/api/v1/telephony/recordings${suffix}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal,
  });
  if (!response.ok) throw new RecordingRequestError(response.status);
  return response;
}

export async function getRecordings(uid: string, signal: AbortSignal, cursor?: string): Promise<{
  recordings: RecordingSummary[];
  nextCursor: string | null;
}> {
  const response = await request(cursor ? `?cursor=${encodeURIComponent(cursor)}` : '', uid, signal);
  const payload = await response.json() as { recordings?: unknown; nextCursor?: unknown };
  if (!Array.isArray(payload.recordings) || payload.recordings.length > 50 ||
    !(payload.nextCursor === null || (typeof payload.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,250}$/.test(payload.nextCursor)))) {
    throw new RecordingRequestError(502);
  }
  const entries = payload.recordings as Partial<RecordingSummary>[];
  if (!entries.every((entry) => entry && typeof entry.id === 'string' && recordingId.test(entry.id)
    && typeof entry.recordedAtMs === 'number' && Number.isSafeInteger(entry.recordedAtMs)
    && entry.recordedAtMs >= 1 && entry.recordedAtMs <= 8_640_000_000_000_000
    && typeof entry.durationSeconds === 'number' && Number.isSafeInteger(entry.durationSeconds)
    && entry.durationSeconds >= 1 && entry.durationSeconds <= 86_400
    && (entry.direction === 'inbound' || entry.direction === 'outbound'))) {
    throw new RecordingRequestError(502);
  }
  return {
    recordings: (entries as RecordingSummary[]).map(({ id, recordedAtMs, durationSeconds, direction }) =>
      ({ id, recordedAtMs, durationSeconds, direction })),
    nextCursor: payload.nextCursor,
  };
}

export async function getRecordingAudio(id: string, uid: string, signal: AbortSignal): Promise<Blob> {
  if (!recordingId.test(id)) throw new RecordingRequestError(404);
  const response = await request(`/${encodeURIComponent(id)}/audio`, uid, signal);
  const length = Number(response.headers.get('content-length'));
  if (!response.body || response.headers.get('content-type') !== 'audio/mp4'
    || !Number.isSafeInteger(length) || length < 1 || length > maxPlaybackBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new RecordingRequestError(502);
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(length);
  let offset = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > length) throw new RecordingRequestError(502);
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (offset !== length) throw new RecordingRequestError(502);
  return new Blob([bytes], { type: 'audio/mp4' });
}
