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

test('RecordingPipelineWorker retains local file on upload failure and deletes only after verified upload', async () => {
  const tmpFile = path.join(os.tmpdir(), `crmos-rec-${Date.now()}.wav`);
  await fs.writeFile(tmpFile, Buffer.from('RIFF....WAVEfmt '));

  const failingWorker = new RecordingPipelineWorker({
    async uploadPrivateRecording() {
      return { verified: false };
    },
  });
  const failed = await failingWorker.processJob({
    recordingId: 'rec_1',
    organizationId: 'org_test',
    callId: 'call_1',
    localFilePath: tmpFile,
    attempts: 0,
    maxAttempts: 3,
    status: 'queued',
  });
  assert.equal(failed.status, 'queued');
  // File must still exist on disk
  await fs.access(tmpFile);

  const okWorker = new RecordingPipelineWorker({
    async uploadPrivateRecording() {
      return { verified: true };
    },
  });
  const succeeded = await okWorker.processJob(failed);
  assert.equal(succeeded.status, 'uploaded');
  assert.ok(succeeded.sha256);
  await assert.rejects(() => fs.access(tmpFile));
});
