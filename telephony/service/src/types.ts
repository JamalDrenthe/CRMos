/**
 * CRMos Enterprise Telephony — Shared Domain Types
 * All monetary amounts use integer micro-USD (1 USD = 1_000_000 microUSD)
 * to guarantee exact decimal arithmetic without floating-point drift.
 */

export const MICRO_USD_PER_USD = 1_000_000;

export function usdToMicroUsd(usd: number): number {
  return Math.round(usd * MICRO_USD_PER_USD);
}

export function microUsdToUsd(microUsd: number): number {
  return Number((microUsd / MICRO_USD_PER_USD).toFixed(6));
}

export type TelephonyProviderType =
  | 'twilio_elastic_sip'
  | 'generic_sip'
  | 'telnyx_sip'
  | 'redworks_sip'
  | 'cmcom_sip'
  | 'didww_sip';

export type TenantTelephonyModel = 'crmos_managed' | 'byo_sip_trunk';

export type DestinationType = 'mobile' | 'landline' | 'premium' | 'unknown';

export type OriginClassification = 'eea' | 'non_eea' | 'unknown';

export type BillingStatus =
  | 'estimated'
  | 'pending'
  | 'confirmed'
  | 'reconciled'
  | 'disputed'
  | 'unavailable';

export interface RateEntry {
  countryIso: string;
  destinationType: DestinationType;
  originClassification: OriginClassification;
  rateMicroUsdPerMinute: number;
  billingIncrementSeconds: number;
  minimumBillableSeconds: number;
  rateVersion: string;
}

export interface SipTrunkConfig {
  providerId: string;
  providerType: TelephonyProviderType;
  tenantModel: TenantTelephonyModel;
  organizationId: string;
  displayName: string;
  enabled: boolean;
  terminationUri: string;
  originationUri?: string;
  authMode: 'ip_acl' | 'credentials' | 'ip_acl_and_credentials';
  sipUsername?: string;
  /** Reference to Google Secret Manager secret name, never raw password */
  sipPasswordSecretRef?: string;
  tlsEnabled: boolean;
  srtpEnabled: boolean;
  edgeLocation: 'frankfurt' | 'dublin' | 'amsterdam' | 'default';
  allowedCallerIds: string[];
  defaultCallerId: string;
  allowedCountries: string[];
  blockedPrefixes: string[];
  maxConcurrentCalls: number;
  rateVersion: string;
  healthCheckIntervalSeconds: number;
  sipTimeoutMs: number;
  priority: number;
}

export interface ProviderHealthStatus {
  providerId: string;
  providerType: TelephonyProviderType;
  healthy: boolean;
  latencyMs: number | null;
  lastCheckedAt: string;
  sipOptionsStatusCode?: number;
  message: string;
}

export interface CallerIdValidationResult {
  valid: boolean;
  normalizedCallerId?: string;
  originClassification: OriginClassification;
  reason?: string;
}

export interface OutboundCallRequest {
  idempotencyKey: string;
  organizationId: string;
  campaignId?: string;
  callListId?: string;
  agentId: string;
  contactRefId: string;
  /** Resolved server-side from Firestore contact; never trusted from browser when masking is active */
  resolvedDestinationE164: string;
  callerId: string;
  complianceApproved: boolean;
  allowNonEeaOverride?: boolean;
  recordingEnabled: boolean;
}

export interface CostProtectionPolicy {
  organizationId: string;
  campaignId?: string;
  maxCostPerMinuteMicroUsd: number;
  maxCallDurationSeconds: number;
  maxDailySpendMicroUsd: number;
  maxMonthlySpendMicroUsd: number;
  maxCampaignSpendMicroUsd?: number;
  maxConcurrentCalls: number;
  allowedDestinationCountries: string[];
  blockedDestinationPrefixes: string[];
  allowedCallerIds: string[];
  providerRateVersion: string;
  activeCallLimitAction: 'allow_finish' | 'warn_and_terminate';
}

export interface BudgetReservation {
  reservationId: string;
  organizationId: string;
  campaignId?: string;
  agentId: string;
  reservedMicroUsd: number;
  estimatedRateMicroUsdPerMinute: number;
  createdAt: string;
  released: boolean;
}

export interface CallReconciliationRecord {
  crm_call_id: string;
  asterisk_channel_id: string;
  asterisk_linked_id: string;
  sip_call_id?: string;
  twilio_call_sid?: string;
  twilio_trunk_sid?: string;
  provider_id: string;
  organization_id: string;
  campaign_id?: string;
  agent_id: string;
  destination_masked: string;
  duration_seconds: number;
  estimated_cost_micro_usd: number;
  actual_cost_micro_usd?: number;
  currency: 'USD' | 'EUR';
  billing_increment: number;
  billing_status: BillingStatus;
  reconciled_at?: string;
}
