# OmeGo verification — 18 December 2026

Source provenance and MIT attribution are in THIRD_PARTY_NOTICES.md and LICENSE.
Original clone metadata is retained in ignored local `artifacts/upstream-git-backup/`;
the active repository has fresh OmeGo history. The clean export excludes Git metadata.

- `npm run setup` passed using the API/UI frozen Bun lockfiles.
- `npm run check` passed: API TypeScript, UI ESLint, UI TypeScript, and Vite 7.3.8
  production build (2,684 modules transformed).
- `npm test` passed all nine integration tests:
  1. Socket.IO matchmaking, messaging, SDP/ICE, Cancel/Next/disconnect, nickname
     reclamation, same-device replacement, and partner-only signaling.
  2. Two isolated Chrome contexts exchange real WebRTC video with simulated media;
     Next replaces remote streams, Leave stops all acquired tracks, and the
     remaining participant can cancel automatic search. No external page requests
     or uncaught page errors.
  3. Camera denial displays an error and allows return to landing.
  4–5. Unauthorized origins are rejected for polling and WebSocket.
  6. Malformed signaling/messages are neither forwarded nor allowed to crash API.
  7. Excess incoming events disconnect the offending client.
  8. Production refuses missing origins, rejects unauthorized/missing WebSocket
     origins, accepts the configured HTTPS origin, and omits nickname logs.
  9. Malformed SDP from a matched peer cannot crash the browser.
- Root, API and UI live vulnerability audits report zero known vulnerabilities.
- Credential-pattern scans found no matches in source/local env or 72 historical
  file blobs. See AUDIT.md for scan limits and ownership inventory.
- Clean source export excludes Git metadata, real env, private keys, dependencies,
  builds, and test artifacts; retains safe env examples and legal notices.
- `git diff --check` passed.

The local baseline used synthetic cameras/microphones on one computer.
Physical media quality, external NAT traversal, nginx/systemd, and load were not
tested. HTTPS hosting was subsequently deployed and checked as recorded below.

Run `npm run dev` and open http://localhost:5173. See README.md for architecture,
DEPLOYMENT.md for hosting/fresh-repository instructions, and AUDIT.md for findings.

## Split-hosting preparation

Added Render Free single-instance configuration and Vercel UI-only build settings.
The nine local regression tests and full check command still pass. Vercel-mode
build verification rejects missing backend configuration and succeeds with an
explicit HTTPS backend origin. The Render Blueprint and the configured Vercel
fields were validated against the providers' published schema definitions.

## Completed hosted deployment

- Vercel production: https://omego-realtime-video-chat.vercel.app.
- Render backend: https://omego-api.onrender.com, Free plan, Singapore, one process.
- Frontend build uses the Render HTTPS origin; backend allows the exact Vercel
  production origin. No wildcard browser origin is enabled.
- Both hosted Playwright checks passed: HTTPS health, authorized/unauthorized
  Socket.IO polling and WebSocket handshakes; and two real Chrome contexts
  receiving moving video and live audio tracks, fresh remote streams after Next,
  Leave, and Cancel without uncaught page errors.
- The browser test uses simulated cameras/microphones, not physical devices.
- Screenshot evidence is saved locally at `artifacts/omego-hosted-video-test.png`
  and is intentionally ignored by Git.
- `tests/hosted.spec.ts` runs only when `OMEGO_BASE_URL` is set. The ordinary
  `npm test` continues selecting twelve local tests including blocked ICE and autoplay recovery, simultaneous ICE restarts, simulated video stalls and congestion.

Local ICE configuration remains empty. Vercel uses Cloudflare and Twilio STUN; no TURN relay or credentials were added. Render
Free idle wake-up delays and in-memory session resets remain expected behavior.
