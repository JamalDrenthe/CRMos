/**
 * CRMos Frontend Telephony API Client
 * Communicates strictly with telephony.crmos.one (Node.js Telephony Service) using
 * Firebase Auth ID tokens. NEVER contains Twilio secrets, SIP passwords, or ARI credentials.
 */

export interface TelephonyHealthResponse {
  status: string;
  draining: boolean;
  telephonyEnabled: boolean;
  livePstnEnabled: boolean;
  provider: string;
}

export interface TestCallCheckPayload {
  organizationId: string;
  agentId: string;
  contactRefId: string;
  resolvedDestinationE164: string;
  callerId: string;
  complianceApproved: boolean;
}

export interface TestCallCheckResult {
  allowed: boolean;
  reason: string;
  estimatedRateMicroUsdPerMinute?: number;
  pauseDialer?: boolean;
}

const DEFAULT_API_BASE = 'https://telephony.crmos.one';

export function getTelephonyApiBaseUrl(): string {
  const configured = import.meta.env.VITE_TELEPHONY_API_URL as string | undefined;
  return (configured && configured.trim()) || DEFAULT_API_BASE;
}

export function getSipWebSocketUrl(): string {
  const configured = import.meta.env.VITE_SIP_WSS_URL as string | undefined;
  return (configured && configured.trim()) || 'wss://sip.crmos.one/ws';
}

export async function fetchTelephonyHealth(): Promise<TelephonyHealthResponse | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${getTelephonyApiBaseUrl()}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as TelephonyHealthResponse;
  } catch {
    return null;
  }
}

export async function runControlledTestCallCheck(
  payload: TestCallCheckPayload,
  idToken?: string
): Promise<TestCallCheckResult> {
  try {
    const res = await fetch(`${getTelephonyApiBaseUrl()}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as TestCallCheckResult;
    return data;
  } catch {
    return {
      allowed: false,
      reason:
        'Telefoniebackend (telephony.crmos.one) is nog niet gedeployed op Google Compute Engine. Voer eerst Terraform + Docker deployment uit.',
    };
  }
}

export interface OriginateCallPayload {
  organizationId?: string;
  contactRefId: string;
  dialerMode?: 'manual_call' | 'preview_dialer' | 'power_dialer' | 'auto_call';
  callerId?: string;
  campaignId?: string;
  recordingEnabled?: boolean;
  idempotencyKey?: string;
}

export interface OriginateCallResult {
  ok: boolean;
  callId?: string;
  channelId?: string;
  status?: 'dialing' | 'ringing' | 'answered' | 'completed' | 'failed';
  destinationMasked?: string;
  reservationId?: string;
  recordingEnabled?: boolean;
  reason?: string;
}

async function postTelephonyJson<T>(
  path: string,
  body: Record<string, unknown>,
  idToken: string
): Promise<T> {
  const res = await fetch(`${getTelephonyApiBaseUrl()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

export async function originateCall(
  payload: OriginateCallPayload,
  idToken: string
): Promise<OriginateCallResult> {
  try {
    return await postTelephonyJson<OriginateCallResult>(
      '/api/v1/telephony/calls/originate',
      payload as unknown as Record<string, unknown>,
      idToken
    );
  } catch {
    return {
      ok: false,
      reason: 'Telefonieservice is momenteel niet bereikbaar.',
    };
  }
}

export async function hangupCall(
  callId: string,
  idToken: string,
  settledCostMicroUsd = 0
): Promise<{ ok: boolean; callId?: string; status?: string; reason?: string }> {
  try {
    return await postTelephonyJson(
      '/api/v1/telephony/calls/hangup',
      { callId, settledCostMicroUsd },
      idToken
    );
  } catch {
    return { ok: false, reason: 'Kon gesprek niet beëindigen via telefonieservice.' };
  }
}

export async function startPowerDialerSession(
  campaignId: string,
  idToken: string,
  acwDurationSeconds = 15
): Promise<{ ok: boolean; reason?: string }> {
  return postTelephonyJson(
    '/api/v1/telephony/dialer/session/start',
    { campaignId, acwDurationSeconds },
    idToken
  );
}

export async function registerPowerDialerLeads(
  campaignId: string,
  contactRefIds: string[],
  idToken: string,
  maxAttempts = 3
): Promise<{ ok: boolean; registered?: number; reason?: string }> {
  return postTelephonyJson(
    '/api/v1/telephony/dialer/leads/register',
    { campaignId, contactRefIds, maxAttempts },
    idToken
  );
}

export async function dialNextPowerDialerLead(
  idToken: string,
  options: { callerId?: string; recordingEnabled?: boolean } = {}
): Promise<{
  ok: boolean;
  callId?: string;
  leadId?: string;
  contactRefId?: string;
  destinationMasked?: string;
  reason?: string;
  paused?: boolean;
}> {
  return postTelephonyJson('/api/v1/telephony/dialer/next', options, idToken);
}

export async function submitPowerDialerDisposition(
  callId: string,
  outcome: 'answered' | 'busy' | 'no_answer' | 'failed',
  idToken: string,
  options: { settledCostMicroUsd?: number; callbackDelayMinutes?: number; completeAcw?: boolean } = {}
): Promise<{ ok: boolean; reason?: string }> {
  return postTelephonyJson(
    '/api/v1/telephony/dialer/disposition',
    { callId, outcome, ...options },
    idToken
  );
}

