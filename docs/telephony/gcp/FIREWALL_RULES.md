# Firewall Architecture (Default Deny)

Geconfigureerd in `infrastructure/gcp/terraform/modules/firewall/main.tf`:

| Regel | Poort/Protocol | Bron | Doel |
|---|---|---|---|
| `deny-all-ingress` | All | `0.0.0.0/0` (priority 65534) | Default deny + logging |
| `allow-iap-ssh` | `22/tcp` | `35.235.240.0/20` (Google IAP) | Beveiligde SSH (nooit publiek) |
| `allow-https-wss` | `443, 80/tcp` | `0.0.0.0/0` | HTTPS API & WSS achter Caddy |
| `allow-twilio-sip-tls` | `5061/tcp` | Officiële Twilio EU/Global CIDRs | SIP TLS Trunk |
| `allow-rtp-srtp` | `10000-20000/udp` | `0.0.0.0/0` | WebRTC + PSTN SRTP media |
| `allow-coturn` (optioneel) | `3478/udp,tcp`, `5349/tcp`, `49152-49352/udp` | `0.0.0.0/0` | Alleen indien `enable_coturn_firewall=true` |

**Nooit publiek:** `8088` (Asterisk ARI), `8089` (interne WSS), `5038` (AMI), `8090` (interne Node.js API).
Valideer Twilio IP-ranges periodiek tegen https://www.twilio.com/docs/sip-trunking/ip-addresses.
