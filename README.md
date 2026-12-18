# omego-realtime-video-chat

**OmeGo** — anonymous random video chat, built with the existing React 19, Vite 7,
TypeScript, Tailwind CSS v4, Framer Motion, Bun, Socket.IO 4, and native WebRTC stack.
Pick a nickname, find another waiting user, talk over peer-to-peer video/audio,
skip to another match, or leave. English, Korean, Russian, and Uzbek UI translations
and light/dark themes are retained.

**Live app:** [omego-realtime-video-chat.vercel.app](https://omego-realtime-video-chat.vercel.app)

**Backend health:** [omego-api.onrender.com](https://omego-api.onrender.com)

## Run locally

Requirements: Node.js 22.12+ and npm (used to install a project-local Bun runtime).
No global Bun installation, database, account, API key, or hosted service is needed.

```sh
npm ci
npm run setup
cp api/.env.example api/.env
cp ui/.env.example ui/.env
npm run dev
```

Open **http://localhost:5173** in two separate browser profiles or private windows.
Choose different nicknames, allow camera/microphone access, and click **Find Someone**
in each window. Nickname/device identity is saved in localStorage, so separate
profiles give independent users. Both tabs can match each other again after Next
when no third user is waiting. Ctrl+C stops both servers.

The UI listens on `127.0.0.1:5173`, and the API on `127.0.0.1:8888`.
The API's HTTP endpoint returns `OK`; Socket.IO uses `/socket.io/` on the same port.
The `.env` files are ignored by Git. Their checked-in examples contain local defaults.
A copy of each local example is already configured in this checkout.
Socket.IO uses the UI's origin; Vite forwards `/socket.io/` to the local API.

```sh
npm run check    # API types, UI lint, UI types, production build
npm test         # Socket.IO, real browser WebRTC, and security regression tests
npm run audit    # Live vulnerability checks for all three dependency sets
npm run export   # Clean source archive for a new repository (no .git or local env)
```

The browser tests use installed Google Chrome and simulated cameras/microphones;
they do not access your physical camera. To use bundled Chromium instead, install
it with Playwright and remove `channel: 'chrome'` from `playwright.config.ts`.
`npm run build` writes the UI to `ui/dist`. The API remains a separate Bun process.
For a local production preview, run `npm exec -- bun run --cwd api start` and
`npm exec -- bun run --cwd ui preview` in separate terminals, then open localhost:4173.

## Architecture

- `ui/src/App.tsx` restores nickname/device identity and switches between landing
  and chat screens. `LandingScreen` validates nicknames and shares the current
  page origin. `Brand` contains OmeGo's header and footer.
- `ui/src/hooks/socket.ts` owns the Socket.IO connection and nickname rejection.
  `hooks/webrtc.ts` acquires camera/audio, manages peer connections, forwards SDP
  offers/answers and ICE candidates, buffers early ICE, and cleans up tracks,
  peer connections, and pending searches on exit.
- `ui/src/components/ChatScreen.tsx` renders remote video, local picture-in-picture,
  connection/search states, and Find/Cancel/Next/Leave controls. The animated
  how-it-works modal and landing demonstration are local UI components.
- `ui/src/lib/` holds translations, language selection/detection, and style helpers.
  Fonts are system fonts; the favicon and all application assets are local.
- `api/main.ts` creates the HTTP server and attaches Socket.IO.
  `api/services/socket.ts` owns the waiting queue, bidirectional partner map, and
  event forwarding. The next waiting user is paired with the next requester.
  A pair receives each other's ID, nickname, and an initiator flag. Signaling is
  forwarded only between current partners. Backend partner-only text-message
  events are preserved (the original UI has no text composer).
- `api/utils/cache.ts` keeps nickname/device/socket records in memory. Disconnect
  frees the nickname, removes the socket from the queue, and notifies its partner.
  Refresh from the same device replaces the old socket. No database, recordings,
  chat history, authentication service, analytics, or external API is involved.

Flow: nickname → local Socket.IO server → waiting queue → pair → SDP/ICE exchange
through Socket.IO → browser-to-browser video/audio. The server remains connected
for skip/disconnect/matchmaking; it never receives video media.

## Configuration and independence

| Setting | Location | Default |
| --- | --- | --- |
| `HOST` | `api/.env` | `127.0.0.1` |
| `PORT` | `api/.env` | `8888` |
| `CLIENT_ORIGINS` | `api/.env` | localhost/127.0.0.1 on ports 5173 and 4173 |
| `VITE_API_URL` | `ui/.env` | `/` (same origin) |
| `VITE_ICE_SERVERS` | `ui/.env` | `[]` |

Runtime configuration contains no previous-owner endpoints, brand links, or hosted
assets. New deployment templates are in `deploy/`; they
use reserved example domains that you must replace. No original remote is
configured to the previous owner. Attribution is retained in LICENSE and
THIRD_PARTY_NOTICES.md. The original clone history is preserved only in the
ignored local `artifacts/upstream-git-backup/` directory. The active repository
uses a fresh OmeGo history and your GitHub remote. The source export excludes
all Git metadata and local artifacts.
Package registry URLs in lockfiles are dependency installation sources, not runtime
services. Dependencies require network access to install; the local app does not.

Local WebRTC uses host ICE candidates only, suitable for the same computer
or a reachable local network. Production builds with an HTTPS API URL and no
ICE override use Cloudflare and Twilio STUN for public address discovery. This exposes
the client's network address to both STUN services. Some networks require TURN. Set `VITE_ICE_SERVERS` to a JSON array of your
own `RTCIceServer` entries to enable that explicitly. Restart Vite after env changes.
For LAN use, also explicitly configure bind addresses, API URL, allowed origins,
and trusted HTTPS: camera access requires localhost or a secure context.

Open **Call details** during a match to see ICE state, received video packets,
decoded frames and local restart count. These counters stay in the browser.
If packets increase but frames stay flat, the decoder may be stalled. OmeGo
retries negotiation up to three times with backoff while signaling is intact.
A sustained bandwidth limit, packet loss or high latency temporarily lowers
the video send rate on browsers with writable sender parameters. Losing the
Socket.IO session still ends the match. Direct calls can fail on restrictive NATs.

State is single-process and ephemeral; restarting the API clears all sessions.
The app has no moderation, accounts, persistent sessions, or horizontal scaling.
Local defaults bind to loopback. See [DEPLOYMENT.md](DEPLOYMENT.md) for the
production origin guard, reverse proxy/service templates, STUN/TURN requirements,
and remaining public-deployment limitations. See [AUDIT.md](AUDIT.md) for the
ownership, configuration, and security audit.

## License and attribution

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
for original author attribution, source provenance, and dependency notices.

Repository: [KiranSinha872/omego-realtime-video-chat](https://github.com/KiranSinha872/omego-realtime-video-chat).

## Hosted deployment

The selected setup is a Vercel static frontend (`ui/`) plus one Render Free
Bun/Socket.IO backend (`api/`, Singapore). `render.yaml` and `ui/vercel.json`
define the builds. Set the actual backend HTTPS origin as Vercel `VITE_API_URL`
and the actual frontend HTTPS origin as Render `CLIENT_ORIGINS`.
See [the split-hosting instructions](DEPLOYMENT.md#vercel-frontend--render-backend).

To rerun the live hosting checks with synthetic cameras/microphones:

```sh
OMEGO_BASE_URL=https://omego-realtime-video-chat.vercel.app OMEGO_API_URL=https://omego-api.onrender.com npm test
```

These checks cover HTTPS health, authorized/unauthorized Socket.IO origins,
polling, WebSocket, two-browser video/audio tracks, re-matching, Leave, and Cancel.
They do not establish cross-network NAT traversal without STUN/TURN.
