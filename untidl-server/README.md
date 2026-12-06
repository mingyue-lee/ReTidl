# ReTidl Server

The Node.js server behind every ReTidl app: Express for pages and the HTTP API, Socket.IO for everything live
(messages, presence, calls), ffmpeg for clips, stories and voice messages. Data is stored as JSON files in `data/`.

## Run it

```bash
npm install
cp accord.config.example.json accord.config.json
npm run server          # one process, http://localhost:3000
npm start               # the same, kept running and restarted without a gap (scripts/run.js)
npm run dev             # restarts on every change
```

The web app is served from `../untidl-web/public` (or the folder in the `UNTIDL_WEB` environment variable).

## Configuration (`accord.config.json`)

Start from `accord.config.example.json`. Everything is optional except what you want to use:

| Key | For |
|---|---|
| `domain` | The address you host it at. Links in emails, invites, sign-in and the website use it. |
| `email` | Resend (`resendApiKey`, `from`): sign-up and login codes, password resets. Without it, codes can't be sent. |
| `turnstile` | Cloudflare Turnstile keys: the "are you human" check on sign-up and login. |
| `stripe` | Payments (Tide tiers, Dalga, boosts). Leave it out for a free-only server. |
| `didit` | Didit face/ID age checks. |
| `turn` / `cloudflare` | TURN servers for calls behind strict networks. |
| `klipy` | The GIF picker. |
| `apns` | iPhone push for calls. |
| `media` | Upload limits and disk safety margins. |

Secrets can also come from environment variables (`STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, …):
search the code for `process.env` to see them all. **Never commit `accord.config.json`** (it's in `.gitignore`).

## Layout

- `server/index.js` — the start: HTTP routes, the socket connection, and most chat features.
- `server/*.js` — one file per feature (clips, stories, voice notes, safety/moderation, roles, bots, payments, …),
  each starting with a comment that explains how it works and what it stores.
- `server/lockdown.js` — switches to pause sales, force English or turn on maintenance mode.
- `scripts/` — running, restarting, backups, deploying to your own server (`sync.js`: set `UNTIDL_SERVER`).
