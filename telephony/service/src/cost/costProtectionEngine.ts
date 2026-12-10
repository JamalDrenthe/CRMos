import crypto from 'node:crypto';
import {
  type BudgetReservation,
  type CostProtectionPolicy,
  type OutboundCallRequest,
  type RateEntry,
  microUsdToUsd,
} from '../types.js';
import {
  DEFAULT_BLOCKED_PREFIXES,
  DEFAULT_TWILIO_NL_RATE_TABLE,
  classifyDestination,
  isValidE164,
  lookupEstimatedRate,
  validateCallerIdForEeaProtection,
} from './eeaRateProtection.js';

export interface SpendSnapshot {
  dailySpendMicroUsd: number;
  monthlySpendMicroUsd: number;
  campaignSpendMicroUsd: number;
  activeConcurrentCalls: number;
  reservedMicroUsd: number;
}

export interface CostAuditEvent {
  eventId: string;
  timestamp: string;
  organizationId: string;
  campaignId?: string;
  agentId: string;
  eventType:
    | 'call_authorized'
    | 'call_blocked_compliance'
    | 'call_blocked_destination'
    | 'call_blocked_caller_id'
    | 'call_blocked_rate'
    | 'call_blocked_concurrency'
    | 'call_blocked_budget'
    | 'budget_exhausted';
  reason: string;
  estimatedRateUsd?: number;
}

export interface AuthorizationDecision {
  allowed: boolean;
  reason: string;
  reservation?: BudgetReservation;
  estimatedRateMicroUsdPerMinute?: number;
  pauseDialer?: boolean;
  auditEvent: CostAuditEvent;
}

/**
 * Central Telephony Cost Protection Engine.
 * Enforces server-side destination restrictions, EEA Caller ID classification,
 * concurrent call limits, and atomic pre-call budget reservations using integer micro-USD.
 */
export class TelephonyCostProtectionEngine {
  private readonly reservations = new Map<string, BudgetReservation>();
  private readonly settledSpendDaily = new Map<string, number>();
  private readonly settledSpendMonthly = new Map<string, number>();
  private readonly settledSpendCampaign = new Map<string, number>();
  private readonly activeCallsByOrg = new Map<string, Set<string>>();
  private readonly auditLog: CostAuditEvent[] = [];

  constructor(private readonly rateTable: RateEntry[] = DEFAULT_TWILIO_NL_RATE_TABLE) {}

  public getAuditEvents(organizationId?: string): CostAuditEvent[] {
    if (!organizationId) return [...this.auditLog];
    return this.auditLog.filter((e) => e.organizationId === organizationId);
  }

  public getSpendSnapshot(organizationId: string, campaignId?: string): SpendSnapshot {
    let reservedMicroUsd = 0;
    for (const res of this.reservations.values()) {
      if (!res.released && res.organizationId === organizationId) {
        reservedMicroUsd += res.reservedMicroUsd;
      }
    }
    return {
      dailySpendMicroUsd: this.settledSpendDaily.get(organizationId) || 0,
      monthlySpendMicroUsd: this.settledSpendMonthly.get(organizationId) || 0,
      campaignSpendMicroUsd: campaignId ? this.settledSpendCampaign.get(campaignId) || 0 : 0,
      activeConcurrentCalls: this.activeCallsByOrg.get(organizationId)?.size || 0,
      reservedMicroUsd,
    };
  }

  private recordAudit(event: Omit<CostAuditEvent, 'eventId' | 'timestamp'>): CostAuditEvent {
    const full: CostAuditEvent = {
      ...event,
      eventId: `aud_${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
    };
    this.auditLog.push(full);
    return full;
  }

  /**
   * Atomically validates and reserves budget before Asterisk originates an external call.
   */
  public authorizeAndReserve(
    req: OutboundCallRequest,
    policy: CostProtectionPolicy
  ): AuthorizationDecision {
    // 1. Compliance check (beltoestemming / recht van verzet)
    if (!req.complianceApproved) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_compliance',
        reason: 'Contact is not approved for outbound calling under compliance policy.',
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    // 2. Destination E.164 & Country / Prefix restrictions
    const dest = req.resolvedDestinationE164.trim();
    if (!isValidE164(dest)) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_destination',
        reason: 'Destination number is not valid E.164 format.',
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    const allBlockedPrefixes = Array.from(
      new Set([...DEFAULT_BLOCKED_PREFIXES, ...policy.blockedDestinationPrefixes])
    );
    if (allBlockedPrefixes.some((prefix) => dest.startsWith(prefix))) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_destination',
        reason: 'Destination prefix is blocked (premium or restricted number).',
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    const { countryIso, destinationType } = classifyDestination(dest);
    if (!countryIso || !policy.allowedDestinationCountries.includes(countryIso)) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_destination',
        reason: `Destination country "${countryIso || 'UNKNOWN'}" is not allowed by policy.`,
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    if (destinationType === 'premium' || destinationType === 'unknown') {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_destination',
        reason: `Destination type "${destinationType}" is blocked.`,
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    // 3. Crucial EEA Caller ID validation
    const callerCheck = validateCallerIdForEeaProtection(
      req.callerId,
      policy.allowedCallerIds,
      Boolean(req.allowNonEeaOverride)
    );
    if (!callerCheck.valid) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_caller_id',
        reason: callerCheck.reason || 'Caller ID rejected.',
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    // 4. Rate lookup & max_cost_per_minute check
    const rate = lookupEstimatedRate(dest, callerCheck.originClassification, this.rateTable);
    if (!rate) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_rate',
        reason: 'No verified rate entry available for destination and origin classification.',
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    if (rate.rateMicroUsdPerMinute > policy.maxCostPerMinuteMicroUsd) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_rate',
        reason: `Estimated rate ($${microUsdToUsd(rate.rateMicroUsdPerMinute)}/min) exceeds max_cost_per_minute ($${microUsdToUsd(policy.maxCostPerMinuteMicroUsd)}/min).`,
        estimatedRateUsd: microUsdToUsd(rate.rateMicroUsdPerMinute),
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    // 5. Concurrency check
    const snapshot = this.getSpendSnapshot(req.organizationId, req.campaignId);
    if (snapshot.activeConcurrentCalls >= policy.maxConcurrentCalls) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'call_blocked_concurrency',
        reason: `Max concurrent calls (${policy.maxConcurrentCalls}) reached for organization.`,
      });
      return { allowed: false, reason: auditEvent.reason, auditEvent };
    }

    // 6. Pre-call budget reservation (reserve worst-case max_call_duration cost)
    const maxMinutes = Math.max(1, Math.ceil(policy.maxCallDurationSeconds / 60));
    const reserveMicroUsd = rate.rateMicroUsdPerMinute * maxMinutes;

    const projectedDaily = snapshot.dailySpendMicroUsd + snapshot.reservedMicroUsd + reserveMicroUsd;
    const projectedMonthly = snapshot.monthlySpendMicroUsd + snapshot.reservedMicroUsd + reserveMicroUsd;
    const projectedCampaign = req.campaignId
      ? snapshot.campaignSpendMicroUsd + snapshot.reservedMicroUsd + reserveMicroUsd
      : 0;

    if (
      projectedDaily > policy.maxDailySpendMicroUsd ||
      projectedMonthly > policy.maxMonthlySpendMicroUsd ||
      (policy.maxCampaignSpendMicroUsd !== undefined &&
        projectedCampaign > policy.maxCampaignSpendMicroUsd)
    ) {
      const auditEvent = this.recordAudit({
        organizationId: req.organizationId,
        campaignId: req.campaignId,
        agentId: req.agentId,
        eventType: 'budget_exhausted',
        reason: 'Insufficient telephony budget to reserve call. Pausing active Power Dialer sessions.',
        estimatedRateUsd: microUsdToUsd(rate.rateMicroUsdPerMinute),
      });
      return {
        allowed: false,
        reason: auditEvent.reason,
        pauseDialer: true,
        auditEvent,
      };
    }

    const reservation: BudgetReservation = {
      reservationId: `res_${crypto.randomUUID()}`,
      organizationId: req.organizationId,
      campaignId: req.campaignId,
      agentId: req.agentId,
      reservedMicroUsd: reserveMicroUsd,
      estimatedRateMicroUsdPerMinute: rate.rateMicroUsdPerMinute,
      createdAt: new Date().toISOString(),
      released: false,
    };

    this.reservations.set(reservation.reservationId, reservation);
    const orgActive = this.activeCallsByOrg.get(req.organizationId) || new Set<string>();
    orgActive.add(reservation.reservationId);
    this.activeCallsByOrg.set(req.organizationId, orgActive);

    const auditEvent = this.recordAudit({
      organizationId: req.organizationId,
      campaignId: req.campaignId,
      agentId: req.agentId,
      eventType: 'call_authorized',
      reason: 'Call authorized and budget reserved.',
      estimatedRateUsd: microUsdToUsd(rate.rateMicroUsdPerMinute),
    });

    return {
      allowed: true,
      reason: 'Authorized',
      reservation,
      estimatedRateMicroUsdPerMinute: rate.rateMicroUsdPerMinute,
      auditEvent,
    };
  }

  /**
   * Releases reservation and settles actual/estimated call cost upon hangup.
   */
  public settleCall(reservationId: string, actualOrEstimatedCostMicroUsd: number): void {
    const res = this.reservations.get(reservationId);
    if (!res || res.released) return;

    res.released = true;
    this.activeCallsByOrg.get(res.organizationId)?.delete(reservationId);

    const safeCost = Math.max(0, Math.round(actualOrEstimatedCostMicroUsd));
    this.settledSpendDaily.set(
      res.organizationId,
      (this.settledSpendDaily.get(res.organizationId) || 0) + safeCost
    );
    this.settledSpendMonthly.set(
      res.organizationId,
      (this.settledSpendMonthly.get(res.organizationId) || 0) + safeCost
    );
    if (res.campaignId) {
      this.settledSpendCampaign.set(
        res.campaignId,
        (this.settledSpendCampaign.get(res.campaignId) || 0) + safeCost
      );
    }
  }
}
