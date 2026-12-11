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
