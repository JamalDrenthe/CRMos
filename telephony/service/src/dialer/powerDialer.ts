import crypto from 'node:crypto';
import type { CostProtectionPolicy, OutboundCallRequest } from '../types.js';
import type { TelephonyCostProtectionEngine } from '../cost/costProtectionEngine.js';

export type AgentDialerState = 'offline' | 'available' | 'dialing' | 'in_call' | 'acw' | 'paused';

export interface DialerLead {
  leadId: string;
  contactId: string;
  organizationId: string;
  campaignId: string;
  phoneE164: string;
  complianceApproved: boolean;
  attempts: number;
  maxAttempts: number;
  nextCallbackAt?: string;
  reservedByAgentId?: string;
  status: 'eligible' | 'reserved' | 'completed' | 'exhausted';
}

export interface AgentSession {
  agentId: string;
  organizationId: string;
  campaignId: string;
  state: AgentDialerState;
  audioReady: boolean;
  persistentChannelId?: string;
  activeCallId?: string;
  activeReservationId?: string;
  acwDurationSeconds: number;
  pauseReason?: string;
}

/**
 * Power Dialer orchestration engine.
 * Guarantees:
 * - No lead is double-reserved across concurrent agents
 * - No next lead is dialed until agent is explicitly available and audio-ready
 * - Automatic pause on connection loss or budget exhaustion
 */
export class PowerDialerEngine {
  private readonly sessions = new Map<string, AgentSession>();
  private readonly leads = new Map<string, DialerLead>();

  constructor(private readonly costEngine: TelephonyCostProtectionEngine) {}

  public registerLead(lead: DialerLead): void {
    this.leads.set(lead.leadId, { ...lead });
  }

  public startSession(
    agentId: string,
    organizationId: string,
    campaignId: string,
    acwDurationSeconds = 15
  ): AgentSession {
    const session: AgentSession = {
      agentId,
      organizationId,
      campaignId,
      state: 'available',
      audioReady: true,
      acwDurationSeconds,
    };
    this.sessions.set(agentId, session);
    return session;
  }

  public setAudioReadiness(agentId: string, ready: boolean): void {
    const s = this.sessions.get(agentId);
    if (!s) return;
    s.audioReady = ready;
    if (!ready && (s.state === 'available' || s.state === 'dialing')) {
      s.state = 'paused';
      s.pauseReason = 'Agent WebRTC audio connection lost';
    }
  }

  public pauseSession(agentId: string, reason = 'Manual pause'): void {
    const s = this.sessions.get(agentId);
    if (!s) return;
    s.state = 'paused';
    s.pauseReason = reason;
  }

  public resumeSession(agentId: string): boolean {
    const s = this.sessions.get(agentId);
    if (!s || !s.audioReady) return false;
    s.state = 'available';
    s.pauseReason = undefined;
    return true;
  }

  public getSession(agentId: string): AgentSession | undefined {
    return this.sessions.get(agentId);
  }

  /**
   * Atomically reserves the next eligible lead for an available agent and runs
   * compliance + Cost Protection Engine checks before dialing.
   */
  public reserveAndPrepareNextCall(
    agentId: string,
    callerId: string,
    policy: CostProtectionPolicy,
    recordingEnabled: boolean
  ):
    | { ok: true; lead: DialerLead; reservationId: string; callId: string }
    | { ok: false; reason: string; paused?: boolean } {
    const session = this.sessions.get(agentId);
    if (!session) return { ok: false, reason: 'Agent session not found.' };
    if (session.state !== 'available') {
      return { ok: false, reason: `Agent is not available (current state: ${session.state}).` };
    }
    if (!session.audioReady) {
      this.pauseSession(agentId, 'Agent WebRTC audio not ready');
      return { ok: false, reason: 'Agent audio is not ready.', paused: true };
    }
    if (session.activeCallId) {
      return { ok: false, reason: 'Agent already has an active call.' };
    }

    const nowMs = Date.now();
    const nextLead = Array.from(this.leads.values()).find(
      (l) =>
        l.organizationId === session.organizationId &&
        l.campaignId === session.campaignId &&
        l.status === 'eligible' &&
        !l.reservedByAgentId &&
        l.attempts < l.maxAttempts &&
        (!l.nextCallbackAt || Date.parse(l.nextCallbackAt) <= nowMs)
    );

    if (!nextLead) {
      return { ok: false, reason: 'No eligible leads remaining in campaign.' };
    }

    // Reserve lead atomically before running cost engine
    nextLead.status = 'reserved';
    nextLead.reservedByAgentId = agentId;

    const callId = `call_${crypto.randomUUID()}`;
    const req: OutboundCallRequest = {
      idempotencyKey: callId,
      organizationId: session.organizationId,
      campaignId: session.campaignId,
      agentId,
      contactRefId: nextLead.contactId,
      resolvedDestinationE164: nextLead.phoneE164,
      callerId,
      complianceApproved: nextLead.complianceApproved,
      recordingEnabled,
    };

    const decision = this.costEngine.authorizeAndReserve(req, policy);
    if (!decision.allowed || !decision.reservation) {
      // Release lead back to eligible if blocked
      nextLead.status = 'eligible';
      nextLead.reservedByAgentId = undefined;
      if (decision.pauseDialer) {
        this.pauseSession(agentId, decision.reason);
      }
      return {
        ok: false,
        reason: decision.reason,
        paused: Boolean(decision.pauseDialer),
      };
    }

    nextLead.attempts += 1;
    session.state = 'dialing';
    session.activeCallId = callId;
    session.activeReservationId = decision.reservation.reservationId;

    return {
      ok: true,
      lead: nextLead,
      reservationId: decision.reservation.reservationId,
      callId,
    };
  }

  /**
   * Handles Asterisk hangup event (answered, busy, no_answer) and transitions agent to ACW.
   */
  public handleHangup(
    agentId: string,
    leadId: string,
    outcome: 'answered' | 'busy' | 'no_answer' | 'failed',
    settledCostMicroUsd: number,
    callbackDelayMinutes?: number
  ): void {
    const session = this.sessions.get(agentId);
    const lead = this.leads.get(leadId);

    if (session?.activeReservationId) {
      this.costEngine.settleCall(session.activeReservationId, settledCostMicroUsd);
    }

    if (lead) {
      lead.reservedByAgentId = undefined;
      if (outcome === 'answered') {
        lead.status = 'completed';
      } else if (lead.attempts >= lead.maxAttempts) {
        lead.status = 'exhausted';
      } else {
        lead.status = 'eligible';
        if (callbackDelayMinutes && callbackDelayMinutes > 0) {
          lead.nextCallbackAt = new Date(Date.now() + callbackDelayMinutes * 60_000).toISOString();
        }
      }
    }

    if (session) {
      session.activeCallId = undefined;
      session.activeReservationId = undefined;
      session.state = session.state === 'paused' ? 'paused' : 'acw';
    }
  }

  public finishAfterCallWork(agentId: string): void {
    const s = this.sessions.get(agentId);
    if (!s) return;
    if (s.state === 'acw' && s.audioReady) {
      s.state = 'available';
    }
  }
}
