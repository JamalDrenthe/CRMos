#!/usr/bin/env bash
# Read-only gate. A valid infra plan or isolated PBX process is not release acceptance.
set -euo pipefail

if [[ $# != 0 ]]; then
  printf '%s\n' 'Usage: verify-gce-telephony-release.sh' >&2
  exit 2
fi
printf '%s\n' \
  'CRMos production telephony release: BLOCKED' \
  'The opt-in GCE startup path only boots separately network-isolated Asterisk and telephony API processes.' \
  'Remaining release checks:' \
  '  - Test the digest-pinned image startup on the authorized VM; verify modules and config paths.' \
  '  - Render production configs from validated values and test read-only binds, permissions and TLS rotation.' \
  '  - Configure constrained runtime identities, Cloud Secret Manager and Firebase cross-project access.' \
  '  - Exercise ARI, WebRTC and worker networking on a verified release; do not infer them from process liveness.' \
  '  - Validate SIP ACLs and official provider edges, and keep all calling/recording flags off until approval.' \
  '  - Run the documented acceptance and recovery steps after separate infrastructure and external-call approvals.' >&2
exit 1
