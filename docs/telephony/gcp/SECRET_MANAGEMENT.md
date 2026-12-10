# Secret Management (Google Secret Manager)

Terraform (`modules/secrets/main.tf`) maakt alleen de lege secret-containers aan in `europe-west4`, zonder waarden in Terraform state:
- `crmos-twilio-account-sid-<env>`
- `crmos-twilio-api-key-<env>`
- `crmos-twilio-api-secret-<env>`
- `crmos-twilio-sip-username-<env>`
- `crmos-twilio-sip-password-<env>`
- `crmos-asterisk-ari-password-<env>`
- `crmos-turn-secret-<env>`
- `crmos-telephony-signing-secret-<env>`
- `crmos-cloudflare-dns-token-<env>`

## Waarden toevoegen buiten Terraform
```bash
printf '%s' 'SECRET_VALUE' | gcloud secrets versions add crmos-asterisk-ari-password-production --data-file=-
```

Op de VM laadt `infrastructure/gcp/scripts/fetch-secrets-to-tmpfs.sh` de actuele versies in RAM-backed `/run/crmos-secrets/telephony.env` (`chmod 600`).
