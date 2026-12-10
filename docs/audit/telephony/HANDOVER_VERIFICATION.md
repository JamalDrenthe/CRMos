# CRMos telephony delivery evidence

This is incremental evidence for the existing requirements matrix. Software,
deployment and live verification are distinct. A green local test or CI run
does not indicate a successful deployment or a completed phone call.

| Requirement | Software | Local evidence | Production / live |
| --- | --- | --- | --- |
| RECORDING-001: normalize a finalized Asterisk PCM WAV for browser playback | Implemented in `RecordingPipelineWorker` | `cd telephony/service && npm test`; real FFmpeg, synthetic WAV only | Not deployed; real telephony audio unverified |
| RECORDING-001: upload privately and verify before removing the source | Worker enforces the verification result; real Storage adapter and queue are open | Local uploader fixture checks AAC container and checksum, then confirms retention on failure | No Cloud Storage writes or actual uploads tested |
| RECORDING-001: enqueue only after Asterisk finalizes the file | Open | No ARI recording event or persistent lease tested here | Not deployed |
| RECORDING-002: authorized playback | Open | No player or signed-URL verification in this change | Not deployed |

The worker hashes the transcoded data, not the source WAV. An upload adapter
must write to a private object, verify the expected bytes and use collision-safe
idempotency. An eventual queue must enforce one processing lease per recording
and use a trusted, access-restricted spool. A failed transcode or unverified
upload retains the original recording. Temporary encodes are removed.
