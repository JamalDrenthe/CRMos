import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  calculateBillableCostMicroUsd,
  classifyDestination,
  lookupEstimatedRate,
  maskPhoneNumber,
  validateCallerIdForEeaProtection,
} from './cost/eeaRateProtection.js';
import { TelephonyCostProtectionEngine } from './cost/costProtectionEngine.js';
import { SipProviderRegistry, createSipProvider } from './providers/sipTrunkProvider.js';
import { PowerDialerEngine } from './dialer/powerDialer.js';
import { reconcileCallRecords } from './reconciliation/usageReconciliation.js';
import { RecordingPipelineWorker } from './recordings/recordingWorker.js';
import { type CostProtectionPolicy, type SipTrunkConfig, usdToMicroUsd } from './types.js';

const basePolicy: CostProtectionPolicy = {
  organizationId: 'org_test',
  campaignId: 'camp_1',
  maxCostPerMinuteMicroUsd: usdToMicroUsd(0.05),
  maxCallDurationSeconds: 600, // 10 min max
  maxDailySpendMicroUsd: usdToMicroUsd(1.0),
  maxMonthlySpendMicroUsd: usdToMicroUsd(10.0),
  maxCampaignSpendMicroUsd: usdToMicroUsd(5.0),
  maxConcurrentCalls: 2,
  allowedDestinationCountries: ['NL'],
  blockedDestinationPrefixes: [],
  allowedCallerIds: ['+31201234567', '+14155550199'],
  providerRateVersion: 'twilio-nl-ref-2026-v1',
  activeCallLimitAction: 'allow_finish',
};

test('EEA Rate Protection blocks non-EEA Caller ID to prevent $0.2723/min surcharge', () => {
  const eeaOk = validateCallerIdForEeaProtection('+31201234567', basePolicy.allowedCallerIds);
  assert.equal(eeaOk.valid, true);
  assert.equal(eeaOk.originClassification, 'eea');

  const usBlocked = validateCallerIdForEeaProtection('+14155550199', basePolicy.allowedCallerIds);
  assert.equal(usBlocked.valid, false);
  assert.equal(usBlocked.originClassification, 'non_eea');

  const rateEea = lookupEstimatedRate('+31612345678', 'eea');
  assert.ok(rateEea);
  assert.equal(rateEea.rateMicroUsdPerMinute, usdToMicroUsd(0.0201));

  const rateNonEea = lookupEstimatedRate('+31612345678', 'non_eea');
  assert.ok(rateNonEea);
  assert.equal(rateNonEea.rateMicroUsdPerMinute, usdToMicroUsd(0.2723));
});

test('Cost Protection Engine enforces compliance, premium block, rate cap, and pre-call budget reservation', () => {
  const engine = new TelephonyCostProtectionEngine();

  // Blocked without compliance approval
  const noCompliance = engine.authorizeAndReserve(
    {
      idempotencyKey: 'k1',
      organizationId: 'org_test',
      campaignId: 'camp_1',
      agentId: 'agent_1',
      contactRefId: 'c1',
      resolvedDestinationE164: '+31612345678',
      callerId: '+31201234567',
      complianceApproved: false,
      recordingEnabled: true,
    },
    basePolicy
  );
  assert.equal(noCompliance.allowed, false);

  // Blocked premium 0900 number
  const premium = engine.authorizeAndReserve(
    {
      idempotencyKey: 'k2',
      organizationId: 'org_test',
      campaignId: 'camp_1',
      agentId: 'agent_1',
      contactRefId: 'c2',
      resolvedDestinationE164: '+319001234',
      callerId: '+31201234567',
      complianceApproved: true,
      recordingEnabled: true,
    },
    basePolicy
  );
  assert.equal(premium.allowed, false);
  assert.equal(classifyDestination('+319001234').destinationType, 'premium');

  // Blocked unauthorized international destination (US)
  const intl = engine.authorizeAndReserve(
    {
      idempotencyKey: 'k3',
      organizationId: 'org_test',
      campaignId: 'camp_1',
      agentId: 'agent_1',
      contactRefId: 'c3',
      resolvedDestinationE164: '+14155552671',
      callerId: '+31201234567',
      complianceApproved: true,
      recordingEnabled: true,
    },
    basePolicy
  );
  assert.equal(intl.allowed, false);

  // Allowed NL mobile call with EEA Caller ID
  const ok = engine.authorizeAndReserve(
    {
      idempotencyKey: 'k4',
      organizationId: 'org_test',
      campaignId: 'camp_1',
      agentId: 'agent_1',
      contactRefId: 'c4',
      resolvedDestinationE164: '+31612345678',
      callerId: '+31201234567',
      complianceApproved: true,
      recordingEnabled: true,
    },
    basePolicy
  );
  assert.equal(ok.allowed, true);
  assert.ok(ok.reservation);

  // Settle 90s call (2 billed minutes @ $0.0201 = $0.0402)
  const rate = lookupEstimatedRate('+31612345678', 'eea')!;
  const cost = calculateBillableCostMicroUsd(90, rate);
  assert.equal(cost, usdToMicroUsd(0.0402));
  engine.settleCall(ok.reservation.reservationId, cost);

  const snap = engine.getSpendSnapshot('org_test', 'camp_1');
  assert.equal(snap.dailySpendMicroUsd, usdToMicroUsd(0.0402));
  assert.equal(snap.activeConcurrentCalls, 0);
});

test('Power Dialer prevents double lead reservation across concurrent agents', () => {
  const engine = new TelephonyCostProtectionEngine();
  const dialer = new PowerDialerEngine(engine);

  dialer.registerLead({
    leadId: 'lead_1',
    contactId: 'c_1',
    organizationId: 'org_test',
    campaignId: 'camp_1',
    phoneE164: '+31612345678',
    complianceApproved: true,
    attempts: 0,
    maxAttempts: 3,
    status: 'eligible',
  });

  dialer.startSession('agent_a', 'org_test', 'camp_1');
  dialer.startSession('agent_b', 'org_test', 'camp_1');

  const first = dialer.reserveAndPrepareNextCall('agent_a', '+31201234567', basePolicy, true);
  assert.equal(first.ok, true);

  const second = dialer.reserveAndPrepareNextCall('agent_b', '+31201234567', basePolicy, true);
  assert.equal(second.ok, false);
});

test('Provider Adapter Registry prefers tenant BYO SIP Trunk over managed trunk', () => {
  const registry = new SipProviderRegistry();
  const managed: SipTrunkConfig = {
    providerId: 'managed-twilio',
    providerType: 'twilio_elastic_sip',
    tenantModel: 'crmos_managed',
    organizationId: 'default_org',
    displayName: 'CRMos Managed Twilio',
    enabled: true,
    terminationUri: 'crmos-nl.pstn.twilio.com',
    authMode: 'ip_acl',
    tlsEnabled: true,
    srtpEnabled: true,
    edgeLocation: 'frankfurt',
    allowedCallerIds: ['+31201234567'],
    defaultCallerId: '+31201234567',
    allowedCountries: ['NL'],
    blockedPrefixes: [],
    maxConcurrentCalls: 20,
    rateVersion: 'twilio-nl-ref-2026-v1',
    healthCheckIntervalSeconds: 30,
    sipTimeoutMs: 10000,
    priority: 1,
  };
  const byo: SipTrunkConfig = {
    ...managed,
    providerId: 'byo-telnyx',
    providerType: 'telnyx_sip',
    tenantModel: 'byo_sip_trunk',
    organizationId: 'org_custom',
    terminationUri: 'sip.telnyx.com',
  };

  registry.register(createSipProvider(managed));
  registry.register(createSipProvider(byo));

  assert.equal(registry.selectPrimary('org_other')?.config.providerId, 'managed-twilio');
  assert.equal(registry.selectPrimary('org_custom')?.config.providerId, 'byo-telnyx');
});

test('Twilio Usage Reconciliation matches strictly on verified sip_call_id and flags disputes', () => {
  const { updated, summary } = reconcileCallRecords(
    [
      {
        crm_call_id: 'call_1',
        asterisk_channel_id: 'ch_1',
        asterisk_linked_id: 'lk_1',
        sip_call_id: 'sip-abc-123',
        provider_id: 'twilio-nl-primary',
        organization_id: 'org_test',
        agent_id: 'agent_1',
        destination_masked: maskPhoneNumber('+31612345678'),
        duration_seconds: 60,
        estimated_cost_micro_usd: usdToMicroUsd(0.0201),
        currency: 'USD',
        billing_increment: 60,
        billing_status: 'estimated',
      },
      {
        crm_call_id: 'call_2',
        asterisk_channel_id: 'ch_2',
        asterisk_linked_id: 'lk_2',
        sip_call_id: 'sip-unmatched',
        provider_id: 'twilio-nl-primary',
        organization_id: 'org_test',
        agent_id: 'agent_1',
        destination_masked: maskPhoneNumber('+31201234567'),
        duration_seconds: 60,
        estimated_cost_micro_usd: usdToMicroUsd(0.0139),
        currency: 'USD',
        billing_increment: 60,
        billing_status: 'estimated',
      },
    ],
    [
      {
        twilioCallSid: 'CA1234567890',
        twilioTrunkSid: 'TK1234567890',
        sipCallId: 'sip-abc-123',
        durationSeconds: 60,
        priceUsd: 0.0201,
        currency: 'USD',
      },
    ]
  );

  assert.equal(updated[0].billing_status, 'reconciled');
  assert.equal(updated[0].twilio_call_sid, 'CA1234567890');
  assert.equal(updated[1].billing_status, 'pending');
  assert.equal(summary.reconciledCount, 1);
  assert.equal(summary.unavailableCount, 1);
});

function makeSyntheticWav(): Buffer {
  const size = 1600;
  const wav = Buffer.alloc(44 + size);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

test('RecordingPipelineWorker transcodes WAV locally, retains source on upload failure, and deletes only after verification', async (t) => {
  const spool = await fs.mkdtemp(path.join(os.tmpdir(), 'crmos-test-spool-'));
  t.after(() => fs.rm(spool, { recursive: true, force: true }));
  const wavPath = path.join(spool, 'recording.wav');
  await fs.writeFile(wavPath, makeSyntheticWav());

  let uploadedPath = '';
  let verified = false;
  const worker: RecordingPipelineWorker = new RecordingPipelineWorker({
    async uploadPrivateRecording(localPath, objectPath, sha256, metadata) {
      uploadedPath = localPath;
      assert.equal(objectPath, 'private/recordings/org_test/call_1/rec_1.m4a');
      assert.equal((await fs.readFile(localPath)).toString('ascii', 4, 8), 'ftyp');
      assert.equal(await worker.computeSha256(localPath), sha256);
      assert.equal(sha256, metadata.sha256);
      assert.notEqual(await worker.computeSha256(wavPath), sha256);
      return { verified };
    },
  }, spool);
  const failed = await worker.processJob({
    recordingId: 'rec_1', organizationId: 'org_test', callId: 'call_1',
    localFilePath: wavPath, attempts: 0, maxAttempts: 3, status: 'queued',
  });
  assert.equal(failed.status, 'queued');
  assert.match(failed.error ?? '', /integrity verification failed/i);
  await fs.access(wavPath);
  await assert.rejects(() => fs.access(uploadedPath));

  verified = true;
  const result = await worker.processJob(failed);
  assert.equal(result.status, 'uploaded');
  assert.ok(result.sha256);
  await assert.rejects(() => fs.access(wavPath));
  await assert.rejects(() => fs.access(uploadedPath));
});

test('RecordingPipelineWorker retains corrupt WAV without attempting upload', async (t) => {
  const spool = await fs.mkdtemp(path.join(os.tmpdir(), 'crmos-test-spool-'));
  t.after(() => fs.rm(spool, { recursive: true, force: true }));
  const wavPath = path.join(spool, 'broken.wav');
  const corrupt = Buffer.from('not a WAV recording');
  await fs.writeFile(wavPath, corrupt);
  let uploads = 0;
  const worker = new RecordingPipelineWorker({
    async uploadPrivateRecording() { uploads += 1; return { verified: true }; },
  }, spool);
  const result = await worker.processJob({
    recordingId: 'rec_1', organizationId: 'org_test', callId: 'call_1',
    localFilePath: wavPath, attempts: 0, maxAttempts: 1, status: 'queued',
  });
  assert.equal(result.status, 'failed');
  assert.match(result.error ?? '', /FFmpeg could not transcode/);
  assert.equal(uploads, 0);
  assert.deepEqual(await fs.readFile(wavPath), corrupt);
});

test('HTTP Integration: fail-closed auth, cross-tenant block, entitlement gate, number masking, admin drain, and idempotency', async () => {
  const { createTelephonyServer } = await import('./server.js');
  let contactApproved = true;
  const server = createTelephonyServer({
    enforceNumberMasking: true,
    verifyToken: async (token) => {
      if (token === 'agent-org-a') {
        return {
          uid: 'uid_agent_a',
          organizationId: 'org_a',
          role: 'agent',
          entitlements: ['auto_call', 'recording'],
        };
      }
      if (token === 'agent-no-entitlement') {
        return {
          uid: 'uid_agent_basic',
          organizationId: 'org_a',
          role: 'agent',
          entitlements: [],
        };
      }
      if (token === 'manual-agent' || token === 'second-agent' || token === 'org-admin') {
        return {
          uid: token,
          organizationId: 'org_a',
          role: token === 'org-admin' ? 'org_admin' : 'agent',
          entitlements: token === 'manual-agent' ? ['manual_call'] : ['auto_call', 'recording'],
        };
      }
      if (token === 'platform-admin') {
        return {
          uid: 'uid_admin',
          organizationId: 'default_org',
          role: 'platform_admin',
          entitlements: ['auto_call', 'power_dialer', 'recording'],
        };
      }
      return null;
    },
    resolveContact: async (orgId, contactRefId) => {
      if (orgId === 'org_a' && contactRefId === 'contact_nl_1') {
        return {
          contactRefId: 'contact_nl_1',
          organizationId: 'org_a',
          phoneE164: '+31612345678',
          complianceApproved: contactApproved,
        };
      }
      return null;
    },
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Unauthenticated authorize -> 401
    const unauth = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contactRefId: 'contact_nl_1' }),
    });
    assert.equal(unauth.status, 401);

    // 2. Unauthenticated drain -> 401
    const unauthDrain = await fetch(`${baseUrl}/api/v1/telephony/admin/drain`, { method: 'POST' });
    assert.equal(unauthDrain.status, 401);

    // 3. Regular agent attempting drain -> 403
    const agentDrain = await fetch(`${baseUrl}/api/v1/telephony/admin/drain`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-org-a' },
    });
    assert.equal(agentDrain.status, 403);

    // 4. Cross-tenant call authorization -> 403
    const crossTenant = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-org-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: 'org_b', contactRefId: 'contact_nl_1' }),
    });
    assert.equal(crossTenant.status, 403);

    // 5. Missing entitlement -> 403
    const noEntitlement = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-no-entitlement', 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: 'org_a', contactRefId: 'contact_nl_1' }),
    });
    assert.equal(noEntitlement.status, 403);

    // 6. Number masking blocks arbitrary destination without contactRefId -> 403
    const arbitrary = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-org-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organizationId: 'org_a',
        resolvedDestinationE164: '+31699999999',
        complianceApproved: true,
      }),
    });
    assert.equal(arbitrary.status, 403);

    // 7. Authorized contactRefId succeeds with masked destination in response (never leaks full number)
    const okRes = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer agent-org-a',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-test-1',
      },
      body: JSON.stringify({
        organizationId: 'org_a',
        contactRefId: 'contact_nl_1',
        callerId: '+31201234567',
      }),
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as Record<string, unknown>;
    assert.equal(okJson.allowed, true);
    assert.equal(okJson.destinationMasked, '+316****678');
    assert.equal(JSON.stringify(okJson).includes('+31612345678'), false);

    // 8. Idempotent replay returns exact same reservationId
    const replayRes = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer agent-org-a',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-test-1',
      },
      body: JSON.stringify({
        organizationId: 'org_a',
        contactRefId: 'contact_nl_1',
        callerId: '+31201234567',
      }),
    });
    const replayJson = (await replayRes.json()) as Record<string, unknown>;
    assert.equal(replayJson.reservationId, okJson.reservationId);

    // A tenant administrator cannot drain shared infrastructure.
    const orgAdminDrain = await fetch(`${baseUrl}/api/v1/telephony/admin/drain`, {
      method: 'POST', headers: { Authorization: 'Bearer org-admin' },
    });
    assert.equal(orgAdminDrain.status, 403);

    const authorize = (token: string, key: string, body: Record<string, unknown>) =>
      fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({ organizationId: 'org_a', contactRefId: 'contact_nl_1', callerId: '+31201234567', ...body }),
      });

    // A manual-only account may not start automated calls.
    assert.equal((await authorize('manual-agent', 'manual-power', { dialerMode: 'power_dialer' })).status, 403);
    assert.equal((await authorize('agent-org-a', 'invalid-mode', { dialerMode: 'unknown' })).status, 400);

    // Reusing a key with a different payload must not replay an old authorization.
    assert.equal((await authorize('agent-org-a', 'idem-test-1', { campaignId: 'different-campaign' })).status, 409);

    // Identical client keys belonging to two agents cannot return each other's reservation.
    const otherAgent = await authorize('second-agent', 'idem-test-1', {});
    assert.equal(otherAgent.status, 200);
    const otherJson = (await otherAgent.json()) as Record<string, unknown>;
    assert.notEqual(otherJson.reservationId, okJson.reservationId);

    // Opt-out/eligibility changes must invalidate previously successful authorization replay.
    contactApproved = false;
    assert.equal((await authorize('agent-org-a', 'idem-test-1', {})).status, 403);
    contactApproved = true;

    // 9. Admin drain succeeds -> 200, subsequent authorize -> 503
    const adminDrain = await fetch(`${baseUrl}/api/v1/telephony/admin/drain`, {
      method: 'POST',
      headers: { Authorization: 'Bearer platform-admin' },
    });
    assert.equal(adminDrain.status, 200);

    const afterDrain = await fetch(`${baseUrl}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-org-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ organizationId: 'org_a', contactRefId: 'contact_nl_1' }),
    });
    assert.equal(afterDrain.status, 503);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Unmasked mode still requires a trusted contact and never accepts client compliance assertions', async () => {
  const { createTelephonyServer } = await import('./server.js');
  const server = createTelephonyServer({
    enforceNumberMasking: false,
    verifyToken: async () => ({ uid: 'agent', organizationId: 'org_a', role: 'agent', entitlements: ['auto_call'] }),
    resolveContact: async () => null,
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/telephony/calls/authorize`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolvedDestinationE164: '+31612345678', complianceApproved: true }),
    });
    assert.equal(response.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('HTTP Integration: call originate, status, hangup and Power Dialer session lifecycle enforce ARI + tenant isolation', async () => {
  const { createTelephonyServer } = await import('./server.js');
  const prevEnabled = process.env.TELEPHONY_ENABLED;
  const prevLive = process.env.LIVE_PSTN_ENABLED;
  process.env.TELEPHONY_ENABLED = 'true';
  process.env.LIVE_PSTN_ENABLED = 'true';

  const ariCalls: Array<{ action: string; target: string }> = [];
  const fakeAri = {
    ping: async () => ({ ok: true, asteriskVersion: '20.9.0' }),
    originateChannel: async (params: { endpoint: string; channelId: string }) => {
      ariCalls.push({ action: 'originate', target: params.endpoint });
      return { id: params.channelId };
    },
    hangupChannel: async (channelId: string) => {
      ariCalls.push({ action: 'hangup', target: channelId });
    },
  } as unknown as import('./ari/ariClient.js').AsteriskAriClient;

  const server = createTelephonyServer({
    ariClient: fakeAri,
    verifyToken: async (token) => {
      if (token === 'dialer-agent-a') {
        return { uid: 'agent_a', organizationId: 'org_a', role: 'agent', entitlements: ['power_dialer', 'manual_call'] };
      }
      if (token === 'dialer-agent-b') {
        return { uid: 'agent_b', organizationId: 'org_b', role: 'agent', entitlements: ['power_dialer'] };
      }
      return null;
    },
    resolveContact: async (orgId, contactRefId) => {
      if (orgId === 'org_a' && contactRefId === 'c_nl_1') {
        return { contactRefId: 'c_nl_1', organizationId: 'org_a', phoneE164: '+31612345678', complianceApproved: true };
      }
      return null;
    },
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Originate call via ARI (masked number returned, never raw E.164)
    const origRes = await fetch(`${baseUrl}/api/v1/telephony/calls/originate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ contactRefId: 'c_nl_1', dialerMode: 'manual_call', recordingEnabled: false }),
    });
    assert.equal(origRes.status, 201);
    const origData = (await origRes.json()) as { ok: boolean; callId: string; destinationMasked: string };
    assert.equal(origData.ok, true);
    assert.equal(origData.destinationMasked, '+316****678');
    assert.equal(ariCalls[0]?.action, 'originate');
    assert.equal(ariCalls[0]?.target, 'PJSIP/+31612345678@twilio-elastic-trunk');

    // 2. Cross-tenant GET /calls/:callId -> 403
    const crossGet = await fetch(`${baseUrl}/api/v1/telephony/calls/${origData.callId}`, {
      headers: { Authorization: 'Bearer dialer-agent-b' },
    });
    assert.equal(crossGet.status, 403);

    // 3. Same-tenant hangup -> 200 and ARI hangup invoked
    const hangupRes = await fetch(`${baseUrl}/api/v1/telephony/calls/hangup`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ callId: origData.callId }),
    });
    assert.equal(hangupRes.status, 200);
    assert.equal(ariCalls[1]?.action, 'hangup');

    // 4. Power Dialer session start -> register leads -> dial next -> disposition
    const startRes = await fetch(`${baseUrl}/api/v1/telephony/dialer/session/start`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId: 'camp_nl_1' }),
    });
    assert.equal(startRes.status, 200);

    const regRes = await fetch(`${baseUrl}/api/v1/telephony/dialer/leads/register`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId: 'camp_nl_1', contactRefIds: ['c_nl_1'] }),
    });
    assert.equal(regRes.status, 200);
    assert.equal(((await regRes.json()) as { registered: number }).registered, 1);

    const nextRes = await fetch(`${baseUrl}/api/v1/telephony/dialer/next`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ recordingEnabled: false }),
    });
    assert.equal(nextRes.status, 200);
    const nextData = (await nextRes.json()) as { ok: boolean; callId: string; destinationMasked: string };
    assert.equal(nextData.ok, true);
    assert.equal(nextData.destinationMasked, '+316****678');

    const dispRes = await fetch(`${baseUrl}/api/v1/telephony/dialer/disposition`, {
      method: 'POST',
      headers: { Authorization: 'Bearer dialer-agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ callId: nextData.callId, outcome: 'answered', settledCostMicroUsd: 20100 }),
    });
    assert.equal(dispRes.status, 200);
  } finally {
    process.env.TELEPHONY_ENABLED = prevEnabled;
    process.env.LIVE_PSTN_ENABLED = prevLive;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('HTTP Integration: CORS origin enforcement, ephemeral WebRTC SIP session provisioning, and live Stasis call state sync', async () => {
  const { createTelephonyServer } = await import('./server.js');
  const prevEnabled = process.env.TELEPHONY_ENABLED;
  const prevLive = process.env.LIVE_PSTN_ENABLED;
  const prevTurnUrl = process.env.TURN_SERVER_URL;
  const prevTurnSecret = process.env.TURN_SERVER_SECRET;
  process.env.TELEPHONY_ENABLED = 'true';
  process.env.LIVE_PSTN_ENABLED = 'true';
  process.env.TURN_SERVER_URL = 'turns:turn.crmos.one:5349';
  process.env.TURN_SERVER_SECRET = 'test-turn-hmac-secret';

  const provisionedEndpoints: string[] = [];
  const fakeAri = {
    ping: async () => ({ ok: true, asteriskVersion: '20.9.0' }),
    buildEventsWebSocketUrl: () => 'ws://127.0.0.1:8088/ari/events?app=crmos-contact-center',
    provisionWebRtcAgentEndpoint: async (endpointId: string, secret: string) => {
      assert.ok(secret.length >= 24);
      provisionedEndpoints.push(endpointId);
    },
    originateChannel: async (params: { channelId: string }) => ({ id: params.channelId }),
    hangupChannel: async () => {},
    createMixingBridge: async (id: string) => ({ id }),
    addChannelToBridge: async () => {},
    startBridgeRecording: async () => {},
  } as unknown as import('./ari/ariClient.js').AsteriskAriClient;

  const server = createTelephonyServer({
    ariClient: fakeAri,
    verifyToken: async (token) => {
      if (token === 'agent-a') {
        return { uid: 'uid_a', organizationId: 'org_a', role: 'agent', entitlements: ['manual_call'] };
      }
      if (token === 'unentitled') {
        return { uid: 'uid_none', organizationId: 'org_a', role: 'agent', entitlements: [] };
      }
      return null;
    },
    resolveContact: async (orgId, ref) =>
      orgId === 'org_a' && ref === 'c1'
        ? { contactRefId: 'c1', organizationId: 'org_a', phoneE164: '+31612345678', complianceApproved: true }
        : null,
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Allowed CRMos.one origin passes preflight; unauthorized origin is rejected 403
    const preflightOk = await fetch(`${baseUrl}/api/v1/telephony/sip/session`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://crmos.one' },
    });
    assert.equal(preflightOk.status, 204);
    assert.equal(preflightOk.headers.get('access-control-allow-origin'), 'https://crmos.one');

    const badOrigin = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(badOrigin.status, 403);

    // 2. Unentitled agent cannot request WebRTC SIP session -> 403
    const deniedSip = await fetch(`${baseUrl}/api/v1/telephony/sip/session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer unentitled', Origin: 'https://crmos.one' },
    });
    assert.equal(deniedSip.status, 403);

    // 3. Authorized agent gets ephemeral SIP credentials + Coturn HMAC ICE servers
    const sipRes = await fetch(`${baseUrl}/api/v1/telephony/sip/session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-a', Origin: 'https://crmos.one' },
    });
    assert.equal(sipRes.status, 200);
    const sipData = (await sipRes.json()) as {
      ok: boolean;
      authorizationUsername: string;
      authorizationPassword: string;
      sessionTargetUri: string;
      iceServers: Array<{ urls: string; username?: string; credential?: string }>;
    };
    assert.equal(sipData.ok, true);
    assert.match(sipData.authorizationUsername, /^ag_[a-f0-9]{16}$/);
    assert.equal(provisionedEndpoints[0], sipData.authorizationUsername);
    assert.equal(sipData.sessionTargetUri, 'sip:agent-session@sip.crmos.one');
    assert.equal(sipData.iceServers.length, 2);
    assert.ok(sipData.iceServers[1]?.credential);

    // 4. Originate call and verify Stasis events update GET /calls/:callId live
    const orig = await fetch(`${baseUrl}/api/v1/telephony/calls/originate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer agent-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ contactRefId: 'c1', dialerMode: 'manual_call', recordingEnabled: false }),
    });
    assert.equal(orig.status, 201);
    const { callId, channelId } = (await orig.json()) as { callId: string; channelId: string };

    await server.stasisLoop.handleEvent({
      type: 'StasisStart',
      timestamp: 't1',
      channel: {
        id: channelId,
        channelvars: { CRMOS_CALL_ID: callId, CRMOS_ORG_ID: 'org_a', CRMOS_AGENT_ID: 'uid_a' },
      },
    });
    await server.stasisLoop.handleEvent({
      type: 'ChannelStateChange',
      timestamp: 't2',
      channel: { id: channelId, state: 'Ringing' },
    });

    const ringingStatus = (await (
      await fetch(`${baseUrl}/api/v1/telephony/calls/${callId}`, {
        headers: { Authorization: 'Bearer agent-a' },
      })
    ).json()) as { status: string };
    assert.equal(ringingStatus.status, 'ringing');

    await server.stasisLoop.handleEvent({
      type: 'ChannelDestroyed',
      timestamp: 't3',
      cause: 17,
      channel: { id: channelId },
    });

    const busyStatus = (await (
      await fetch(`${baseUrl}/api/v1/telephony/calls/${callId}`, {
        headers: { Authorization: 'Bearer agent-a' },
      })
    ).json()) as { status: string; endedAt?: string };
    assert.equal(busyStatus.status, 'busy');
    assert.ok(busyStatus.endedAt);
  } finally {
    process.env.TELEPHONY_ENABLED = prevEnabled;
    process.env.LIVE_PSTN_ENABLED = prevLive;
    process.env.TURN_SERVER_URL = prevTurnUrl;
    process.env.TURN_SERVER_SECRET = prevTurnSecret;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});


