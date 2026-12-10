# Performance Testing & Capacity Planning

**Status:** `NOT VERIFIED` (vereist gedeployde GCE instance `crmos-telephony-prod-01`).

## Testprotocol (Alleen synthetische SIPp endpoints — NOOIT ongecontroleerd op PSTN)
Test stapsgewijs `1`, `5`, `10`, `20`, `30`, `50` gelijktijdige gesprekken in gescheiden runs:
1. Opnames uit vs. opnames aan (MixMonitor WAV + FFmpeg worker)
2. Zonder vs. met Opus ↔ PCMA transcoding
3. Directe WebRTC ICE vs. Coturn TURN relay

## Stopcriteria & Meetwaarden
Stop de test en leg de veilige maximumcapaciteit vast zodra:
- CPU > 70% aanhoudend
- RAM > 80%
- RTP packet loss > 1% of jitter > 30 ms
- Call setup latency > 2000 ms of groeiende recording upload backlog
