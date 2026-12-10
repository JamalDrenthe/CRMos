import {
  type BillingStatus,
  type CallReconciliationRecord,
  usdToMicroUsd,
} from '../types.js';

export interface TwilioTrunkCallLogEntry {
  twilioCallSid: string;
  twilioTrunkSid: string;
  sipCallId?: string;
  durationSeconds: number;
  priceUsd: number;
  currency: 'USD' | 'EUR';
}

export interface ReconciliationSummary {
  totalCalls: number;
  reconciledCount: number;
  disputedCount: number;
  unavailableCount: number;
  totalEstimatedMicroUsd: number;
  totalActualMicroUsd: number;
  varianceMicroUsd: number;
}

/**
 * Reconciles internal Asterisk CDR/ARI records against Twilio Elastic SIP Trunking
 * usage/call logs. Never fabricates correlations: matches strictly on verified
 * sip_call_id or twilio_call_sid.
 */
export function reconcileCallRecords(
  internalRecords: CallReconciliationRecord[],
  twilioLogs: TwilioTrunkCallLogEntry[],
  disputeToleranceMicroUsd = 5_000 // $0.005 tolerance for rounding increments
): { updated: CallReconciliationRecord[]; summary: ReconciliationSummary } {
  const bySipCallId = new Map<string, TwilioTrunkCallLogEntry>();
  const byCallSid = new Map<string, TwilioTrunkCallLogEntry>();

  for (const log of twilioLogs) {
    if (log.sipCallId) bySipCallId.set(log.sipCallId, log);
    if (log.twilioCallSid) byCallSid.set(log.twilioCallSid, log);
  }

  const now = new Date().toISOString();
  let reconciledCount = 0;
  let disputedCount = 0;
  let unavailableCount = 0;
  let totalEstimatedMicroUsd = 0;
  let totalActualMicroUsd = 0;

  const updated = internalRecords.map((rec): CallReconciliationRecord => {
    totalEstimatedMicroUsd += rec.estimated_cost_micro_usd;

    const match =
      (rec.twilio_call_sid ? byCallSid.get(rec.twilio_call_sid) : undefined) ||
      (rec.sip_call_id ? bySipCallId.get(rec.sip_call_id) : undefined);

    if (!match) {
      unavailableCount += 1;
      const nextStatus: BillingStatus =
        rec.billing_status === 'estimated' ? 'pending' : 'unavailable';
      return {
        ...rec,
        billing_status: nextStatus,
      };
    }

    const actualMicroUsd = usdToMicroUsd(Math.abs(match.priceUsd));
    totalActualMicroUsd += actualMicroUsd;
    const diff = Math.abs(actualMicroUsd - rec.estimated_cost_micro_usd);
    const isDisputed = diff > disputeToleranceMicroUsd;

    if (isDisputed) {
      disputedCount += 1;
    } else {
      reconciledCount += 1;
    }

    return {
      ...rec,
      twilio_call_sid: match.twilioCallSid,
      twilio_trunk_sid: match.twilioTrunkSid,
      actual_cost_micro_usd: actualMicroUsd,
      currency: match.currency,
      billing_status: isDisputed ? 'disputed' : 'reconciled',
      reconciled_at: now,
    };
  });

  return {
    updated,
    summary: {
      totalCalls: internalRecords.length,
      reconciledCount,
      disputedCount,
      unavailableCount,
      totalEstimatedMicroUsd,
      totalActualMicroUsd,
      varianceMicroUsd: totalActualMicroUsd - totalEstimatedMicroUsd,
    },
  };
}
