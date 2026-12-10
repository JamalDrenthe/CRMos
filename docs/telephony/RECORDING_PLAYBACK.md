# CRMos Opnames en geautoriseerde playback

The CRMos route `/contact-center/recordings` reads only verified
`uploaded` metadata and uses existing Firebase Auth. The API derives the
organization and UID from the verified principal, never from UI input. An
organization admin can read their own organization's recordings. Other
profiles, including users with global telephony operations privileges, can
read only their own recordings within their organization's scope.

Each listing is a maximum of 50 results. The continuation cursor carries the
last timestamp and document ID, is validated on every request, and cannot
change scope. Only recording ID, recorded date, duration, and call direction
are returned. The browser requests one audio file when the user clicks
**Luisteren**, plays a local in-memory audio URL, and discards it immediately
on account/tenant change or replacement. The API verifies the canonical
recording key, exact GCS generation, size and trusted metadata before streaming
at most 32 MB. Call numbers, bucket paths, tokens and signed/public URLs are
not returned. Browser origins are restricted to the CRMos domain and its
www host. Responses are marked no-store.

## Catalog contract

Document path:
`telephony_recording_catalog/{organizationId}/private_recording_entries/{recordingId}`.
Use the following fields from the trusted, server-side recording workflow:

- `organizationId`, `agentUid`, `callId`: tenant, authorized handling agent,
  and call identifiers. Use slash-free opaque ID segments.
- `recordedAtMs`, `durationSeconds`, `direction`: actual start time (UTC
  epoch milliseconds), actual duration (whole seconds) and `inbound` /
  `outbound`.
- `status: "uploaded"`, `storageGeneration`, `size`, `sha256`: publish
  only after verified GCS upload; the generation is the exact decimal string.
  Storage object naming and metadata match the private uploader.

The production worker factory connects the upload pipeline to the catalog
writer. The worker verifies the GCS generation, creates the immutable catalog
entry, and only then removes the local WAV. An identical prior create allows
safe retry; conflicting metadata never overwrites an entry. Failure to publish
retains the source audio. The writer needs create and exact-document read for
retry, not update/delete. A trusted finalized event/lease still has to call
the worker with the actual agent, call time, direction and duration.

Browser Firestore clients can neither read nor write this collection or the
legacy `telephony_recordings` collection. The new compound collection index
supports same-agent scans; the second sort key is the document ID. Grant the
playback runtime only required Firestore reads, bucket metadata read on the
existing bucket, and object get limited to the recording prefix. Use ADC,
explicit existing bucket config, uniform bucket level access, and enforced
public access prevention. Do not grant the playback identity write/delete,
object listing or signing privileges.

## Release boundaries

`RECORDING_PLAYBACK_ENABLED` defaults to false. A disabled or incorrectly
configured API returns unavailable, never a fake list or fake calls. A
configured catalog with no authorized recordings is a separate empty state.
No queue consumer is started by this feature and no production recordings,
bucket, index, rules or IAM were changed for this patch. Verify the trusted
producer and Firebase rules/index deployment before enabling playback.
Verify the actual Caddy/browser path, microphone call lifecycle, one genuinely
authorized recording, account scoping and playback through CRMos in a separately
approved environment.
