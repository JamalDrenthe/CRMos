# Production Readiness Report (Updated 11 December 2026)

**Actueel Oordeel Telefonie: `SOFTWARE READY / CLOUD & LIVE PSTN BLOCKED` (`NOT PRODUCTION READY` tot live verificatie)**
**Actueel Oordeel CRMos Webapp (`crmos.one`): `DEPLOYED & LOCALLY VERIFIED`**

## Splitsing: Code vs. Cloud vs. Werkelijke Telefonie

### 1. Software & IaC in Repository (`LOCALLY VERIFIED`)
- **Productie Runtime & Auth (`telephony/service`)**:
  - Fail-closed Firebase Admin ID-token verificatie voor `crmosone-dev` (`firebaseAuth.ts`) en server-side Firestore contactresolver met `org_id`-isolatie, E.164-normalisatie en DNC/consent-blokkade (`firebaseContactResolver.ts`).
  - Strenge CORS-validatie (`https://crmos.one`, `https://www.crmos.one`) + `OPTIONS` preflight op `/health`, `/ready` en `/api/v1/telephony/*`.
  - Ephemeral per-agent WebRTC PJSIP endpoint-provisioning via Asterisk ARI in-memory Sorcery (`POST /api/v1/telephony/sip/session` + `sorcery.conf`) en RFC 5389 Coturn HMAC-SHA1 TURN-credentials.
  - Volledige ARI Stasis event-loop (`stasisLoop.ts`) gekoppeld aan persistente WebRTC `agent-session` channels, `activeCalls` status-synchronisatie, automatische Power Dialer-pauze bij WebRTC-disconnect en de duurzame opname-intake (`recordingIntake.ts` / `firebaseRecordingQueue.ts` uit PR #36).
- **Frontend (`src/`)**:
  - Singleton `SIP.js` WebRTC softphone (`sipSoftphone.ts`) met iOS/Safari audio-unlock, Mute/Hold/DTMF, headset-registratie en automatische remote-hangup status-polling in `AgentWorkspace.tsx`.
  - Volledige Power Dialer-bediening en gevalideerde CSV-import met duplicaatfiltering en voorbeeldbestand in `CallListsPage.tsx`.
- **Docker, Caddy, Asterisk & Terraform (`telephony/docker`, `telephony/asterisk`, `infrastructure/gcp`)**:
  - `tls_insecure_skip_verify` verwijderd uit `Caddyfile`; vervangen door `tls_server_name sip.crmos.one` + `tls_trusted_ca_certs /etc/asterisk/certs/fullchain.pem`.
  - Atomische Let's Encrypt certificaatsynchronisatie + SAN/expiry-check + zero-downtime Asterisk reload toegevoegd (`telephony/docker/sync-tls-certs.sh`).
  - Veilige Asterisk template-renderer toegevoegd (`telephony/asterisk/entrypoint-render.sh`) die `${EXTEN}` / `${CALLERID(num)}` behoudt en IP-ACL modus zonder lege auth-sectie rendert.
  - Asterisk WSS (`8089`) en ARI (`8088`) strikt gebonden aan `127.0.0.1`; Twilio signaling CIDRs in zowel `pjsip.conf` als Terraform `variables.tf` aangescherpt naar de 8 officiële `/30` ranges; `--plan-existing-state` uit PR #35 geïntegreerd.

### 2. Cloud & Externe Integraties (`BLOCKED` op geauthenticeerde sessie + expliciet akkoord)
- **Fase 1 (GCP Terraform Plan)**: Uitvoeren van `prepare-production-plan.sh --plan-existing-state` tegen `crmos-telephony-prod` (`576471770172`) en `gs://crmos-telephony-tfstate-prod`, gevolgd door go/no-go voor kosten en VM.
- **Fase 3 (VM Provisioning & Private Commissioning)**: Na akkoord `terraform apply` voor `crmos-telephony-prod-01` (`e2-standard-2`, `europe-west4-a`), Secret Manager secrets vullen, en eerst `commission-private-ari.sh` zonder publieke poorten verifiëren.
- **Fase 4 (Cloudflare DNS, Firebase Storage Rules & Twilio Elastic SIP Trunk)**:
  - `storage.rules` deployen naar `crmosone-dev` + cross-project Storage IAM voor de recording worker.
  - Cloudflare DNS-records aanmaken naar het statische GCP IPv4-adres (`telephony.crmos.one`, `sip.crmos.one`, `trunk.crmos.one` op **DNS Only**, optioneel `turn.crmos.one` op **DNS Only**).
  - Twilio Elastic SIP Trunk (EU Frankfurt/Dublin) + geverifieerd NL Caller ID koppelen (geen Programmable Voice, geen Twilio Recording).

### 3. Live PSTN & Productie-acceptatie (`NOT VERIFIED` tot Fase 5)
- Tweerichtings WebRTC-audio via headset, 1 NL mobiel + 1 NL vast testgesprek, 3 opeenvolgende Power Dialer-testleads, private opname + playback in `/contact-center/recordings`, Twilio EER-tariefverificatie (`$0,0201/min` mobiel / `$0,0139/min` vast) en snapshot-restoretest blijven verplicht vóór vrijgave naar `PRODUCTION READY`.
