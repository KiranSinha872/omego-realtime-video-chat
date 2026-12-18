# OmeGo independence and security audit

Audit date: 18 December 2026. Scope: first-party source and assets, all manifests
and lockfiles, local environment files, documentation, deployment/test scripts,
Git configuration, hooks, refs, reflogs, and 72 historical file blobs. Installed
packages were checked through their dependency graphs and live vulnerability
audits; this was not a line-by-line review of third-party dependency source.

## Ownership/reference inventory

| Area | Finding and final disposition |
| --- | --- |
| Product name | OmeGo in header, hero translations for all four languages, page title/description, footer, package descriptions and names. |
| Images and styling | Original favicon removed; local OmeGo SVG used. System fonts, local styles, and local assets; no remote asset host. |
| Product links and sharing | No original website/repository links in UI; root link is local; Share uses the current page origin. |
| Runtime endpoints | No previous-owner API, Socket.IO domain, analytics, hosted database, cloud account, or hardcoded credentials. |
| UI configuration | Production HTTPS API builds default to Cloudflare and Twilio STUN if no override is supplied. Same-origin Socket.IO by default; localhost Vite proxy for development/preview. `VITE_ICE_SERVERS=[]` makes no external STUN/TURN requests. |
| Local environment | API: HOST, PORT, CLIENT_ORIGINS. UI: VITE_API_URL and empty VITE_ICE_SERVERS. No account IDs or credentials found. Actual environment files are ignored. |
| Production configuration | New HTTPS-origin template, nginx reverse proxy/security headers/connection limits, and non-root systemd service. Reserved example domain must be replaced; no old deployment configuration retained. |
| Dependencies | Standard package-registry dependencies, with compatible security updates and refreshed Bun lockfiles. Runtime, UI framework, and signaling stack retained. No Git URL dependency, private registry, or owner-owned package dependency found. |
| Internal naming | Unused original footer credit copy removed; footer and language-label helper names now describe their OmeGo function. Generic references to a chat partner as a stranger remain ordinary feature language. |
| License | LICENSE and THIRD_PARTY_NOTICES.md intentionally retain original author, project name, source URL and MIT provenance. These are the only original identity references in current publishable first-party text. Third-party package licenses remain intact. |
| Git remotes/credentials | The active repository is configured only for `KiranSinha872/omego-realtime-video-chat`; no previous-owner remote or push URL. No active hooks, submodules, LFS endpoints, deployment keys, hosting tokens, or registry authentication files found in project files. |
| Historical records | Original commits/reflog contain old names, domains, author email and source URL. Those disconnected records are preserved in ignored local `artifacts/upstream-git-backup/`, outside the active fresh Git history, commits and source export. |
| Generated/local files | Dependencies, builds, test artifacts, private keys, local environment and editor/agent metadata excluded by ignore/export rules. Production build regenerated from OmeGo source. |

The configured third-party links that remain in documentation/notices point to
source attribution or vendor documentation. Package registry URLs and integrity
hashes in lockfiles are install-time dependency metadata. They do not route
calls, video, user identity, or signaling to a previous owner.

## Security changes

- Updated vulnerable locked Engine.IO, Socket.IO parser, ws, Vite and build-tool
  packages within the existing dependency ranges. Vite remains on version 7,
  React on version 19, and Socket.IO on version 4. Pinned the API type package
  instead of using `latest`; setup uses frozen lockfiles.
- Applied exact origin checks to polling and WebSocket handshakes. Production
  requires explicit HTTPS allowed origins and rejects missing Origin headers at
  the API; the supplied proxy fills absent polling origins from its public origin.
  Origin checks are not client authentication and can be spoofed outside a browser.
- Added runtime validation for signaling objects, SDP types/lengths, ICE fields,
  and text messages. Invalid input is ignored, not destructured unsafely. Partner
  identity always comes from server state, including Next and targeted signaling.
- Capped incoming packets and per-socket event traffic. Queue/partner state belongs
  to the server instance; disconnect frees names and notifies the partner.
- Browser catches malformed peer SDP, releases the failed connection, and returns
  to a usable state. Stale async offer/answer completion cannot emit for a closed
  peer connection. Existing camera/peer/timer cleanup is retained.
- Avoided public production nickname/socket logs; graceful SIGTERM cleanup added.
  New hosting templates keep the API on loopback and use HTTPS/security headers.
- No long-lived secrets added. Browser build variables remain explicitly public.

Rationale for checking WebSocket origins separately:
[Socket.IO's CORS documentation](https://socket.io/docs/v4/handling-cors/) explains
that browser CORS applies to polling rather than WebSocket connections.

## Verification results

- `npm run setup`: frozen-lockfile installation passed without dependency changes.
- `npm run check`: API types, UI lint, UI types, and Vite production build passed.
- `npm test`: nine integration/security tests passed, including two real Chrome
  WebRTC endpoints with synthetic cameras/microphones, fresh streams after Next,
  track release on Leave, cancellation, nickname cleanup, messaging, SDP/ICE,
  rejected origins on both transports, malformed/flooded packets, production
  startup guard, and hostile SDP handling. Browser flow had no external page
  requests or uncaught page errors.
- Live root/API/UI dependency audits: zero reported vulnerabilities after updates.
- Credential-pattern scan of working source and local env, plus all 72 historical
  blobs: no matches for checked private-key/token/access-key/credential-URL and
  secret-assignment patterns. This is a heuristic scan, not proof of secret absence.
- Source export checked to exclude Git metadata, real env, keys, dependencies,
  builds, and test output while retaining MIT notices and configuration examples.
- `git diff --check`: passed.

## What remains yours to configure

The project is prepared for your own repository and a deployment you control.
After this audit, Git publishing was separately requested to
`KiranSinha872/omego-realtime-video-chat`. The active repository uses a fresh
OmeGo history; the original clone metadata is retained in the ignored local
`artifacts/upstream-git-backup/` directory. Source exports exclude all Git metadata.
No service was deployed by this audit.

Deployment needs your actual domain, host paths, TLS certificates, firewall and
proxy installation, and STUN/TURN infrastructure for reliable cross-network
calls. nginx/systemd templates were reviewed but not executed here (those
programs are unavailable in this workspace). Real camera/audio quality, HTTPS
hosting, NAT traversal, multi-device calls, and load were not verified.

OmeGo remains an anonymous, in-memory, single-server demo. It has no moderation,
account authentication, persistent bans, age controls, or global admission limits.
The added limits and passing audits are useful safeguards, not a guarantee of
security or readiness for unrestricted public random-chat traffic. See
DEPLOYMENT.md for the precise security boundary and deployment steps.
