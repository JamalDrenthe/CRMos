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
import { AriStasisEventLoop, type RecordingIntakeCoordinator } from './ari/stasisLoop.js';
import { PowerDialerEngine, type DialerLead } from './dialer/powerDialer.js';

import {
  applyRecordingHeaders, createRecordingHandlers, isRecordingPath, recordingReply,
  type RecordingPlaybackStore,
} from './recordings/recordingPlayback.js';

const DEFAULT_ALLOWED_ORIGINS = ['https://crmos.one', 'https://www.crmos.one'];

function getAllowedOrigins(): Set<string> {
  const configured = (process.env.TELEPHONY_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
}

function applyApiCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!getAllowedOrigins().has(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  return true;
}

export interface ActiveCallSession {
  callId: string;
  organizationId: string;
  agentId: string;
  contactRefId: string;
  destinationMasked: string;
  callerId: string;
  channelId: string;
  reservationId?: string;
  recordingEnabled: boolean;
  dialerMode: 'manual_call' | 'preview_dialer' | 'power_dialer' | 'auto_call';
  status: 'dialing' | 'ringing' | 'answered' | 'completed' | 'busy' | 'no_answer' | 'rejected' | 'failed';
  startedAt: string;
  answeredAt?: string;
  endedAt?: string;
  leadId?: string;
  reservationSettled?: boolean;
}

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
  powerDialer?: PowerDialerEngine;
  recordingIntake?: RecordingIntakeCoordinator;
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
  const activeCalls = new Map<string, ActiveCallSession>();
  const defaultTrunkConfig = createDefaultTrunkConfig();
  const costEngine = options.costEngine || new TelephonyCostProtectionEngine();
  const providerRegistry = options.providerRegistry || new SipProviderRegistry();
  if (!options.providerRegistry) {
    providerRegistry.register(createSipProvider(defaultTrunkConfig, 'twilio-elastic-trunk'));
  }
  const powerDialer = options.powerDialer || new PowerDialerEngine(costEngine);

  const ariClient =
    options.ariClient ||
    new AsteriskAriClient({
      baseUrl: process.env.ASTERISK_ARI_URL || 'http://127.0.0.1:8088/ari',
      username: process.env.ASTERISK_ARI_USERNAME || 'crmos_ari',
      password: process.env.ASTERISK_ARI_PASSWORD || '',
      appName: process.env.ASTERISK_ARI_APP || 'crmos-contact-center',
    });

  const stasisLoop = new AriStasisEventLoop({
    ariClient,
    powerDialer,
    recordingIntake: options.recordingIntake,
    onCallStateChange: (track) => {
      const call = activeCalls.get(track.callId);
      if (!call) return;
      call.status = track.status;
      if (track.answeredAtMs && !call.answeredAt) {
        call.answeredAt = new Date(track.answeredAtMs).toISOString();
      }
      if (track.endedAtMs && !call.endedAt) {
        call.endedAt = new Date(track.endedAtMs).toISOString();
        if (call.reservationId && !call.reservationSettled) {
          call.reservationSettled = true;
          costEngine.settleCall(call.reservationId, 0);
        }
      }
    },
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

    if (
      url.pathname === '/health' ||
      url.pathname === '/ready' ||
      url.pathname.startsWith('/api/v1/telephony/')
    ) {
      if (!applyApiCorsHeaders(req, res)) {
        return sendJson(res, 403, { error: 'Origin restricted.' });
      }
      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
          'Access-Control-Max-Age': '600',
        });
        return res.end();
      }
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

      if (method === 'POST' && url.pathname === '/api/v1/telephony/sip/session') {
        if (isDraining) {
          return sendJson(res, 503, { ok: false, reason: 'Telephony service is draining for maintenance.' });
        }
        const callingEntitlements = ['manual_call', 'preview_dialer', 'power_dialer', 'auto_call'];
        if (
          principal.role !== 'platform_admin' &&
          !callingEntitlements.some((e) => principal.entitlements.includes(e))
        ) {
          return sendJson(res, 403, {
            ok: false,
            reason: 'Forbidden: missing telephony calling entitlement.',
          });
        }

        const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
        const requestedOrgId = String(body.organizationId || principal.organizationId);
        if (principal.role !== 'platform_admin' && requestedOrgId !== principal.organizationId) {
          return sendJson(res, 403, { ok: false, reason: 'Forbidden: cross-tenant SIP session denied.' });
        }

        const endpointHash = crypto
          .createHash('sha256')
          .update(`${requestedOrgId}:${principal.uid}`)
          .digest('hex')
          .slice(0, 16);
        const endpointId = `ag_${endpointHash}`;
        const ephemeralPassword = crypto.randomBytes(24).toString('base64url');
        const ttlSeconds = 3600;
        const expiresAtEpoch = Math.floor(Date.now() / 1000) + ttlSeconds;
        const expiresAt = new Date(expiresAtEpoch * 1000).toISOString();

        const sipDomain = (process.env.TELEPHONY_SIP_DOMAIN || 'sip.crmos.one').trim();
        const wsServer = (process.env.TELEPHONY_SIP_WSS_URL || `wss://${sipDomain}/ws`).trim();

        stasisLoop.registerAgentEndpoint(endpointId, requestedOrgId, principal.uid);

        if (process.env.TELEPHONY_ENABLED === 'true') {
          try {
            await ariClient.provisionWebRtcAgentEndpoint(endpointId, ephemeralPassword);
          } catch (ariErr) {
            logJson('ERROR', 'webrtc_endpoint_provision_failed', {
              organizationId: requestedOrgId,
              agentId: principal.uid,
              endpointId,
              error: (ariErr as Error).message,
            });
            return sendJson(res, 503, {
              ok: false,
              reason: 'Asterisk PBX is unavailable for WebRTC session provisioning.',
            });
          }
        }

        const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
          { urls: 'stun:stun.l.google.com:19302' },
        ];
        const turnUrl = (process.env.TURN_SERVER_URL || '').trim();
        const turnSecret = process.env.TURN_SERVER_SECRET || '';
        if (turnUrl && turnSecret) {
          const turnUsername = `${expiresAtEpoch}:${endpointId}`;
          const turnCredential = crypto
            .createHmac('sha1', turnSecret)
            .update(turnUsername)
            .digest('base64');
          iceServers.push({
            urls: turnUrl,
            username: turnUsername,
            credential: turnCredential,
          });
        }

        logJson('INFO', 'webrtc_sip_session_issued', {
          organizationId: requestedOrgId,
          agentId: principal.uid,
          endpointId,
          telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
          expiresAt,
        });

        return sendJson(res, 200, {
          ok: true,
          telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
          wsServer,
          sipDomain,
          sipUri: `sip:${endpointId}@${sipDomain}`,
          sessionTargetUri: `sip:agent-session@${sipDomain}`,
          authorizationUsername: endpointId,
          authorizationPassword: ephemeralPassword,
          expiresAt,
          iceServers,
        });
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

      if (method === 'POST' && url.pathname === '/api/v1/telephony/calls/originate') {
        if (isDraining) {
          return sendJson(res, 503, { ok: false, reason: 'Telephony service is draining for maintenance.' });
        }
        try {
          const body = await readJsonBody(req);
          const requestedOrgId = String(body.organizationId || principal.organizationId);
          if (principal.role !== 'platform_admin' && requestedOrgId !== principal.organizationId) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden: cross-tenant call origination denied.' });
          }

          const mode = (body.dialerMode ?? 'manual_call') as ActiveCallSession['dialerMode'];
          if (mode !== 'manual_call' && mode !== 'preview_dialer' && mode !== 'power_dialer' && mode !== 'auto_call') {
            return sendJson(res, 400, { ok: false, reason: 'Unsupported dialer mode.' });
          }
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
              ok: false,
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
            return sendJson(res, 403, { ok: false, reason: 'Forbidden: missing recording entitlement.' });
          }

          const contactRefId = String(body.contactRefId || '').trim();
          if (!contactRefId) {
            return sendJson(res, 403, { ok: false, reason: 'Authorized contactRefId is required.' });
          }

          const contactRecord = await resolveContact(requestedOrgId, contactRefId);
          if (!contactRecord || contactRecord.organizationId !== requestedOrgId) {
            return sendJson(res, 403, {
              ok: false,
              reason: 'Contact reference not found or does not belong to your organization.',
            });
          }
          if (!contactRecord.complianceApproved || !contactRecord.phoneE164) {
            return sendJson(res, 403, { ok: false, reason: 'Contact is not approved for outbound calling.' });
          }

          if (process.env.TELEPHONY_ENABLED !== 'true' || process.env.LIVE_PSTN_ENABLED !== 'true') {
            return sendJson(res, 503, {
              ok: false,
              reason: 'Telephony or live PSTN calling is disabled on this server.',
            });
          }

          const provider = providerRegistry.selectPrimary(requestedOrgId);
          if (!provider) {
            return sendJson(res, 503, { ok: false, reason: 'No enabled SIP trunk provider configured.' });
          }

          const idempotencyKey =
            (req.headers['idempotency-key'] as string) ||
            (body.idempotencyKey as string) ||
            crypto.randomUUID();
          const callerId = String(body.callerId || defaultTrunkConfig.defaultCallerId);
          const policy: CostProtectionPolicy = {
            organizationId: requestedOrgId,
            campaignId: body.campaignId ? String(body.campaignId) : undefined,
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

          const decision = costEngine.authorizeAndReserve(
            {
              idempotencyKey,
              organizationId: requestedOrgId,
              campaignId: policy.campaignId,
              agentId: principal.uid,
              contactRefId,
              resolvedDestinationE164: contactRecord.phoneE164,
              callerId,
              complianceApproved: contactRecord.complianceApproved,
              allowNonEeaOverride: principal.role === 'platform_admin' && Boolean(body.allowNonEeaOverride),
              recordingEnabled: wantsRecording,
            },
            policy
          );

          if (!decision.allowed || !decision.reservation) {
            return sendJson(res, 403, {
              ok: false,
              reason: decision.reason,
              pauseDialer: decision.pauseDialer,
            });
          }

          const callId = `call_${crypto.randomUUID()}`;
          const channelId = `ch_${crypto.randomUUID()}`;
          const { sipDialString } = provider.getDialTarget(contactRecord.phoneE164, callerId, callId);

          try {
            await ariClient.originateChannel({
              endpoint: sipDialString,
              callerId,
              channelId,
              appArgs: `crmos_call,${callId},${requestedOrgId},${principal.uid}`,
              variables: {
                CRMOS_CALL_ID: callId,
                CRMOS_ORG_ID: requestedOrgId,
                CRMOS_AGENT_ID: principal.uid,
                CRMOS_RECORDING_ENABLED: wantsRecording ? '1' : '0',
                CRMOS_CONSENT_VERIFIED: contactRecord.complianceApproved ? '1' : '0',
                CRMOS_APPROVAL_ID: decision.reservation.reservationId,
              },
            });
          } catch (ariErr) {
            costEngine.settleCall(decision.reservation.reservationId, 0);
            logJson('ERROR', 'ari_originate_failed', {
              callId,
              organizationId: requestedOrgId,
              error: (ariErr as Error).message,
            });
            return sendJson(res, 502, {
              ok: false,
              reason: 'Failed to originate call via Asterisk ARI.',
            });
          }

          const destinationMasked = maskPhoneNumber(contactRecord.phoneE164);
          const session: ActiveCallSession = {
            callId,
            organizationId: requestedOrgId,
            agentId: principal.uid,
            contactRefId,
            destinationMasked,
            callerId,
            channelId,
            reservationId: decision.reservation.reservationId,
            recordingEnabled: wantsRecording,
            dialerMode: mode,
            status: 'dialing',
            startedAt: new Date().toISOString(),
          };
          activeCalls.set(callId, session);

          logJson('INFO', 'call_originated', {
            callId,
            channelId,
            organizationId: requestedOrgId,
            agentId: principal.uid,
            destinationMasked,
          });

          return sendJson(res, 201, {
            ok: true,
            callId,
            channelId,
            status: session.status,
            destinationMasked,
            reservationId: session.reservationId,
            recordingEnabled: wantsRecording,
          });
        } catch (err) {
          logJson('ERROR', 'call_originate_error', { error: (err as Error).message });
          return sendJson(res, 400, { ok: false, reason: 'Invalid originate payload.' });
        }
      }

      if (method === 'POST' && url.pathname === '/api/v1/telephony/calls/hangup') {
        try {
          const body = await readJsonBody(req);
          const callId = String(body.callId || '').trim();
          const session = activeCalls.get(callId);
          if (!session) {
            return sendJson(res, 404, { ok: false, reason: 'Call session not found.' });
          }
          const isAdmin = principal.role === 'platform_admin' || principal.role === 'org_admin';
          if (principal.role !== 'platform_admin' && session.organizationId !== principal.organizationId) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden: cross-tenant hangup denied.' });
          }
          if (!isAdmin && session.agentId !== principal.uid) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden: cannot hang up another agent call.' });
          }

          if (process.env.TELEPHONY_ENABLED === 'true') {
            try {
              await ariClient.hangupChannel(session.channelId);
            } catch (ariErr) {
              logJson('WARNING', 'ari_hangup_error', { callId, error: (ariErr as Error).message });
            }
          }

          session.status = 'completed';
          session.endedAt = new Date().toISOString();
          if (session.reservationId) {
            const settledMicroUsd = Math.max(0, Number(body.settledCostMicroUsd || 0));
            costEngine.settleCall(session.reservationId, settledMicroUsd);
          }

          return sendJson(res, 200, {
            ok: true,
            callId: session.callId,
            status: session.status,
            endedAt: session.endedAt,
          });
        } catch {
          return sendJson(res, 400, { ok: false, reason: 'Invalid hangup payload.' });
        }
      }

      if (method === 'GET' && url.pathname.startsWith('/api/v1/telephony/calls/')) {
        const callId = url.pathname.slice('/api/v1/telephony/calls/'.length).trim();
        const session = activeCalls.get(callId);
        if (!session) {
          return sendJson(res, 404, { error: 'Call session not found.' });
        }
        if (principal.role !== 'platform_admin' && session.organizationId !== principal.organizationId) {
          return sendJson(res, 403, { error: 'Forbidden.' });
        }
        return sendJson(res, 200, {
          callId: session.callId,
          organizationId: session.organizationId,
          agentId: session.agentId,
          contactRefId: session.contactRefId,
          destinationMasked: session.destinationMasked,
          status: session.status,
          recordingEnabled: session.recordingEnabled,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
        });
      }

      if (url.pathname.startsWith('/api/v1/telephony/dialer/')) {
        if (
          principal.role !== 'platform_admin' &&
          !principal.entitlements.includes('power_dialer') &&
          !principal.entitlements.includes('auto_call')
        ) {
          return sendJson(res, 403, { ok: false, reason: 'Forbidden: missing power_dialer entitlement.' });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/session/start') {
          const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
          const requestedOrgId = String(body.organizationId || principal.organizationId);
          if (principal.role !== 'platform_admin' && requestedOrgId !== principal.organizationId) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden.' });
          }
          const campaignId = String(body.campaignId || '').trim();
          if (!campaignId) return sendJson(res, 400, { ok: false, reason: 'campaignId is required.' });
          const acwSeconds = Math.max(0, Math.min(300, Number(body.acwDurationSeconds ?? 15)));
          const session = powerDialer.startSession(principal.uid, requestedOrgId, campaignId, acwSeconds);
          return sendJson(res, 200, { ok: true, session });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/session/pause') {
          const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
          powerDialer.pauseSession(principal.uid, String(body.reason || 'Manual pause'));
          return sendJson(res, 200, { ok: true, session: powerDialer.getSession(principal.uid) || null });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/session/resume') {
          const resumed = powerDialer.resumeSession(principal.uid);
          return sendJson(res, resumed ? 200 : 409, {
            ok: resumed,
            session: powerDialer.getSession(principal.uid) || null,
          });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/leads/register') {
          const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
          const requestedOrgId = String(body.organizationId || principal.organizationId);
          if (principal.role !== 'platform_admin' && requestedOrgId !== principal.organizationId) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden.' });
          }
          const campaignId = String(body.campaignId || '').trim();
          const contactRefs = Array.isArray(body.contactRefIds) ? body.contactRefIds.map(String) : [];
          if (!campaignId || contactRefs.length === 0) {
            return sendJson(res, 400, { ok: false, reason: 'campaignId and contactRefIds are required.' });
          }
          let registered = 0;
          for (const contactRefId of contactRefs.slice(0, 200)) {
            const resolved = await resolveContact(requestedOrgId, contactRefId);
            if (!resolved || resolved.organizationId !== requestedOrgId) continue;
            const lead: DialerLead = {
              leadId: `lead_${campaignId}_${contactRefId}`,
              contactId: contactRefId,
              organizationId: requestedOrgId,
              campaignId,
              phoneE164: resolved.phoneE164,
              complianceApproved: resolved.complianceApproved,
              attempts: 0,
              maxAttempts: Math.max(1, Math.min(10, Number(body.maxAttempts ?? 3))),
              status: 'eligible',
            };
            powerDialer.registerLead(lead);
            registered += 1;
          }
          return sendJson(res, 200, { ok: true, registered });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/next') {
          if (isDraining) return sendJson(res, 503, { ok: false, reason: 'Service is draining.' });
          const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
          const session = powerDialer.getSession(principal.uid);
          if (!session) return sendJson(res, 404, { ok: false, reason: 'Active dialer session not found.' });
          if (principal.role !== 'platform_admin' && session.organizationId !== principal.organizationId) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden.' });
          }

          const callerId = String(body.callerId || defaultTrunkConfig.defaultCallerId);
          const wantsRecording = Boolean(body.recordingEnabled ?? false);
          if (
            wantsRecording &&
            principal.role !== 'platform_admin' &&
            !principal.entitlements.includes('recording') &&
            !principal.entitlements.includes('call_recording')
          ) {
            return sendJson(res, 403, { ok: false, reason: 'Forbidden: missing recording entitlement.' });
          }

          const policy: CostProtectionPolicy = {
            organizationId: session.organizationId,
            campaignId: session.campaignId,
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

          const prep = powerDialer.reserveAndPrepareNextCall(principal.uid, callerId, policy, wantsRecording);
          if (!prep.ok) {
            return sendJson(res, prep.paused ? 403 : 409, {
              ok: false,
              reason: prep.reason,
              paused: Boolean(prep.paused),
            });
          }

          const destinationMasked = maskPhoneNumber(prep.lead.phoneE164);
          const channelId = `ch_${crypto.randomUUID()}`;
          if (process.env.TELEPHONY_ENABLED === 'true' && process.env.LIVE_PSTN_ENABLED === 'true') {
            const provider = providerRegistry.selectPrimary(session.organizationId);
            if (!provider) {
              powerDialer.handleHangup(principal.uid, prep.lead.leadId, 'failed', 0);
              return sendJson(res, 503, { ok: false, reason: 'No enabled SIP trunk provider configured.' });
            }
            const { sipDialString } = provider.getDialTarget(prep.lead.phoneE164, callerId, prep.callId);
            try {
              await ariClient.originateChannel({
                endpoint: sipDialString,
                callerId,
                channelId,
                appArgs: `crmos_dialer,${prep.callId},${session.organizationId},${principal.uid}`,
                variables: {
                  CRMOS_CALL_ID: prep.callId,
                  CRMOS_ORG_ID: session.organizationId,
                  CRMOS_AGENT_ID: principal.uid,
                  CRMOS_LEAD_ID: prep.lead.leadId,
                  CRMOS_RECORDING_ENABLED: wantsRecording ? '1' : '0',
                  CRMOS_CONSENT_VERIFIED: prep.lead.complianceApproved ? '1' : '0',
                  CRMOS_APPROVAL_ID: prep.reservationId,
                },
              });
            } catch {
              powerDialer.handleHangup(principal.uid, prep.lead.leadId, 'failed', 0);
              return sendJson(res, 502, { ok: false, reason: 'ARI origination failed.' });
            }
          }

          activeCalls.set(prep.callId, {
            callId: prep.callId,
            organizationId: session.organizationId,
            agentId: principal.uid,
            contactRefId: prep.lead.contactId,
            destinationMasked,
            callerId,
            channelId,
            reservationId: prep.reservationId,
            recordingEnabled: wantsRecording,
            dialerMode: 'power_dialer',
            status: 'dialing',
            startedAt: new Date().toISOString(),
            leadId: prep.lead.leadId,
          });

          return sendJson(res, 200, {
            ok: true,
            callId: prep.callId,
            leadId: prep.lead.leadId,
            contactRefId: prep.lead.contactId,
            destinationMasked,
            reservationId: prep.reservationId,
            liveOriginated: process.env.TELEPHONY_ENABLED === 'true' && process.env.LIVE_PSTN_ENABLED === 'true',
          });
        }

        if (method === 'POST' && url.pathname === '/api/v1/telephony/dialer/disposition') {
          const body = await readJsonBody(req).catch((): Record<string, unknown> => ({}));
          const callId = String(body.callId || '').trim();
          const call = activeCalls.get(callId);
          if (!call || call.agentId !== principal.uid || call.organizationId !== principal.organizationId) {
            return sendJson(res, 404, { ok: false, reason: 'Active dialer call not found.' });
          }
          const outcome = (body.outcome || 'answered') as 'answered' | 'busy' | 'no_answer' | 'failed';
          const settledMicroUsd = Math.max(0, Number(body.settledCostMicroUsd || 0));
          const callbackDelayMinutes = body.callbackDelayMinutes ? Number(body.callbackDelayMinutes) : undefined;
          if (call.leadId) {
            powerDialer.handleHangup(principal.uid, call.leadId, outcome, settledMicroUsd, callbackDelayMinutes);
            call.reservationSettled = true;
          }
          if (body.completeAcw !== false) {
            powerDialer.finishAfterCallWork(principal.uid);
          }
          call.status = 'completed';
          call.endedAt = new Date().toISOString();
          return sendJson(res, 200, {
            ok: true,
            callId,
            session: powerDialer.getSession(principal.uid) || null,
          });
        }
      }
    }

    return sendJson(res, 404, { error: 'Not found' });
  });
  return Object.assign(server, {
    stasisLoop,
    ariWebSocketUrl:
      typeof ariClient.buildEventsWebSocketUrl === 'function'
        ? ariClient.buildEventsWebSocketUrl()
        : 'ws://127.0.0.1:8088/ari/events',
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
    options.resolveContact = (await import('./contacts/firebaseContactResolver.js')).createProductionContactResolver();
    const prodAriClient = new AsteriskAriClient({
      baseUrl: process.env.ASTERISK_ARI_URL || 'http://127.0.0.1:8088/ari',
      username: process.env.ASTERISK_ARI_USERNAME || 'crmos_ari',
      password: process.env.ASTERISK_ARI_PASSWORD || '',
      appName: process.env.ASTERISK_ARI_APP || 'crmos-contact-center',
    });
    options.ariClient = prodAriClient;
    if (process.env.RECORDING_ENABLED === 'true') {
      try {
        options.recordingIntake = (
          await import('./recordings/firebaseRecordingQueue.js')
        ).createProductionRecordingIntake(prodAriClient);
      } catch (err) {
        logJson('WARNING', 'recording_intake_unconfigured', { error: (err as Error).message });
      }
    }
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
  if (process.env.NODE_ENV === 'production' && process.env.TELEPHONY_ENABLED === 'true') {
    server.stasisLoop.connect(server.ariWebSocketUrl);
    logJson('INFO', 'ari_stasis_loop_connecting', { app: process.env.ASTERISK_ARI_APP || 'crmos-contact-center' });
  }
  server.listen(port, '0.0.0.0', () => {
    logJson('INFO', 'telephony_service_started', {
      port,
      telephonyEnabled: process.env.TELEPHONY_ENABLED === 'true',
      livePstnEnabled: process.env.LIVE_PSTN_ENABLED === 'true',
    });
  });

  const gracefulShutdown = (signal: string) => {
    server.beginDrain();
    server.stasisLoop.stop();
    logJson('WARNING', 'telephony_service_shutdown', { signal });
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
