import { randomUUID } from 'node:crypto';
import type { FinalizedCallMetadata } from './recordingWorker.js';

const segment = /^[A-Za-z0-9_-]{1,128}$/;
const bridge = /^[A-Za-z0-9_.-]{1,128}$/;
const recordingName = /^rec_[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxRecordingSeconds = 1800;

export interface RecordingIntent {
  recordingId: string;
  organizationId: string;
  callId: string;
  agentUid: string;
  approvalId: string;
  bridgeId: string;
  direction: FinalizedCallMetadata['direction'];
  recordedAtMs: number;
}

export interface FinishedAriRecording {
  recordingId: string;
  bridgeId: string;
  endedAtMs: number;
  durationSeconds: number;
}

export interface RecordingIntakeStore {
  saveIntent(intent: RecordingIntent): Promise<void>;
  finalize(event: FinishedAriRecording): Promise<'queued' | 'duplicate' | 'ignored'>;
}

export function validRecordingName(value: unknown): value is string {
  return typeof value === 'string' && recordingName.test(value);
}

export function validRecordingIntent(intent: RecordingIntent): boolean {
  return validRecordingName(intent.recordingId) &&
    [intent.organizationId, intent.callId, intent.agentUid, intent.approvalId].every((part) =>
      typeof part === 'string' && segment.test(part)) &&
    typeof intent.bridgeId === 'string' && bridge.test(intent.bridgeId) &&
    (intent.direction === 'inbound' || intent.direction === 'outbound') &&
    Number.isSafeInteger(intent.recordedAtMs) && intent.recordedAtMs > 0;
}

export function matchesFinalizedRecording(intent: RecordingIntent, event: FinishedAriRecording): boolean {
  return validRecordingIntent(intent) && event.recordingId === intent.recordingId &&
    event.bridgeId === intent.bridgeId && Number.isSafeInteger(event.durationSeconds) &&
    event.durationSeconds >= 1 && event.durationSeconds <= maxRecordingSeconds &&
    Number.isSafeInteger(event.endedAtMs) && event.endedAtMs >= intent.recordedAtMs &&
    event.endedAtMs <= intent.recordedAtMs + (maxRecordingSeconds + 300) * 1000 &&
    event.durationSeconds * 1000 <= event.endedAtMs - intent.recordedAtMs + 2000;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function parseAriFinishedRecording(raw: unknown, ariApp: string): FinishedAriRecording | null {
  const event = asRecord(raw);
  if (!event || event.type !== 'RecordingFinished' || event.application !== ariApp ||
    typeof event.timestamp !== 'string' || event.timestamp.length > 40) return null;
  const data = asRecord(event.recording);
  if (!data || !validRecordingName(data.name) || data.format !== 'wav' || data.state !== 'done' ||
    typeof data.target_uri !== 'string' || !data.target_uri.startsWith('bridge:') ||
    typeof data.duration !== 'number' || !Number.isSafeInteger(data.duration) ||
    data.duration < 1 || data.duration > maxRecordingSeconds) return null;
  const bridgeId = data.target_uri.slice('bridge:'.length);
  const endedAtMs = Date.parse(event.timestamp);
  if (!bridge.test(bridgeId) || !Number.isSafeInteger(endedAtMs) || endedAtMs <= 0) return null;
  return { recordingId: data.name, bridgeId, endedAtMs, durationSeconds: data.duration };
}

/**
 * Internal interface for the trusted, authenticated ARI event subscriber and
 * the policy-enforcing server call coordinator. Not a browser/API endpoint.
 */
export function createRecordingIntake(
  store: RecordingIntakeStore,
  config: { enabled: boolean; ariApp: string },
  startAriRecording: (record: { bridgeId: string; recordingId: string }) => Promise<void>,
  now = Date.now,
) {
  return {
    async startAfterApproval(request: Omit<RecordingIntent, 'recordingId' | 'recordedAtMs'> & {
      policyDecision: 'approved';
    }): Promise<string> {
      // The internal coordinator must supply the actual approved server policy
      // decision for the call. A prior browser checkbox is not consent.
      if (!config.enabled || request.policyDecision !== 'approved') throw new Error('Recording is not authorized.');
      const intent: RecordingIntent = {
        recordingId: `rec_${randomUUID()}`,
        organizationId: request.organizationId,
        callId: request.callId,
        agentUid: request.agentUid,
        approvalId: request.approvalId,
        bridgeId: request.bridgeId,
        direction: request.direction,
        recordedAtMs: now(),
      };
      if (!validRecordingIntent(intent)) throw new Error('Invalid recording intent.');
      // Commit before starting ARI so a fast RecordingFinished cannot race
      // ahead of the authoritative call ownership/consent correlation.
      await store.saveIntent(intent);
      await startAriRecording({ bridgeId: intent.bridgeId, recordingId: intent.recordingId });
      return intent.recordingId;
    },
    async onAriEvent(raw: unknown): Promise<'queued' | 'duplicate' | 'ignored'> {
      if (!config.enabled) return 'ignored';
      const event = parseAriFinishedRecording(raw, config.ariApp);
      return event ? store.finalize(event) : 'ignored';
    },
  };
}
