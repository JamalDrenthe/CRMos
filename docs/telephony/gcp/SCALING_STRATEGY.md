# Scaling Strategy

- **Niveau 1 — Initial Production:** 1x `e2-standard-2` (2 vCPU, 8 GB RAM) met Docker Compose.
- **Niveau 2 — Vertical Scaling:** Upgrade naar `e2-standard-4` (4 vCPU, 16 GB RAM) wanneer CPU/transcoding of recording belasting structureel boven 65% komt.
- **Niveau 3 — Dedicated Services:** Ontkoppel Recording Worker, AI Whisper/Faster-Whisper (Cloud Run Jobs / aparte worker zonder GPU tenzij goedgekeurd) en Coturn van de Asterisk VM.
- **Niveau 4 — Horizontal Scaling:** Meerdere Asterisk nodes met Kamailio/OpenSIPS SIP proxy, agent session affinity en regionale redundantie. **Let op:** gebruik nooit een reguliere HTTP loadbalancer voor SIP/RTP; actieve gesprekken migreren niet automatisch tussen Asterisk nodes.
