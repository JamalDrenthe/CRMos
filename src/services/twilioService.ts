// ============================================
// CRMos - Twilio Telephony & AI MCP Service
// ============================================
import { auth } from '@/lib/firebase';
import { apiOrigin } from '@/lib/apiOrigin';
import type { Call } from '@/types';

export interface TwilioConfig {
  accountSid: string;
  hasToken?: boolean;
  authToken: string;
  apiKey?: string;
  apiSecret?: string;
  phoneNumber: string; // e.g. +3185... or +1555...
  twimlAppSid?: string;
  mcpServerUrl: string; // https://mcp.twilio.com/docs
  enabled: boolean;
  recordingEnabled: boolean;
  aiVoiceAgentEnabled: boolean;
  webhookUrl?: string;
}

const STORAGE_KEY = 'crmos_twilio_config';

export const DEFAULT_TWILIO_CONFIG: TwilioConfig = {
  accountSid: '',
  authToken: '',
  apiKey: '',
  apiSecret: '',
  phoneNumber: '',
  twimlAppSid: '',
  mcpServerUrl: 'https://mcp.twilio.com/docs',
  enabled: false,
  recordingEnabled: true,
  aiVoiceAgentEnabled: false,
  webhookUrl: 'https://demo.twilio.com/welcome/voice/',
};

if (typeof window !== 'undefined') {
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* storage is optional */ }
}

async function twilioRequest(action: string, payload: object) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Log in om telefonie te gebruiken.');
  const result = await fetch(`${apiOrigin}/api/twilio/${action}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message || 'Telefonie is tijdelijk niet beschikbaar.');
  return data;
}

export async function loadTwilioConfigFromFirestore(orgId: string): Promise<TwilioConfig> {
  const data = await twilioRequest('settings', { orgId });
  return { ...DEFAULT_TWILIO_CONFIG, ...data };
}

export async function saveTwilioConfigToFirestore(config: TwilioConfig, orgId: string) {
  await twilioRequest('save', { orgId, config });
}

export function cleanPhoneNumber(phone?: string): string {
  if (!phone) return '';
  // Remove spaces, dashes, parentheses
  let cleaned = phone.replace(/[\s\-()]/g, '');
  // Convert Dutch national 06 to +316
  if (cleaned.startsWith('06') && cleaned.length === 10) {
    cleaned = '+31' + cleaned.substring(1);
  } else if (cleaned.startsWith('0') && cleaned.length >= 9 && !cleaned.startsWith('00')) {
    cleaned = '+31' + cleaned.substring(1);
  }
  cleaned = cleaned.replace(/^00/, '+');
  return /^\+[1-9]\d{6,14}$/.test(cleaned) ? cleaned : '';
}

export interface TwilioCallOptions {
  to: string;
  from?: string;
  contactId?: string;
  contactName?: string;
  agentId?: string;
  agentName?: string;
  orgId?: string;
  companyName?: string;
  notes?: string;
}

export interface TwilioCallResult {
  success: boolean;
  callSid?: string;
  mode: 'twilio_rest' | 'native_tel' | 'web_dialer';
  message: string;
  callRecord: Omit<Call, 'id'>;
}

export async function verifyTwilioAccount(credentials: {
  orgId: string;
  accountSid: string;
  authToken: string;
}): Promise<{
  valid: boolean;
  friendlyName?: string;
  status?: string;
  type?: string;
  phoneNumbers?: Array<{ phoneNumber: string; friendlyName: string }>;
  message: string;
}> {
  try {
    return await twilioRequest('verify', credentials);
  } catch (err: unknown) {
    return {
      valid: false,
      message: (err as Error)?.message || 'Kon Twilio service niet bereiken.',
    };
  }
}

/**
 * Initiates a phone call via Twilio Voice API or prepares Web Dialer / Native tel
 */
export async function makeCall(options: TwilioCallOptions, config?: TwilioConfig): Promise<TwilioCallResult> {
  const cfg = config || DEFAULT_TWILIO_CONFIG;
  const targetNumber = cleanPhoneNumber(options.to);
  const callerId = cleanPhoneNumber(options.from || cfg.phoneNumber);

  const baseCallRecord: Omit<Call, 'id'> = {
    direction: 'outbound',
    from_number: callerId || 'CRMos Dialer',
    to_number: targetNumber || options.to,
    contact_id: options.contactId,
    contact_name: options.contactName,
    status: 'ringing',
    agent_id: options.agentId || 'current_user',
    agent_name: options.agentName || 'Agent',
    org_id: options.orgId,
    company_name: options.companyName,
    notes: options.notes,
    started_at: new Date().toISOString(),
  };

  try {
    const data = await twilioRequest('call', { to: targetNumber, contactId: options.contactId, orgId: options.orgId });
    return { success: true, mode: 'twilio_rest', callSid: data.callSid, message: data.message, callRecord: { ...baseCallRecord, call_sid: data.callSid } };
  } catch (error) {
    return { success: false, mode: 'twilio_rest', message: error instanceof Error ? error.message : 'De belopdracht is mislukt.', callRecord: baseCallRecord };
  }
}

/**
 * Twilio Model Context Protocol (MCP) server helper
 * Docs: https://www.twilio.com/docs/ai/mcp
 */
export const TWILIO_MCP_INFO = {
  endpoint: 'https://mcp.twilio.com/docs',
  description: 'Connect AI coding agents to Twilio API documentation with the Model Context Protocol server. Search over 1,800 endpoints and retrieve schemas on demand.',
  tools: [
    {
      name: 'twilio__search',
      description: 'Takes a natural-language query, returns ranked API operations, documentation articles, and IDs',
      example: 'How do I initiate a Voice Call with Twilio Programmable Voice?',
    },
    {
      name: 'twilio__retrieve',
      description: 'Takes one or more API IDs from search results, and returns full parameter schemas and response schemas',
      example: 'v2010.account.call.create',
    },
  ],
  claudeCliCommand: 'claude mcp add --transport http twilio-docs https://mcp.twilio.com/docs',
  cursorCommand: '/add-plugin twilio-developer-kit',
  openCodeConfig: {
    mcp: {
      'twilio-docs': {
        type: 'remote',
        url: 'https://mcp.twilio.com/docs',
        enabled: true,
        oauth: false,
      },
    },
  },
};
