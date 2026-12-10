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
