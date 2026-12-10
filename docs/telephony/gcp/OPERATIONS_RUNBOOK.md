# Operations Runbook — CRMos Telephony (GCE)

## 1. Veilige SSH-toegang (Alleen via IAP)
```bash
gcloud compute ssh crmos-telephony-prod-01 \
  --zone=europe-west4-a \
  --tunnel-through-iap
```

## 2. Graceful Drain & Service Update (zonder gesprekken af te breken)
```bash
curl -X POST http://127.0.0.1:8090/api/v1/telephony/admin/drain
# Wacht tot actieve Asterisk channels == 0:
docker exec crmos-asterisk asterisk -rx "core show channels count"
docker compose -f /opt/crmos/telephony/docker/docker-compose.yml pull telephony-api
docker compose -f /opt/crmos/telephony/docker/docker-compose.yml up -d telephony-api
```

## 3. Rollback Procedure
Zet `IMAGE_TAG` terug naar de vorige immutable Git SHA uit Artifact Registry en draai `docker compose up -d telephony-api`.

## 4. Noodstop bij Budget- of Fraudeverdenking
1. Schakel `LIVE_PSTN_ENABLED=false` in Secret Manager / tmpfs env of roep `/api/v1/telephony/admin/drain` aan.
2. Controleer Twilio Geo Permissions en Asterisk `/var/log/asterisk/security`.
