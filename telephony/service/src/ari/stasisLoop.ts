import type { AsteriskAriClient } from './ariClient.js';
import type { PowerDialerEngine } from '../dialer/powerDialer.js';
import type { createRecordingIntake } from '../recordings/recordingIntake.js';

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
  approvalId?: string;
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

export type RecordingIntakeCoordinator = ReturnType<typeof createRecordingIntake>;

export interface StasisEventLoopOptions {
  ariClient: AsteriskAriClient;
  powerDialer?: PowerDialerEngine;
  recordingIntake?: RecordingIntakeCoordinator;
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
 * - Tracks persistent WebRTC agent sessions (`agent-session`) & automatically pauses Power Dialer on disconnect
 * - Correlates browser (agent) and PSTN (customer) channels into a server-side mixing bridge
 * - Integrates with durable `RecordingIntake` (PR #36) so recordings start ONLY after saved intent + verified consent
 */
export class AriStasisEventLoop {
  private readonly tracks = new Map<string, StasisCallTrack>();
  private readonly channelToCall = new Map<string, string>();
  private readonly recordingToCall = new Map<string, string>();
  private readonly endpointToAgent = new Map<string, { organizationId: string; agentId: string }>();
  private readonly activeAgentChannels = new Map<string, string>();
  private readonly channelToPersistentAgent = new Map<string, string>();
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

  public registerAgentEndpoint(endpointId: string, organizationId: string, agentId: string): void {
    this.endpointToAgent.set(endpointId, { organizationId, agentId });
  }

  public getActiveAgentChannel(agentId: string): string | undefined {
    return this.activeAgentChannels.get(agentId);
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
      // 1. Persistent WebRTC agent session entering Stasis(crmos-contact-center, agent-session, <endpointId>)
      if (event.args?.[0] === 'agent-session') {
        const endpointId = event.args?.[1] || channel.caller?.number || '';
        const mapped = this.endpointToAgent.get(endpointId);
        const agentId = mapped?.agentId || vars.CRMOS_AGENT_ID || endpointId;
        if (agentId) {
          this.activeAgentChannels.set(agentId, channel.id);
          this.channelToPersistentAgent.set(channel.id, agentId);
          this.options.powerDialer?.setAudioReadiness(agentId, true);
        }
        return;
      }

      // 2. Per-call Stasis leg (customer PSTN leg or dedicated agent leg)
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
          approvalId: vars.CRMOS_APPROVAL_ID || callId,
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
        // Attach persistent WebRTC agent channel if already active
        if (!track.agentChannelId) {
          const persistentCh = this.activeAgentChannels.get(agentId);
          if (persistentCh) track.agentChannelId = persistentCh;
        }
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
        if (!track.agentChannelId) {
          const persistentCh = this.activeAgentChannels.get(track.agentId);
          if (persistentCh) track.agentChannelId = persistentCh;
        }
        this.options.onCallStateChange?.(track);

        // Bridge & optionally start local Asterisk recording when both legs exist
        if (!track.bridgeId && track.customerChannelId && track.agentChannelId) {
          const bridgeId = `br_${track.callId}`;
          track.bridgeId = bridgeId;
          await this.options.ariClient.createMixingBridge(bridgeId);
          await this.options.ariClient.addChannelToBridge(bridgeId, track.agentChannelId);
          await this.options.ariClient.addChannelToBridge(bridgeId, track.customerChannelId);

          if (track.recordingEnabled && track.consentVerified && !track.recordingStarted) {
            track.recordingStarted = true;
            if (this.options.recordingIntake) {
              const recId = await this.options.recordingIntake.startAfterApproval({
                organizationId: track.organizationId,
                callId: track.callId,
                agentUid: track.agentId,
                approvalId: track.approvalId || track.callId,
                bridgeId,
                direction: 'outbound',
                policyDecision: 'approved',
              });
              this.recordingToCall.set(recId, track.callId);
            } else {
              const recName = `rec_${track.organizationId}_${track.callId}`;
              this.recordingToCall.set(recName, track.callId);
              await this.options.ariClient.startBridgeRecording(bridgeId, recName);
            }
          }
        }
      }
      return;
    }

    if (event.type === 'ChannelDestroyed' && channel?.id) {
      // Check if persistent agent WebRTC session disconnected
      const persistentAgentId = this.channelToPersistentAgent.get(channel.id);
      if (persistentAgentId) {
        this.channelToPersistentAgent.delete(channel.id);
        if (this.activeAgentChannels.get(persistentAgentId) === channel.id) {
          this.activeAgentChannels.delete(persistentAgentId);
          this.options.powerDialer?.setAudioReadiness(persistentAgentId, false);
        }
      }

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

      // Hang up peer leg only if it is NOT a persistent WebRTC agent session
      const peerChannel =
        channel.id === track.customerChannelId ? track.agentChannelId : track.customerChannelId;
      if (peerChannel && !this.channelToPersistentAgent.has(peerChannel)) {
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
      if (this.options.recordingIntake) {
        await this.options.recordingIntake.onAriEvent(event);
      }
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
