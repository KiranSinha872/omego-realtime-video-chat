# Deploy OmeGo on infrastructure you control

OmeGo uses a static React build and one Bun signaling process. No hosted API,
account, original-owner credentials, analytics service, or managed database is
required. The supplied configuration uses one HTTPS origin for the UI and
Socket.IO. The reverse proxy terminates TLS and forwards `/socket.io/` to the
loopback-only API. Keep the API port closed to the public internet.

## Build and configure

1. Install a supported Node.js version (22.12+), npm, and a maintained Bun runtime
   from its official distribution on the target host. The npm development setup
   installs a local Bun runtime when one is not already available.
2. Install locked dependencies and build:

   ```sh
   npm ci
   npm run setup
   npm run check
   npm run audit
   ```

3. Copy `api/.env.production.example` to `/etc/omego/api.env`, owned by the
   dedicated service account with mode `0600`. Replace the reserved
   `https://omego.example` placeholder with the exact HTTPS origin you control.
   List multiple permitted origins with commas and no trailing slash. A wildcard
   is not accepted. Production startup refuses missing, malformed, or HTTP origins.
4. Keep `VITE_API_URL=/` in `ui/.env` (or omit it entirely for same-origin default).
   `VITE_*` values are public build inputs. Never put long-lived secrets, cloud
   credentials, or private TURN credentials in them. Rebuild after changing them.
5. Copy only `ui/dist/` contents to the static web root. Do not expose the source
   folder, `.env`, `.git`, or `node_modules` through your web server. Supply
   `LICENSE` and `THIRD_PARTY_NOTICES.md` with redistributed source/binary packages.

## Run and proxy

- Adapt `deploy/omego-api.service.example` to the paths on your server. Create
  the dedicated `omego` service account, place code in `/srv/omego`, and set the
  `ExecStart` Bun path. The service is non-root, read-only, and loopback-only by
  default. `SIGTERM` closes peer sessions and the HTTP listener.
- Adapt `deploy/nginx.conf.example` inside nginx's `http` context. Replace every
  reserved example domain and certificate path. Obtain a trusted TLS certificate
  for your domain, run `nginx -t`, then reload nginx. The example supports both
  Socket.IO polling and WebSocket upgrades, sets security headers, disables access
  logging, and applies connection/request limits to the signaling route.
  Same-origin polling GETs may omit Origin; the proxy fills the public origin
  only when that header is absent and preserves supplied origins for validation.
- The CSP assumes same-origin signaling. If you intentionally host the API on a
  separate origin, update `VITE_API_URL`, API `CLIENT_ORIGINS`, and CSP `connect-src`
  together. Camera/microphone access requires trusted HTTPS except on localhost.
- For a local production smoke check only, use a copy of the production env with
  your own HTTPS origin and run `bun run --cwd api start`. The ordinary
  `npm run dev` remains configured for local HTTP development. Vite's development
  and preview servers are not production web servers.

The nginx/systemd examples are templates, not an installed deployment. nginx,
systemd, real certificates, your domain, firewall, and hosting account have not
been configured or tested on a target host. Validate paths, nginx syntax, logs,
headers, and WebSocket upgrades there before exposing the service.

## WebRTC across networks

Local video calls use `VITE_ICE_SERVERS=[]` and make no public STUN/TURN requests.
For calls across NATs, supply STUN/TURN servers you operate, for example through
`VITE_ICE_SERVERS` as a JSON array of `RTCIceServer` entries. A browser necessarily
sees any credentials included in that array. Use short-lived TURN credentials;
a production credential-issuing endpoint is not implemented here. Never reuse
someone else's TURN account or embed a permanent password in the UI bundle.

## Security boundary

Socket.IO now enforces an exact origin allowlist on initial polling and WebSocket
handshakes. The API rejects production requests without an Origin header; the supplied
proxy normalizes absent origins on same-origin polling requests. Origins can be
spoofed by non-browser clients, so this is not authentication or DDoS protection.
See the [Socket.IO origin documentation](https://socket.io/docs/v4/handling-cors/).
The server caps packets at 128 KiB, text at 4,000 characters, SDP at 100,000
characters, and ICE candidate strings at 8,192 characters; it disconnects sockets
after 300 incoming events within a ten-second window. This event limit is per
connection, not per person or IP. The proxy limits are another layer; tune them
for shared networks and your expected traffic.

This remains an anonymous, single-process demo. Nickname/device IDs identify a
session and are not verified accounts. The app has no moderation, reporting,
age controls, persistent bans, multi-process state, or application-level
connection/admission limits. Public random chat needs a moderation/abuse policy,
capacity testing, and suitable edge controls. A peer may learn network addressing
through WebRTC; use a TURN relay-only design if hiding peer addresses is required.
Audit results and passing tests do not establish that the application is free of
all vulnerabilities.

## Publish to your GitHub repository

Use `npm run export` to create `artifacts/omego-source.tar.gz` from the current
working copy. It excludes Git history, local environment files, build output,
dependencies, and common private-key files while retaining the MIT notices and
safe environment examples. The export command currently uses Git to enumerate
working-copy files; run it before extracting the archive elsewhere.

Extract into a new empty folder, review the files, then:

```sh
git init -b main
git add .
git commit -m "Initialize OmeGo"
# Set OMEGO_REPOSITORY_URL to the URL of your own empty repository first.
git remote add origin "$OMEGO_REPOSITORY_URL"
git push -u origin main
```

This checkout now uses a fresh OmeGo Git history and the remote
`https://github.com/KiranSinha872/omego-realtime-video-chat.git`. The original
clone metadata, including historical authors and the clone reflog, is preserved
only in the ignored local `artifacts/upstream-git-backup/` directory. That backup
is excluded from commits and source exports. The security audit did not deploy
any service; Git publishing was requested separately afterward.

The initialization commands above are for a new folder extracted from an archive;
do not rerun them in an already connected checkout. For routine changes here,
review `git diff`, commit the intended files, and run `git push`.

## Vercel frontend + Render backend

The split deployment keeps a single Bun/Socket.IO backend on Render and deploys
only the `ui` directory as a Vite frontend on Vercel. `render.yaml` defines a free
backend. `ui/vercel.json` defines the static frontend build and security headers.
The Vite development proxy is only for local use and is not a production proxy.

1. Create the Vercel project from this GitHub repository with **Root Directory
   `ui`** and Framework **Vite**. Keep the install/build/output commands from
   `ui/vercel.json`. Do not deploy the repository root as a Vercel Functions app.
2. Reserve the frontend production URL, then create the Render Blueprint or a
   Web Service using the repository's `render.yaml`. Set `CLIENT_ORIGINS` to the
   exact Vercel production origin, e.g. `https://your-project.vercel.app`.
   Set `HOST=0.0.0.0`, `NODE_ENV=production`, `BUN_VERSION=1.4.5`; let Render supply
   `PORT`. Build: `bun install --frozen-lockfile`; start: `bun run start`;
   root directory: `api`. Keep one backend instance.
3. Set Vercel's **Production** build environment `VITE_API_URL` to the actual
   Render backend origin, e.g. `https://your-service.onrender.com`, without a
   trailing slash. Leave `VITE_ICE_SERVERS` unset on Vercel for Cloudflare and Twilio STUN, set it to `[]` for host-only calls, or
   explicitly configure ICE servers you control. Deploy/redeploy the frontend.
   Builds on Vercel fail early if an HTTPS API origin is missing.
4. Make sure the backend's `CLIENT_ORIGINS` contains the actual frontend origin.
   If it changes, update Render and redeploy the backend. Add custom domains or
   intentional preview deployment origins individually; no `*.vercel.app` wildcard.
5. Open the deployed frontend in two isolated Chrome profiles with different
   nicknames. Allow camera/microphone, Find, verify both video streams, Next and
   Leave. Test polling and WebSocket connections plus an unauthorized Origin.

Vercel `VITE_*` inputs are public and fixed at build time. Render backend env is
runtime configuration. Never place hosting tokens or long-lived TURN secrets
in Vercel's public build inputs. STUN helps peers discover public addresses. Restricted networks can still require a TURN relay.

Render Free can sleep after 15 minutes without inbound traffic and take about
one minute to wake. Restart/redeploy clears the in-memory queue and active
sessions. Free hosting is for demos, not an availability guarantee. No database
or paid service is created by this configuration.

### Current live deployment

- Frontend: https://omego-realtime-video-chat.vercel.app (Vercel Hobby, root `ui`).
- Backend: https://omego-api.onrender.com (Render Free, Singapore, one process).
- Vercel `VITE_API_URL`: `https://omego-api.onrender.com`.
- Render `CLIENT_ORIGINS`: `https://omego-realtime-video-chat.vercel.app`.
- Backend binds `0.0.0.0` on Render's assigned port; HTTPS is terminated by Render.
- No hosted database or TURN server was provisioned. Production uses `stun:stun.cloudflare.com:3478` and `stun:global.stun.twilio.com:3478` for address discovery.
- Service identifiers and non-secret deployment metadata are in `deploy/hosted.json`.

The initial temporary deny-all origin was replaced by the exact frontend origin.
Production polling and WebSocket connections, rejected unauthorized origins,
two-browser video/audio tracks, Next/re-match, Leave, and Cancel were checked on
the live domains. Tests used synthetic media on one computer. Other networks,
physical camera/audio quality, and public-traffic load are not covered.

The backend remains at the free tier: idle sleep and deployment/restart reset
behavior still apply. Preview URLs are not in the production origin allowlist.
To test a Vercel preview intentionally, add only its exact origin to Render's
comma-separated allowlist and remove it when no longer needed.
