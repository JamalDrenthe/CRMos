# Firebase Admin runtime for telephony

`telephony/service/Dockerfile` runs the real `dist/server.js` entrypoint with
`NODE_ENV=production`. Docker Compose also sets this explicitly. The production
entrypoint requires `FIREBASE_PROJECT_ID=crmosone-dev` and refuses Firebase Auth
and Firestore emulator environment variables. Do not copy the development
environment template into deployment unchanged.

## Production prerequisites (not applied by this change)

- Use Application Default Credentials via the attached Compute Engine runtime
  service account, not a downloaded service-account key.
- In the existing Firebase project, grant that runtime identity only the required
  Firebase Authentication user-read permission (revocation and disablement check)
  and Firestore document reads (profile and add-ons). No Firestore writer,
  Firebase Admin, project owner or editor role is needed for this slice. Inspect
  the IAM policy and verify permissions with the real identity before rollout.
  The project hosting Compute Engine does not grant these cross-project rights.
- Verify that Identity Toolkit and Firestore access works for the runtime and
  that an authorized agent has an approved CRMos profile with its actual
  `org_id` and a supported role. The app uses existing `users/{uid}` and
  `account_addons/{uid}_auto_call` / `account_addons/{uid}_recording` documents.
- Global drain is not granted by regular CRMos `admin`, email address or profile
  flags. It requires the Firebase custom claim `telephony_platform_admin: true`,
  assigned only through an authorized administrative procedure. If removed,
  revoke existing sessions as part of the role removal.

## Verified behavior vs. remaining work

The service uses Firebase Admin ID-token verification with revocation checking.
It requires a verified email, a valid tenant organization in the stored profile
and a supported role. The existing active `auto_call` add-on grants the
automated calling entitlement (also accepted for manual calls by existing
server policy). Recording entitlement requires both protected add-ons active.
Requests fail closed when token verification or any required read fails.

The contact resolver is intentionally still fail-closed. CRM contact documents
and request payloads must not be used as evidence of server-approved calling.
Before enabling calls, implement a trusted, tenant-scoped dialing target and
compliance source, then verify its authorized ingestion and number masking.
This change does not add actual calling, a readiness probe for Firebase access,
recording uploads, playback, new Firebase rules or any IAM change.

Post-deployment acceptance: use an authorized test account to check an actual
Firebase browser ID token, active tenant profile and active add-ons against the
deployed service. Confirm revocation and wrong-project tokens are rejected,
missing IAM does not grant access, and no credentials are returned or logged.
A passing local fixture test or a healthy container does not establish
cross-project connectivity or live telephony.
