import test from 'node:test';
import assert from 'node:assert/strict';
import { AriStasisEventLoop, type FinalizedAriRecording } from './stasisLoop.js';
import type { AsteriskAriClient } from './ariClient.js';

test('AriStasisEventLoop deduplicates events, bridges legs, gates recording on consent, and triggers hangup', async () => {
  const ariOps: string[] = [];
  const fakeAri = {
    createMixingBridge: async (id: string) => {
      ariOps.push(`bridge:${id}`);
      return { id };
    },
    addChannelToBridge: async (bridgeId: string, ch: string) => {
      ariOps.push(`add:${bridgeId}:${ch}`);
    },
    startBridgeRecording: async (bridgeId: string, name: string) => {
      ariOps.push(`record:${bridgeId}:${name}`);
    },
    hangupChannel: async (ch: string) => {
      ariOps.push(`hangup:${ch}`);
    },
  } as unknown as AsteriskAriClient;

  const finalized: FinalizedAriRecording[] = [];
  const loop = new AriStasisEventLoop({
    ariClient: fakeAri,
    onRecordingFinalized: (rec) => finalized.push(rec),
  });

  // 1. Agent + customer StasisStart (consent verified + recording enabled)
  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: '2026-12-10T10:00:00Z',
    channel: {
      id: 'ch_agent_1',
      channelvars: {
        CRMOS_CALL_ID: 'call_1',
        CRMOS_ORG_ID: 'org_a',
        CRMOS_AGENT_ID: 'agent_1',
        CRMOS_LEG: 'agent',
        CRMOS_RECORDING_ENABLED: '1',
        CRMOS_CONSENT_VERIFIED: '1',
      },
    },
  });

  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: '2026-12-10T10:00:01Z',
    channel: {
      id: 'ch_cust_1',
      channelvars: {
        CRMOS_CALL_ID: 'call_1',
        CRMOS_ORG_ID: 'org_a',
        CRMOS_AGENT_ID: 'agent_1',
        CRMOS_RECORDING_ENABLED: '1',
        CRMOS_CONSENT_VERIFIED: '1',
      },
    },
  });

  // Duplicate event should be ignored
  await loop.handleEvent({
    type: 'ChannelStateChange',
    timestamp: '2026-12-10T10:00:02Z',
    channel: { id: 'ch_cust_1', state: 'Ringing' },
  });
  await loop.handleEvent({
    type: 'ChannelStateChange',
    timestamp: '2026-12-10T10:00:02Z',
    channel: { id: 'ch_cust_1', state: 'Ringing' },
  });
  assert.equal(loop.getTrack('call_1')?.status, 'ringing');

  // 2. Customer answers -> bridge created + recording started
  await loop.handleEvent({
    type: 'ChannelStateChange',
    timestamp: '2026-12-10T10:00:05Z',
    channel: { id: 'ch_cust_1', state: 'Up' },
  });
  assert.equal(loop.getTrack('call_1')?.status, 'answered');
  assert.ok(ariOps.includes('bridge:br_call_1'));
  assert.ok(ariOps.includes('record:br_call_1:rec_org_a_call_1'));

  // 3. Customer hangs up -> peer leg hung up
  await loop.handleEvent({
    type: 'ChannelDestroyed',
    timestamp: '2026-12-10T10:00:25Z',
    cause: 16,
    channel: { id: 'ch_cust_1' },
  });
  assert.equal(loop.getTrack('call_1')?.status, 'completed');
  assert.ok(ariOps.includes('hangup:ch_agent_1'));

  // 4. RecordingFinished -> callback invoked
  await loop.handleEvent({
    type: 'RecordingFinished',
    timestamp: '2026-12-10T10:00:26Z',
    recording: { name: 'rec_org_a_call_1', format: 'wav', duration: 20 },
  });
  assert.equal(finalized.length, 1);
  assert.equal(finalized[0]?.organizationId, 'org_a');
});

test('AriStasisEventLoop NEVER starts recording when consent is missing', async () => {
  let recorded = false;
  const fakeAri = {
    createMixingBridge: async (id: string) => ({ id }),
    addChannelToBridge: async () => {},
    startBridgeRecording: async () => {
      recorded = true;
    },
    hangupChannel: async () => {},
  } as unknown as AsteriskAriClient;

  const loop = new AriStasisEventLoop({ ariClient: fakeAri });
  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: 't1',
    channel: {
      id: 'ch_a',
      channelvars: {
        CRMOS_CALL_ID: 'call_noconsent',
        CRMOS_ORG_ID: 'org_a',
        CRMOS_AGENT_ID: 'agent_1',
        CRMOS_LEG: 'agent',
        CRMOS_RECORDING_ENABLED: '1',
        CRMOS_CONSENT_VERIFIED: '0',
      },
    },
  });
  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: 't2',
    channel: {
      id: 'ch_c',
      channelvars: {
        CRMOS_CALL_ID: 'call_noconsent',
        CRMOS_ORG_ID: 'org_a',
        CRMOS_AGENT_ID: 'agent_1',
        CRMOS_RECORDING_ENABLED: '1',
        CRMOS_CONSENT_VERIFIED: '0',
      },
    },
  });
  await loop.handleEvent({
    type: 'ChannelStateChange',
    timestamp: 't3',
    channel: { id: 'ch_c', state: 'Up' },
  });

  assert.equal(recorded, false);
});

test('AriStasisEventLoop bridges persistent WebRTC agent-session, integrates RecordingIntake, and pauses Power Dialer on WebRTC disconnect', async () => {
  const { createRecordingIntake } = await import('../recordings/recordingIntake.js');
  const { TelephonyCostProtectionEngine } = await import('../cost/costProtectionEngine.js');
  const { PowerDialerEngine } = await import('../dialer/powerDialer.js');

  const costEngine = new TelephonyCostProtectionEngine();
  const powerDialer = new PowerDialerEngine(costEngine);
  powerDialer.startSession('agent_1', 'org_a', 'camp_1', 10);

  const savedIntents: string[] = [];
  const finalizedRecordings: string[] = [];
  const bridgedChannels: string[] = [];
  const hungUpChannels: string[] = [];

  const fakeAri = {
    createMixingBridge: async (id: string) => ({ id }),
    addChannelToBridge: async (_b: string, ch: string) => {
      bridgedChannels.push(ch);
    },
    startBridgeRecording: async (_b: string, recId: string) => {
      savedIntents.push(`ari_started:${recId}`);
    },
    hangupChannel: async (ch: string) => {
      hungUpChannels.push(ch);
    },
  } as unknown as AsteriskAriClient;

  const intake = createRecordingIntake(
    {
      saveIntent: async (intent) => {
        savedIntents.push(`intent_saved:${intent.recordingId}`);
      },
      finalize: async (ev) => {
        finalizedRecordings.push(ev.recordingId);
        return 'queued';
      },
    },
    { enabled: true, ariApp: 'crmos-contact-center' },
    ({ bridgeId, recordingId }) => fakeAri.startBridgeRecording(bridgeId, recordingId)
  );

  const loop = new AriStasisEventLoop({
    ariClient: fakeAri,
    powerDialer,
    recordingIntake: intake,
  });

  loop.registerAgentEndpoint('ag_1234567890abcdef', 'org_a', 'agent_1');

  // 1. Agent connects persistent WebRTC session
  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: '2026-12-11T00:00:00.000Z',
    args: ['agent-session', 'ag_1234567890abcdef'],
    channel: { id: 'ch_webrtc_persistent' },
  });
  assert.equal(loop.getActiveAgentChannel('agent_1'), 'ch_webrtc_persistent');

  // 2. Outbound PSTN leg starts and answers -> bridges to persistent WebRTC channel + saves durable RecordingIntent BEFORE ARI record
  await loop.handleEvent({
    type: 'StasisStart',
    timestamp: '2026-12-11T00:00:01.000Z',
    channel: {
      id: 'ch_pstn_1',
      channelvars: {
        CRMOS_CALL_ID: 'call_persist_1',
        CRMOS_ORG_ID: 'org_a',
        CRMOS_AGENT_ID: 'agent_1',
        CRMOS_APPROVAL_ID: 'res_1',
        CRMOS_RECORDING_ENABLED: '1',
        CRMOS_CONSENT_VERIFIED: '1',
      },
    },
  });
  await loop.handleEvent({
    type: 'ChannelStateChange',
    timestamp: '2026-12-11T00:00:03.000Z',
    channel: { id: 'ch_pstn_1', state: 'Up' },
  });

  assert.deepEqual(bridgedChannels, ['ch_webrtc_persistent', 'ch_pstn_1']);
  assert.equal(savedIntents.length, 2);
  assert.match(savedIntents[0]!, /^intent_saved:rec_/);
  assert.match(savedIntents[1]!, /^ari_started:rec_/);
  const recId = savedIntents[0]!.slice('intent_saved:'.length);

  // 3. Customer hangs up -> persistent WebRTC channel is KEPT ALIVE for next Power Dialer call!
  await loop.handleEvent({
    type: 'ChannelDestroyed',
    timestamp: '2026-12-11T00:00:20.000Z',
    cause: 16,
    channel: { id: 'ch_pstn_1' },
  });
  assert.equal(hungUpChannels.includes('ch_webrtc_persistent'), false);

  // 4. RecordingFinished enqueues durable job
  await loop.handleEvent({
    type: 'RecordingFinished',
    application: 'crmos-contact-center',
    timestamp: '2026-12-11T00:00:21.000Z',
    recording: {
      name: recId,
      format: 'wav',
      state: 'done',
      target_uri: 'bridge:br_call_persist_1',
      duration: 15,
    },
  });
  assert.deepEqual(finalizedRecordings, [recId]);

  // 5. Agent closes browser -> persistent WebRTC channel drops -> Power Dialer auto-pauses!
  await loop.handleEvent({
    type: 'ChannelDestroyed',
    timestamp: '2026-12-11T00:00:30.000Z',
    cause: 16,
    channel: { id: 'ch_webrtc_persistent' },
  });
  assert.equal(powerDialer.getSession('agent_1')?.state, 'paused');
});

