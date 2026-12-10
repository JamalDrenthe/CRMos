# Cloud Logging & Audit Trail

De Node.js Telephony Service (`telephony/service/src/server.ts`) schrijft gestructureerde JSON logs naar `stdout` (automatisch opgepikt door Google Cloud Ops Agent):
- `severity`, `timestamp`, `service`, `event`, `organizationId`, `agentId`, `destinationMasked`, `allowed`, `reason`.
- **PII & Secret Masking:** Telefoonnummers worden gemaskeerd via `maskPhoneNumber()` (`+316****678`). Wachtwoorden, tokens, SIP credentials en audio komen nooit in logs terecht.
- **Asterisk Security Logs:** `telephony/asterisk/config/logger.conf` schrijft `security`-events naar `/var/log/asterisk/security` voor brute-force en SIP-aanval detectie.
