# Durable ARI recording queue

Status: server-side interfaces, Firestore queue and gated consumer
implemented. Existing CRMos main did not have an authenticated Stasis event
subscriber or a complete call coordinator. This patch does not add either,
does not activate recording, and does not prove any live event or audio.

## Trusted intake and workflow

1. The future trusted call coordinator must apply the organization's actual
   recording policy, obtain valid call/agent/direction/bridge context and
   persist the approval evidence (not a browser checkbox). After approval only,
   call `createProductionRecordingIntake(ari).startAfterApproval(…)`. This creates
   a randomly named, immutable recording intent before starting the ARI bridge
   WAV capture. ARI cannot overwrite a recording with the same name.
2. Forward actual `RecordingFinished` events from that existing application’s
   future authenticated internal ARI/Stasis connection to `onAriEvent()`.
   Do not add a public endpoint or a competing WebSocket for the same Stasis app.
   The adapter requires completed WAV, the configured ARI app, exact expected
   bridge/name, positive bounded duration and valid times. ARI does not supply
   call ownership or consent; those come only from the registered intent.
   In one transaction Firestore marks the intent finalized and creates its
   single durable job. Exact duplicate events don't create another job.
3. The worker claims a job with a distinct lease token. That token and its
   current expiry must match for renew, retry or completion. It renews every
   30 seconds; an expired worker cannot complete a re-claimed job. A stalled
   attempt can duplicate computation, but upload and catalog creation are
   immutable/idempotent. Retry attempts are bounded; terminal failures retain
   the source audio. The worker verifies upload, commits catalog metadata and
   then atomically acknowledges durable completion **before** local WAV cleanup.
   An invalid or expired acknowledgement retains the spool file. If completion
   commits but local cleanup fails, the WAV is an orphan for controlled
   reconciliation, not a second upload.

Asterisk ARI's stored-file directory differs from the legacy MixMonitor
directory: mount `/var/spool/asterisk/recording` on Asterisk and the worker.
Legacy `/var/spool/asterisk/monitor` is separate and is not polled. The dedicated
worker never accepts a caller-supplied path; it derives the local WAV name from
the validated opaque ARI recording ID in the job. See the [Asterisk 20 event
models](https://docs.asterisk.org/Asterisk_20_Documentation/API_Documentation/Asterisk_REST_Interface/Asterisk_REST_Data_Models/)
and [ARI recording file documentation](https://docs.asterisk.org/Configuration/Interfaces/Asterisk-REST-Interface-ARI/Introduction-to-ARI-and-Media-Manipulation/ARI-and-Media-Part-1-Recording/).

## Deployment prerequisites / what remains blocked

- Keep `RECORDING_ENABLED=false`, `RECORDING_WORKER_ENABLED=false` and the
  `recording-worker` Compose profile off until authorization and integration
  checks are complete. Existing playback has its own flag and approval.
- Implement/review the trusted call coordinator, recording consent evidence
  and internal ARI/Stasis event subscriber and callback. Add a recovery path
  for missed events and unmatched intents (do not guess ownership from a WAV,
  directory scan, or browser). Verify the actual Asterisk 20 image emits the
  validated event fields and that a real finalized WAV is readable by the
  worker. Worker needs limited shared spool access; do not make recordings
  world-readable. Implement bounded operational recovery/retention.
- Grant required queue/catalog access to the authorized runtime identities via
  ADC in the existing Firebase project. Intake requires read/create intent and
  job and update intent, consumer requires query/read/update jobs and create/
  exact-read catalog, in addition to the documented private Storage permissions.
  Browser Firestore rules deny access to both queue collections. Do not treat
  Firebase rules as limiting Admin SDK IAM; verify actual runtime isolation.
- Verify the profile's outbound networking to ADC, Firestore and Storage; no
  worker ports are published. Confirm no secrets in logs. The queue is disabled
  by default and was never deployed against production by this change.

Local commands: normal telephony tests through `npm test` in
`telephony/service`; optional isolated Firebase emulator integration after
`npm run build` in `telephony/service`, using Firebase CLI `emulators:exec --only
firestore --project demo-crmos "node
telephony/service/integration/recording-queue.firestore.mjs"` from repository
root. The integration script refuses non-loopback emulator settings.
