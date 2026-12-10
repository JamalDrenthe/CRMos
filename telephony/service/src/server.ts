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

import {
  applyRecordingHeaders, createRecordingHandlers, isRecordingPath, recordingReply,
  type RecordingPlaybackStore,
} from './recordings/recordingPlayback.js';

export interface StructuredLog {
  severity: 'INFO' | 'WARNING' | 'ERROR';
  timestamp: string;
  service: 'crmos-telephony-api';
  event: string;
  [key: string]: unknown;
}

export interface AuthenticatedPrincipal {
  uid: string;
  organizationId: string;
  role: 'agent' | 'team_leader' | 'manager' | 'org_admin' | 'platform_admin';
  entitlements: string[];
}

export type AuthTokenVerifier = (bearerToken: string) => Promise<AuthenticatedPrincipal | null>;

export interface ResolvedContactRecord {
  contactRefId: string;
  organizationId: string;
  phoneE164: string;
  complianceApproved: boolean;
}

export type ServerContactResolver = (
  organizationId: string,
  contactRefId: string
) => Promise<ResolvedContactRecord | null>;

export interface TelephonyServerOptions {
  verifyToken?: AuthTokenVerifier;
  resolveContact?: ServerContactResolver;
  enforceNumberMasking?: boolean;
  costEngine?: TelephonyCostProtectionEngine;
  providerRegistry?: SipProviderRegistry;
  ariClient?: AsteriskAriClient;
  recordingPlayback?: RecordingPlaybackStore;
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

function createDefaultTrunkConfig(): SipTrunkConfig {
  return {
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
}

/**
 * Default fail-closed token verifier.
 * Production runtime MUST supply a verified Firebase Auth ID token verifier.
 */
const failClosedVerifier: AuthTokenVerifier = async () => null;

const failClosedContactResolver: ServerContactResolver = async () => null;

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

async function authenticateRequest(
  req: http.IncomingMessage,
  verifyToken: AuthTokenVerifier
): Promise<AuthenticatedPrincipal | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    return await verifyToken(token);
  } catch {
    return null;
  }
}

export function createTelephonyServer(options: TelephonyServerOptions = {}) {
  let isDraining = false;
  const idempotencyCache = new Map<string, { fingerprint: string; statusCode: number; payload: unknown }>();
  const defaultTrunkConfig = createDefaultTrunkConfig();
  const costEngine = options.costEngine || new TelephonyCostProtectionEngine();
  const providerRegistry = options.providerRegistry || new SipProviderRegistry();
  if (!options.providerRegistry) {
    providerRegistry.register(createSipProvider(defaultTrunkConfig, 'twilio-elastic-trunk'));
  }

  const ariClient =
    options.ariClient ||
    new AsteriskAriClient({
      baseUrl: process.env.ASTERISK_ARI_URL || 'http://127.0.0.1:8088/ari',
      username: process.env.ASTERISK_ARI_USERNAME || 'crmos_ari',
      password: process.env.ASTERISK_ARI_PASSWORD || '',
      appName: process.env.ASTERISK_ARI_APP || 'crmos-contact-center',
    });

  const verifyToken = options.verifyToken || failClosedVerifier;
  const resolveContact = options.resolveContact || failClosedContactResolver;
  const enforceNumberMasking = options.enforceNumberMasking ?? true;
  const handleRecordings = createRecordingHandlers(options.recordingPlayback);

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const url = new URL(req.url || '/', 'http://localhost');

    if (isRecordingPath(url.pathname)) {
      if (!applyRecordingHeaders(req, res)) {
        return recordingReply(res, 403, { error: 'Recording origin restricted.' });
      }
      if (method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization' });
        return res.end();
      }
      const principal = await authenticateRequest(req, verifyToken);
      if (!principal) return recordingReply(res, 401, { error: 'Unauthorized.' });
      return handleRecordings(req, res, url, principal);
    }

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
      // Provider health currently validates configuration, not live PSTN connectivity.
      const ready = !isDraining && ari.ok && providerHealth?.healthy === true;
      return sendJson(res, ready ? 200 : 503, {
        ready,
        ari,
        provider: providerHealth,
      });
    }

    // All /api/v1/telephony/* endpoints require verified Bearer authentication (fail-closed)
    if (url.pathname.startsWith('/api/v1/telephony/')) {
      const principal = await authenticateRequest(req, verifyToken);
      if (!principal) {
        logJson('WARNING', 'telephony_auth_failed', { path: url.pathname, method });
        return sendJson(res, 401, { error: 'Unauthorized: valid bearer token required.' });
      }

      if (method === 'POST' && url.pathname === '/api/v1/telephony/admin/drain') {
        // Drain affects every tenant on this server, not just the caller's organization.
        if (principal.role !== 'platform_admin') {
          logJson('WARNING', 'telephony_admin_forbidden', { uid: principal.uid, role: principal.role });
          return sendJson(res, 403, { error: 'Forbidden: platform administrator role required to drain service.' });
        }
        isDraining = true;
        logJson('WARNING', 'telephony_drain_enabled', { uid: principal.uid });
        return sendJson(res, 200, { draining: true });
      }

      if (method === 'POST' && url.pathname === '/api/v1/telephony/calls/authorize') {
        if (isDraining) {
          return sendJson(res, 503, { allowed: false, reason: 'Telephony service is draining for maintenance.' });
        }
        try {
          const body = await readJsonBody(req);
          const requestedOrgId = String(body.organizationId || principal.organizationId);
          // Strict server-side tenant isolation (Admin SDK bypasses Firestore rules)
          if (principal.role !== 'platform_admin' && requestedOrgId !== principal.organizationId) {
            logJson('WARNING', 'telephony_cross_tenant_blocked', {
              uid: principal.uid,
              principalOrg: principal.organizationId,
              requestedOrgId,
            });
            return sendJson(res, 403, { allowed: false, reason: 'Forbidden: cross-tenant call authorization denied.' });
          }

          // Server-side entitlement check
          const mode = body.dialerMode ?? 'manual_call';
          if (mode !== 'manual_call' && mode !== 'preview_dialer' && mode !== 'power_dialer' && mode !== 'auto_call') {
            return sendJson(res, 400, { allowed: false, reason: 'Unsupported dialer mode.' });
          }
          // Legacy auto_call entitlement covers automated calling; manual_call never does.
          const requiredEntitlements = mode === 'manual_call'
            ? ['manual_call', 'auto_call']
            : mode === 'preview_dialer'
              ? ['preview_dialer', 'auto_call']
              : ['power_dialer', 'auto_call'];
          if (
            principal.role !== 'platform_admin' &&
            !requiredEntitlements.some((entitlement) => principal.entitlements.includes(entitlement))
          ) {
            return sendJson(res, 403, {
              allowed: false,
              reason: `Forbidden: missing required entitlement (${requiredEntitlements.join(' or ')}).`,
            });
          }

          const wantsRecording = Boolean(body.recordingEnabled ?? process.env.RECORDING_ENABLED === 'true');
          if (
            wantsRecording &&
            principal.role !== 'platform_admin' &&
            !principal.entitlements.includes('recording') &&
            !principal.entitlements.includes('call_recording')
          ) {
            return sendJson(res, 403, {
              allowed: false,
              reason: 'Forbidden: missing recording entitlement.',
            });
          }

          const idempotencyKey =
            (req.headers['idempotency-key'] as string) ||
            (body.idempotencyKey as string) ||
            crypto.randomUUID();
          if (typeof idempotencyKey !== 'string' || idempotencyKey.length > 128) {
            return sendJson(res, 400, { allowed: false, reason: 'Invalid idempotency key.' });
          }
          const cacheKey = JSON.stringify([requestedOrgId, principal.uid, idempotencyKey]);

          const contactRefId = String(body.contactRefId || '').trim();
          let resolvedDestinationE164 = '';
          let complianceApproved = false;

          if (enforceNumberMasking) {
            // Browser MUST pass an authorized contactRefId; raw destination numbers from browser are rejected
            if (!contactRefId) {
              return sendJson(res, 403, {
                allowed: false,
                reason: 'Number masking active: authorized contactRefId is required; arbitrary destination dialing is blocked.',
              });
            }
            const contactRecord = await resolveContact(requestedOrgId, contactRefId);
            if (!contactRecord || contactRecord.organizationId !== requestedOrgId) {
              return sendJson(res, 403, {
                allowed: false,
                reason: 'Contact reference not found or does not belong to your organization.',
              });
            }
            resolvedDestinationE164 = contactRecord.phoneE164;
            complianceApproved = contactRecord.complianceApproved;
          } else {
            // Display masking is not an authorization control. Always resolve the
            // destination and compliance decision from a trusted server source.
            const contactRecord = contactRefId ? await resolveContact(requestedOrgId, contactRefId) : null;
            if (!contactRecord || contactRecord.organizationId !== requestedOrgId) {
              return sendJson(res, 403, { allowed: false, reason: 'Authorized contact reference required.' });
            }
            resolvedDestinationE164 = contactRecord.phoneE164;
            complianceApproved = contactRecord.complianceApproved;
          }

          const callerId = String(body.callerId || defaultTrunkConfig.defaultCallerId);
          if (!resolvedDestinationE164) {
            return sendJson(res, 400, { allowed: false, reason: 'Missing destination phone number.' });
          }

          const callReq: OutboundCallRequest = {
            idempotencyKey,
            organizationId: requestedOrgId,
            campaignId: body.campaignId ? String(body.campaignId) : undefined,
            agentId: principal.uid,
            contactRefId,
            resolvedDestinationE164,
            callerId,
            complianceApproved,
            allowNonEeaOverride: principal.role === 'platform_admin' && Boolean(body.allowNonEeaOverride),
            recordingEnabled: wantsRecording,
          };

          const policy: CostProtectionPolicy = {
            organizationId: requestedOrgId,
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

          // Check current contact eligibility before returning any previous authorization.
          if (!complianceApproved) {
            return sendJson(res, 403, { allowed: false, reason: 'Contact is not approved for outbound calling.' });
          }
          const fingerprint = crypto.createHash('sha256').update(JSON.stringify([
            contactRefId, resolvedDestinationE164, callerId, callReq.campaignId ?? null,
            mode, wantsRecording, callReq.allowNonEeaOverride,
          ])).digest('hex');
          const cached = idempotencyCache.get(cacheKey);
          if (cached) {
            if (cached.fingerprint !== fingerprint) {
              return sendJson(res, 409, { allowed: false, reason: 'Idempotency key already used for a different request.' });
            }
            return sendJson(res, cached.statusCode, cached.payload);
          }
          const decision = costEngine.authorizeAndReserve(callReq, policy);
          const maskedDest = maskPhoneNumber(resolvedDestinationE164);

          logJson(decision.allowed ? 'INFO' : 'WARNING', 'call_authorization_decision', {
            organizationId: requestedOrgId,
            agentId: principal.uid,
            destinationMasked: maskedDest,
            allowed: decision.allowed,
            reason: decision.reason,
          });

          // Never return unmasked customer phone numbers to the browser
          const safeResponse = {
            allowed: decision.allowed,
            reason: decision.reason,
            destinationMasked: maskedDest,
            reservationId: decision.reservation?.reservationId,
            estimatedRateMicroUsdPerMinute: decision.estimatedRateMicroUsdPerMinute,
            pauseDialer: decision.pauseDialer,
          };

          const statusCode = decision.allowed ? 200 : 403;
          if (decision.allowed) idempotencyCache.set(cacheKey, { fingerprint, statusCode, payload: safeResponse });
          return sendJson(res, statusCode, safeResponse);
        } catch (err) {
          logJson('ERROR', 'call_authorize_error', { error: (err as Error).message });
          return sendJson(res, 400, { allowed: false, reason: 'Invalid request payload.' });
        }
      }
    }

    return sendJson(res, 404, { error: 'Not found' });
  });
  return Object.assign(server, {
    beginDrain() {
      isDraining = true;
    },
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || '8090');
  // A production process must never silently use the fail-closed test/development verifier.
  const options: TelephonyServerOptions = {};
  if (process.env.NODE_ENV === 'production') {
    options.verifyToken = (await import('./auth/firebaseAuth.js')).createProductionFirebaseTokenVerifier();
    if (process.env.RECORDING_PLAYBACK_ENABLED === 'true') {
      try {
        options.recordingPlayback =
          await (await import('./recordings/firebaseRecordingPlayback.js')).createProductionRecordingPlaybackStore();
      } catch {
        logJson('WARNING', 'recording_playback_unconfigured');
      }
    }
  }
  const server = createTelephonyServer(options);
  server.listen(port, '0.0.0.0', () => {
    logJson('INFO', 'telephony_service_started', {
      port,
      telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
      livePstnEnabled: process.env.LIVE_PSTN_ENABLED === 'true',
    });
  });

  const gracefulShutdown = (signal: string) => {
    server.beginDrain();
    logJson('WARNING', 'telephony_service_shutdown', { signal });
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
