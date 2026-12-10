import { setTimeout as sleep } from 'node:timers/promises';
import { createProductionRecordingQueue } from './firebaseRecordingQueue.js';
import { createProductionRecordingWorker } from './firebaseRecordingStorage.js';
import { consumeOneRecording } from './recordingQueue.js';

function recordEvent(event: string) {
  // Health events only: no recording IDs, queue paths, authorization or audio.
  process.stdout.write(JSON.stringify({ service: 'crmos-recording-worker', event, at: new Date().toISOString() }) + '\n');
}

async function start() {
  if (process.env.NODE_ENV !== 'production' || process.env.RECORDING_WORKER_ENABLED !== 'true'
    || process.env.RECORDING_ENABLED !== 'true') {
    recordEvent('worker_disabled');
    return;
  }
  if (process.env.RECORDING_SPOOL_DIR !== '/var/spool/asterisk/recording') {
    throw new Error('Expected the dedicated ARI recording spool.');
  }
  const spool = process.env.RECORDING_SPOOL_DIR;
  const shutdown = new AbortController();
  process.once('SIGTERM', () => shutdown.abort());
  process.once('SIGINT', () => shutdown.abort());
  const worker = await createProductionRecordingWorker();
  const queue = createProductionRecordingQueue();
  recordEvent('worker_started');
  while (!shutdown.signal.aborted) {
    try {
      if (await consumeOneRecording(queue, (job, ack) => worker.processJob(job, ack), spool, recordEvent)) continue;
      await sleep(3500, undefined, { signal: shutdown.signal });
    } catch {
      if (shutdown.signal.aborted) break;
      recordEvent('worker_iteration_failed');
      await sleep(10_000, undefined, { signal: shutdown.signal }).catch(() => undefined);
    }
  }
  recordEvent('worker_stopped');
}

try {
  await start();
} catch {
  recordEvent('worker_configuration_failed');
  process.exitCode = 1;
}
