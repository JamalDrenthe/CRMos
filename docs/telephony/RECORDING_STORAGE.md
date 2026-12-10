# Private recording storage adapter

**Status: implemented and locally verified with fixture audio and injected
storage streams. Not deployed.** There is no live recording queue, no playback
route, no production storage enablement and no real Cloud Storage test here.
The existing Compose worker command is not an active consumer. Do not treat
it as proof that an Asterisk recording is uploaded.

`createProductionRecordingWorker()` in
`telephony/service/src/recordings/firebaseRecordingStorage.ts` builds the
existing FFmpeg `RecordingPipelineWorker` with a Firebase Admin / Cloud Storage
adapter. An authorized queue runner can call this factory in a future change.

## Configuration and prerequisites

- Supply the existing Firebase project (`FIREBASE_PROJECT_ID=crmosone-dev`),
  its explicitly selected existing private bucket name (`RECORDING_STORAGE_BUCKET`),
  and an absolute dedicated Asterisk WAV spool path (`RECORDING_SPOOL_DIR`).
  Use the attached Google Cloud runtime identity through Application Default
  Credentials, not a local service-account key. The adapter creates no bucket
  and rejects storage emulators.
- The factory reads metadata on this bucket only. It refuses to start without
  uniform bucket-level access and explicitly enforced public access prevention.
  Verify the bucket's IAM policy, retention, access and rules separately before
  deployment; those are not modified by the factory.
- Grant the recording runtime only bucket metadata read
  (`storage.buckets.get` on this bucket), and object create and get
  (`storage.objects.create`, `storage.objects.get`) scoped to
  `private/recordings/` in this bucket. Do not grant listing, modification,
  deletion, object ACL changes or signing authority to the uploader.
- Verify worker access to the authorized Google service endpoints and the ADC
  metadata service from its network. The current isolated Compose network
  alone does not establish that egress. Confirm least-privilege rights and
  private availability using authorized test media before enabling the queue.
- Use only a trusted finalized-recording event and one persisted lease per job.
  Tie the tenant, call and recording identifiers to authorized server-side
  records. Do not accept client-supplied spool paths or target object names.
  The production factory publishes verified catalog metadata before cleanup:
  see [recording playback](./RECORDING_PLAYBACK.md) for the separate Firestore
  catalog write and exact-document read permissions. No client access is needed.

## Integrity and retries

The adapter creates canonical `private/recordings/{org}/{call}/{recording}.m4a`
objects with `ifGenerationMatch: 0`, no object ACL manipulation and no download
token or signed URL. On a GCS precondition conflict it never overwrites; it
checks whether the existing object is already the correct output. It verifies
exact object metadata (including organization, call, recording and digest),
checks size, then streams only the exact identified generation and independently
checks the uploaded bytes' SHA-256 and length. Metadata alone does not prove a
successful upload. A mismatch or read failure retains the original local audio.
The successful worker result includes the stored generation for future
generation-qualified playback. Scope any future playback endpoint to its own
authorized tenant and call; do not make objects public.

Because existing recordings are never overwritten, a retry that produces
different encoded bytes (for example after an FFmpeg version change) remains a
collision and retains the WAV for controlled reconciliation. This adapter does
not clean GCS objects. Bucket lifecycle/retention and spool crash recovery need
their own authorized implementation.
