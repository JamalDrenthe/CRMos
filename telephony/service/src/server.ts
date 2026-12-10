import http from 'node:http';
import crypto from 'node:crypto';
import {
  type CostProtectionPolicy,
  type OutboundCallRequest,
  type SipTrunkConfig,
  usdToMicroUsd,
} from './types.js';
import { TelephonyCostProtectionEngine } from './cost/costProtectionEngine.js';
import { maskPhoneNumber } from './cost/eeaRateProtection.js';
import { SipProviderRegistry, createSipProvider } from './providers/sipTrunkProvider.js';
import { AsteriskAriClient } from './ari/ariClient.js';

export interface StructuredLog {
  severity: 'INFO' | 'WARNING' | 'ERROR';
  timestamp: string;
  service: 'crmos-telephony-api';
  event: string;
  [key: string]: unknown;
}

export function logJson(
  severity: StructuredLog['severity'],
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const entry: StructuredLog = {
    severity,
    timestamp: new Date().toISOString(),
    service: 'crmos-telephony-api',
    event,
    ...fields,
  };
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

let isDraining = false;
const idempotencyCache = new Map<string, { statusCode: number; payload: unknown }>();
const costEngine = new TelephonyCostProtectionEngine();
const providerRegistry = new SipProviderRegistry();

// Register default Twilio Elastic SIP Trunk provider from env (safe disabled defaults)
const defaultTrunkConfig: SipTrunkConfig = {
  providerId: 'twilio-nl-primary',
  providerType: 'twilio_elastic_sip',
  tenantModel: 'crmos_managed',
  organizationId: 'default_org',
  displayName: 'Twilio Elastic SIP Trunk (EU)',
  enabled: process.env.TELEPHONY_ENABLED === 'true',
  terminationUri: process.env.TWILIO_TERMINATION_URI || 'crmos-nl.pstn.twilio.com',
  authMode: process.env.TWILIO_SIP_USERNAME ? 'ip_acl_and_credentials' : 'ip_acl',
  sipUsername: process.env.TWILIO_SIP_USERNAME || undefined,
  tlsEnabled: true,
  srtpEnabled: true,
  edgeLocation: (process.env.TWILIO_EDGE_LOCATION as SipTrunkConfig['edgeLocation']) || 'frankfurt',
  allowedCallerIds: (process.env.TWILIO_DEFAULT_CALLER_ID || '+31201234567')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  defaultCallerId: process.env.TWILIO_DEFAULT_CALLER_ID || '+31201234567',
  allowedCountries: (process.env.TELEPHONY_ALLOWED_COUNTRIES || 'NL')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean),
  blockedPrefixes: [],
  maxConcurrentCalls: 10,
  rateVersion: 'twilio-nl-ref-2026-v1',
  healthCheckIntervalSeconds: 30,
  sipTimeoutMs: 10000,
  priority: 1,
};
providerRegistry.register(createSipProvider(defaultTrunkConfig, 'twilio-elastic-trunk'));

const ariClient = new AsteriskAriClient({
  baseUrl: process.env.ASTERISK_ARI_URL || 'http://127.0.0.1:8088/ari',
  username: process.env.ASTERISK_ARI_USERNAME || 'crmos_ari',
  password: process.env.ASTERISK_ARI_PASSWORD || '',
  appName: process.env.ASTERISK_ARI_APP || 'crmos-contact-center',
});

function sendJson(res: http.ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 256 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf-8')) as Record<string, unknown>;
}

export function createTelephonyServer(): http.Server {
  return http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://localhost');

    if (method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, {
        status: 'ok',
        draining: isDraining,
        telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
        livePstnEnabled: process.env.LIVE_PSTN_ENABLED === 'true',
        provider: 'twilio_elastic_sip',
      });
    }

    if (method === 'GET' && url.pathname === '/ready') {
      if (isDraining) return sendJson(res, 503, { ready: false, reason: 'draining' });
      const ari = await ariClient.ping();
      const primary = providerRegistry.selectPrimary('default_org');
      const providerHealth = primary ? await primary.checkHealth() : null;
      return sendJson(res, 200, {
        ready: !isDraining,
        ari,
        provider: providerHealth,
      });
    }

    if (method === 'POST' && url.pathname === '/api/v1/telephony/admin/drain') {
      isDraining = true;
      logJson('WARNING', 'telephony_drain_enabled');
      return sendJson(res, 200, { draining: true });
    }

    if (method === 'POST' && url.pathname === '/api/v1/telephony/calls/authorize') {
      if (isDraining) {
        return sendJson(res, 503, { allowed: false, reason: 'Telephony service is draining for maintenance.' });
      }
      try {
        const body = await readJsonBody(req);
        const idempotencyKey =
          (req.headers['idempotency-key'] as string) ||
          (body.idempotencyKey as string) ||
          crypto.randomUUID();
        const cached = idempotencyCache.get(idempotencyKey);
        if (cached) {
          return sendJson(res, cached.statusCode, cached.payload);
        }

        const organizationId = String(body.organizationId || '');
        const agentId = String(body.agentId || '');
        const destination = String(body.resolvedDestinationE164 || '');
        const callerId = String(body.callerId || defaultTrunkConfig.defaultCallerId);

        if (!organizationId || !agentId || !destination) {
          return sendJson(res, 400, { allowed: false, reason: 'Missing required call authorization fields.' });
        }

        const callReq: OutboundCallRequest = {
          idempotencyKey,
          organizationId,
          campaignId: body.campaignId ? String(body.campaignId) : undefined,
          agentId,
          contactRefId: String(body.contactRefId || ''),
          resolvedDestinationE164: destination,
          callerId,
          complianceApproved: Boolean(body.complianceApproved),
          allowNonEeaOverride: Boolean(body.allowNonEeaOverride),
          recordingEnabled: process.env.RECORDING_ENABLED === 'true',
        };

        const policy: CostProtectionPolicy = {
          organizationId,
          campaignId: callReq.campaignId,
          maxCostPerMinuteMicroUsd: usdToMicroUsd(
            Number(process.env.TELEPHONY_MAX_COST_PER_MINUTE_USD || '0.05')
          ),
          maxCallDurationSeconds: 1800,
          maxDailySpendMicroUsd: usdToMicroUsd(50),
          maxMonthlySpendMicroUsd: usdToMicroUsd(500),
          maxConcurrentCalls: defaultTrunkConfig.maxConcurrentCalls,
          allowedDestinationCountries: defaultTrunkConfig.allowedCountries,
          blockedDestinationPrefixes: [],
          allowedCallerIds: defaultTrunkConfig.allowedCallerIds,
          providerRateVersion: defaultTrunkConfig.rateVersion,
          activeCallLimitAction: 'allow_finish',
        };

        const decision = costEngine.authorizeAndReserve(callReq, policy);
        logJson(decision.allowed ? 'INFO' : 'WARNING', 'call_authorization_decision', {
          organizationId,
          agentId,
          destinationMasked: maskPhoneNumber(destination),
          allowed: decision.allowed,
          reason: decision.reason,
        });

        const statusCode = decision.allowed ? 200 : 403;
        idempotencyCache.set(idempotencyKey, { statusCode, payload: decision });
        return sendJson(res, statusCode, decision);
      } catch (err) {
        logJson('ERROR', 'call_authorize_error', { error: (err as Error).message });
        return sendJson(res, 400, { allowed: false, reason: 'Invalid request payload.' });
      }
    }

    return sendJson(res, 404, { error: 'Not found' });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || '8090');
  const server = createTelephonyServer();
  server.listen(port, '0.0.0.0', () => {
    logJson('INFO', 'telephony_service_started', {
      port,
      telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
      livePstnEnabled: process.env.LIVE_PSTN_ENABLED === 'true',
    });
  });

  const gracefulShutdown = (signal: string) => {
    isDraining = true;
    logJson('WARNING', 'telephony_service_shutdown', { signal });
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
