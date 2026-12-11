import type { AsteriskAriClient } from './ariClient.js';
import type { PowerDialerEngine } from '../dialer/powerDialer.js';

export type AriCallLifecycleStatus =
  | 'dialing'
  | 'ringing'
  | 'answered'
  | 'completed'
  | 'busy'
  | 'no_answer'
  | 'rejected'
  | 'failed';

export interface AriChannelInfo {
  id: string;
  state?: string;
  name?: string;
  caller?: { number?: string; name?: string };
  connected?: { number?: string; name?: string };
  channelvars?: Record<string, string>;
}

export interface AriEvent {
  type: string;
  timestamp?: string;
  application?: string;
  channel?: AriChannelInfo;
  bridge?: { id: string; channels?: string[] };
  recording?: {
    name?: string;
    format?: string;
    state?: string;
    target_uri?: string;
    duration?: number;
  };
  cause?: number;
  cause_txt?: string;
  args?: string[];
}

export interface StasisCallTrack {
  callId: string;
  organizationId: string;
  agentId: string;
  customerChannelId?: string;
  agentChannelId?: string;
  bridgeId?: string;
  leadId?: string;
  recordingEnabled: boolean;
  consentVerified: boolean;
  recordingStarted: boolean;
  status: AriCallLifecycleStatus;
  startedAtMs: number;
  answeredAtMs?: number;
  endedAtMs?: number;
}

export interface FinalizedAriRecording {
  callId: string;
  organizationId: string;
  agentId: string;
  recordingName: string;
  format: string;
  durationSeconds?: number;
}

export interface StasisEventLoopOptions {
  ariClient: AsteriskAriClient;
  powerDialer?: PowerDialerEngine;
  onCallStateChange?: (track: StasisCallTrack) => void;
  onRecordingFinalized?: (recording: FinalizedAriRecording) => void;
  maxDedupeKeys?: number;
}

function mapCauseToOutcome(cause?: number): {
  status: AriCallLifecycleStatus;
  dialerOutcome: 'answered' | 'busy' | 'no_answer' | 'failed';
} {
  if (cause === 17) return { status: 'busy', dialerOutcome: 'busy' };
  if (cause === 18 || cause === 19) return { status: 'no_answer', dialerOutcome: 'no_answer' };
  if (cause === 21) return { status: 'rejected', dialerOutcome: 'no_answer' };
  if (cause === 16 || cause === undefined) {
    return { status: 'completed', dialerOutcome: 'answered' };
  }
  return { status: 'failed', dialerOutcome: 'failed' };
}

/**
 * Trusted Asterisk ARI Stasis event-loop.
 * - Deduplicates incoming ARI WebSocket events
 * - Correlates browser (agent) and PSTN (customer) channels
 * - Starts local MixMonitor/ARI bridge recording ONLY when recordingEnabled && consentVerified
 * - Advances call state & Power Dialer hangup transitions
 */
export class AriStasisEventLoop {
  private readonly tracks = new Map<string, StasisCallTrack>();
  private readonly channelToCall = new Map<string, string>();
  private readonly recordingToCall = new Map<string, string>();
  private readonly seenEvents = new Set<string>();
  private readonly seenQueue: string[] = [];
  private readonly maxDedupeKeys: number;

  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private reconnectAttempt = 0;

  constructor(private readonly options: StasisEventLoopOptions) {
    this.maxDedupeKeys = options.maxDedupeKeys ?? 2000;
  }

  public getTrack(callId: string): StasisCallTrack | undefined {
    return this.tracks.get(callId);
  }

  public connect(wsUrl: string): void {
    this.stopped = false;
    const WebSocketImpl = globalThis.WebSocket;
    if (!WebSocketImpl) return;

    const ws = new WebSocketImpl(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.reconnectAttempt = 0;
    });

    ws.addEventListener('message', (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as AriEvent;
        void this.handleEvent(parsed);
      } catch {
        // Ignore malformed non-JSON frames
      }
    });

    ws.addEventListener('close', () => {
      this.ws = null;
      if (!this.stopped) {
        const delayMs = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt);
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => this.connect(wsUrl), delayMs);
      }
    });

    ws.addEventListener('error', () => {
      // Close handler schedules backoff reconnect
    });
  }

  public stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }

  private rememberEvent(event: AriEvent): boolean {
    const key = [
      event.type,
      event.timestamp || '',
      event.channel?.id || '',
      event.bridge?.id || '',
      event.recording?.name || '',
      event.channel?.state || '',
    ].join('|');

    if (this.seenEvents.has(key)) {
      return false;
    }
    this.seenEvents.add(key);
    this.seenQueue.push(key);
    if (this.seenQueue.length > this.maxDedupeKeys) {
      const oldest = this.seenQueue.shift();
      if (oldest) this.seenEvents.delete(oldest);
    }
    return true;
  }

  public async handleEvent(event: AriEvent): Promise<void> {
    if (!event || typeof event.type !== 'string') return;
    if (!this.rememberEvent(event)) return;

    const channel = event.channel;
    const vars = channel?.channelvars || {};

    if (event.type === 'StasisStart' && channel?.id) {
      const callId = vars.CRMOS_CALL_ID || event.args?.[1];
      const orgId = vars.CRMOS_ORG_ID || event.args?.[2] || 'default_org';
      const agentId = vars.CRMOS_AGENT_ID || event.args?.[3] || 'unknown';
      if (!callId) return;

      this.channelToCall.set(channel.id, callId);
      const isAgentLeg = vars.CRMOS_LEG === 'agent' || event.args?.[0] === 'crmos_agent';

      let track = this.tracks.get(callId);
      if (!track) {
        track = {
          callId,
          organizationId: orgId,
          agentId,
          leadId: vars.CRMOS_LEAD_ID,
          recordingEnabled: vars.CRMOS_RECORDING_ENABLED === '1',
          consentVerified: vars.CRMOS_CONSENT_VERIFIED === '1',
          recordingStarted: false,
          status: 'dialing',
          startedAtMs: Date.now(),
        };
        this.tracks.set(callId, track);
      }

      if (isAgentLeg) {
        track.agentChannelId = channel.id;
      } else {
        track.customerChannelId = channel.id;
      }

      this.options.onCallStateChange?.(track);
      return;
    }

    if (event.type === 'ChannelStateChange' && channel?.id) {
      const callId = this.channelToCall.get(channel.id);
      if (!callId) return;
      const track = this.tracks.get(callId);
      if (!track || track.endedAtMs) return;

      if (channel.state === 'Ringing' || channel.state === 'Ring') {
        track.status = 'ringing';
        this.options.onCallStateChange?.(track);
      } else if (channel.state === 'Up') {
        track.status = 'answered';
        if (!track.answeredAtMs) track.answeredAtMs = Date.now();
        this.options.onCallStateChange?.(track);

        // Bridge & optionally start local Asterisk recording when both legs or bridge exist
        if (!track.bridgeId && track.customerChannelId && track.agentChannelId) {
          const bridgeId = `br_${track.callId}`;
          track.bridgeId = bridgeId;
          await this.options.ariClient.createMixingBridge(bridgeId);
          await this.options.ariClient.addChannelToBridge(bridgeId, track.agentChannelId);
          await this.options.ariClient.addChannelToBridge(bridgeId, track.customerChannelId);

          if (track.recordingEnabled && track.consentVerified && !track.recordingStarted) {
            const recName = `rec_${track.organizationId}_${track.callId}`;
            track.recordingStarted = true;
            this.recordingToCall.set(recName, track.callId);
            await this.options.ariClient.startBridgeRecording(bridgeId, recName);
          }
        }
      }
      return;
    }

    if (event.type === 'ChannelDestroyed' && channel?.id) {
      const callId = this.channelToCall.get(channel.id);
      if (!callId) return;
      const track = this.tracks.get(callId);
      if (!track || track.endedAtMs) return;

      const { status, dialerOutcome } = track.answeredAtMs
        ? { status: 'completed' as const, dialerOutcome: 'answered' as const }
        : mapCauseToOutcome(event.cause);

      track.status = status;
      track.endedAtMs = Date.now();
      this.options.onCallStateChange?.(track);

      // Hang up peer leg if still active
      const peerChannel =
        channel.id === track.customerChannelId ? track.agentChannelId : track.customerChannelId;
      if (peerChannel) {
        try {
          await this.options.ariClient.hangupChannel(peerChannel);
        } catch {
          // Peer may already be hung up
        }
      }

      if (track.leadId && this.options.powerDialer) {
        this.options.powerDialer.handleHangup(track.agentId, track.leadId, dialerOutcome, 0);
      }
      return;
    }

    if (event.type === 'RecordingFinished' && event.recording?.name) {
      const recName = event.recording.name;
      const callId = this.recordingToCall.get(recName);
      if (!callId) return;
      const track = this.tracks.get(callId);
      if (!track) return;

      this.options.onRecordingFinalized?.({
        callId: track.callId,
        organizationId: track.organizationId,
        agentId: track.agentId,
        recordingName: recName,
        format: event.recording.format || 'wav',
        durationSeconds: event.recording.duration,
      });
    }
  }
}
