# Cloudflare DNS & Subdomeinen (`crmos.one`)

Bestaande Cloudflare Pages frontend (`crmos.one`) blijft ongewijzigd. Voeg na `terraform apply` uitsluitend onderstaande A-records toe gericht op het statische GCP IPv4-adres (`output.static_external_ip`):

| Subdomein | Type | Cloudflare Proxy | Functie |
|---|---|---|---|
| `telephony.crmos.one` | A | DNS Only (of Proxied na WSS/timeout test) | Node.js Telephony API & events |
| `sip.crmos.one` | A | **DNS Only** (aanbevolen voor WSS SIP) | Browser SIP.js over WSS |
| `trunk.crmos.one` | A | **DNS Only (verplicht)** | Twilio Elastic SIP TLS (5061) & RTP |
| `turn.crmos.one` | A | **DNS Only (verplicht)** | Optionele Coturn STUN/TURN |

**Belangrijk:** Cloudflare HTTP proxy ondersteunt geen SIP (5061) of UDP RTP/TURN; zet `trunk` en `turn` altijd op **DNS Only**.
