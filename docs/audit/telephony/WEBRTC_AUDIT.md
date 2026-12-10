# Browser Softphone & WebRTC Audit

**Status: `MOCK ONLY` / `FAILED` (P0 Blocker)**
- `sip.js` is niet geïnstalleerd in `package.json`.
- `AgentWorkspace.tsx` gebruikt nog `tel:` + gesimuleerde timer; geen echte WebRTC audio, mute/hold/DTMF/transfer of route-persistente softphone.
