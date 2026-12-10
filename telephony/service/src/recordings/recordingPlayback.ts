import type { IncomingMessage, ServerResponse } from 'node:http';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { AuthenticatedPrincipal } from '../server.js';

const segment = /^[A-Za-z0-9_-]{1,128}$/;
const path = '/api/v1/telephony/recordings';
const audioType = 'audio/mp4';
export const RECORDING_LIST_LIMIT = 50;
export const MAX_PLAYBACK_BYTES = 32_000_000;
const transferTimeoutMs = 120_000;
const origins = new Set(['https://crmos.one', 'https://www.crmos.one']);

export interface RecordingEntry {
  id: string;
  organizationId: string;
  agentUid: string;
  callId: string;
  recordedAtMs: number;
  durationSeconds: number;
  direction: 'inbound' | 'outbound';
  storageGeneration: string;
  size: number;
  sha256: string;
}

export interface RecordingScope {
  organizationId: string;
  agentUid?: string;
}

export interface RecordingCursor {
  recordedAtMs: number;
  id: string;
}

export interface RecordingPage {
  entries: RecordingEntry[];
  nextCursor: RecordingCursor | null;
}

export interface RecordingPlaybackStore {
  list(scope: RecordingScope, limit: number, cursor: RecordingCursor | null): Promise<RecordingPage>;
  lookup(scope: RecordingScope, id: string): Promise<RecordingEntry | null>;
  open(entry: RecordingEntry): Promise<Readable | null>;
}

export function isRecordingPath(pathname: string): boolean {
  return pathname === path || pathname.startsWith(path + '/');
}

export function applyRecordingHeaders(req: IncomingMessage, res: ServerResponse): boolean {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) return false;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  return true;
}

export function recordingReply(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function scopeOf(principal: AuthenticatedPrincipal): RecordingScope | null {
  if (!segment.test(principal.organizationId) || !segment.test(principal.uid)) return null;
  return {
    organizationId: principal.organizationId,
    // Calling privileges (including platform drain) do not imply cross-tenant playback.
    agentUid: principal.role === 'org_admin' ? undefined : principal.uid,
  };
}

export function validRecordingTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) &&
    value >= 1 && value <= 8_640_000_000_000_000;
}

export function parseRecordingCursor(value: string): RecordingCursor | null {
  if (!/^[A-Za-z0-9_-]{1,250}$/.test(value)) return null;
  try {
    const tuple: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Array.isArray(tuple) || tuple.length !== 2 ||
      !validRecordingTimestamp(tuple[0]) || typeof tuple[1] !== 'string' || !segment.test(tuple[1])) return null;
    return { recordedAtMs: tuple[0], id: tuple[1] };
  } catch {
    return null;
  }
}

function encodeRecordingCursor(cursor: RecordingCursor): string {
  return Buffer.from(JSON.stringify([cursor.recordedAtMs, cursor.id]), 'utf8').toString('base64url');
}

function inScope(entry: RecordingEntry, scope: RecordingScope): boolean {
  return entry.organizationId === scope.organizationId &&
    (scope.agentUid === undefined || scope.agentUid === entry.agentUid);
}

export function decodeRecordingEntry(id: string, value: Record<string, unknown> | undefined): RecordingEntry | null {
  if (!value || value.status !== 'uploaded' || !segment.test(id)) return null;
  const { organizationId, agentUid, callId, recordedAtMs, durationSeconds, direction, storageGeneration, size, sha256 } = value;
  if (![organizationId, agentUid, callId].every((item) => typeof item === 'string' && segment.test(item)) ||
    !validRecordingTimestamp(recordedAtMs) ||
    typeof durationSeconds !== 'number' || !Number.isSafeInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 86_400 ||
    (direction !== 'inbound' && direction !== 'outbound') ||
    typeof storageGeneration !== 'string' || !/^[1-9]\d*$/.test(storageGeneration) ||
    !Number.isSafeInteger(Number(storageGeneration)) ||
    typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > MAX_PLAYBACK_BYTES ||
    typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  return { id, organizationId: organizationId as string, agentUid: agentUid as string, callId: callId as string,
    recordedAtMs, durationSeconds, direction, storageGeneration, size, sha256 };
}

export function canonicalRecordingKey(entry: RecordingEntry): string {
  return `private/recordings/${entry.organizationId}/${entry.callId}/${entry.id}.m4a`;
}

export function createRecordingHandlers(store?: RecordingPlaybackStore) {
  let openStreams = 0;
  const activeUsers = new Set<string>();

  return async (req: IncomingMessage, res: ServerResponse, url: URL, principal: AuthenticatedPrincipal) => {
    const pathname = url.pathname;
    const scope = scopeOf(principal);
    if (!scope) return recordingReply(res, 403, { error: 'Recording access is restricted.' });
    if (req.method !== 'GET') return recordingReply(res, 405, { error: 'Unsupported method.' });
    const suffix = pathname === path ? '' : pathname.slice(path.length);
    const audio = /^\/([A-Za-z0-9_-]{1,128})\/audio$/.exec(suffix);
    if (suffix && !audio) return recordingReply(res, 404, { error: 'Recording not available.' });
    if (!store) return recordingReply(res, 503, { error: 'Recording service unavailable.' });

    if (!audio) {
      const cursorValues = url.searchParams.getAll('cursor');
      const cursor = cursorValues.length === 1 ? parseRecordingCursor(cursorValues[0]) : null;
      if (cursorValues.length > 1 || (cursorValues.length === 1 && !cursor)) {
        return recordingReply(res, 400, { error: 'Invalid recording page.' });
      }
      try {
        const { entries, nextCursor } = await store.list(scope, RECORDING_LIST_LIMIT, cursor);
        return recordingReply(res, 200, {
          recordings: entries.slice(0, RECORDING_LIST_LIMIT)
            .filter((entry) => inScope(entry, scope))
            .map(({ id, recordedAtMs, durationSeconds, direction }) => ({ id, recordedAtMs, durationSeconds, direction })),
          nextCursor: nextCursor ? encodeRecordingCursor(nextCursor) : null,
        });
      } catch {
        return recordingReply(res, 503, { error: 'Recording service unavailable.' });
      }
    }

    const slot = JSON.stringify([scope.organizationId, principal.uid]);
    if (openStreams >= 4 || activeUsers.has(slot)) {
      return recordingReply(res, 429, { error: 'Too many active recordings.' });
    }
    openStreams++;
    activeUsers.add(slot);
    try {
      const entry = await store.lookup(scope, audio[1]);
      if (!entry || entry.id !== audio[1] || !inScope(entry, scope) ||
        !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > MAX_PLAYBACK_BYTES) {
        return recordingReply(res, 404, { error: 'Recording not available.' });
      }
      const source = await store.open(entry);
      if (!source) return recordingReply(res, 404, { error: 'Recording not available.' });
      if (res.destroyed) {
        source.destroy();
        return;
      }

      let bytes = 0;
      const limiter = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          bytes += chunk.length;
          if (bytes > entry.size) return done(new Error('Recording response exceeded its expected size.'));
          done(null, chunk);
        },
        flush(done) {
          done(bytes === entry.size ? undefined : new Error('Recording response was incomplete.'));
        },
      });
      res.writeHead(200, {
        'Content-Type': audioType,
        'Content-Length': entry.size,
        'Content-Disposition': 'inline',
        'Accept-Ranges': 'none',
      });
      await pipeline(source, limiter, res, { signal: AbortSignal.timeout(transferTimeoutMs) });
    } catch {
      if (!res.headersSent && !res.destroyed) {
        return recordingReply(res, 503, { error: 'Recording service unavailable.' });
      }
      if (!res.destroyed) res.destroy();
    } finally {
      openStreams--;
      activeUsers.delete(slot);
    }
  };
}
