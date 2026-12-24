# Krikbuzz Live

A real-time, mobile-first cricket match centre powered by React, Node.js (Express), **MongoDB**, native WebSockets (`ws`), optional Redis pub/sub scaling, and grounded AI commentary & Q&A.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, MongoDB data model, replay sequence, and engineering trade-offs.

---

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (installable offline PWA)
- **Backend**: Node.js + Express 5 + TypeScript + `zod`
- **Database**: **MongoDB** (official `mongodb` Node driver, unique/compound indexes, atomic sequence counters, aggregation leaderboard; compatible with local MongoDB, Docker `mongo:7`, and MongoDB Atlas)
- **Realtime**: Native WebSockets (`ws`) with gap-free `since=<seq>` reconnect replay
- **Scale-out (G1)**: Redis pub/sub (`ioredis`) across multiple instances behind Nginx
- **AI**: Gemini / Groq / OpenRouter (optional API keys) + strictly grounded deterministic fallback
- **Tests**: Node built-in test runner (`node --test`) + `mongodb-memory-server`

---

## Feature Status

| ID | Requirement | Status | Key Implementation |
|---|---|---|---|
| **M1** | Auth & roles (`fan` / `admin`, server-enforced) | Complete | `server/src/auth.ts`, `server/src/app.ts` |
| **M2** | Sequenced live feed & exact scorecard (legal balls only) | Complete | `server/src/cricket.ts`, `server/src/db.ts` |
| **M3** | Realtime WS fan-out (< 1s for 50 clients) & reconnect replay | Complete | `server/src/services/wsHub.ts`, `client/src/hooks/useMatchSocket.ts` |
| **M4** | Predictions (`0-5`, `6-10`, `11+`), lock, no duplicates, `10/3/0` scoring, leaderboard | Complete | `server/src/app.ts`, `server/src/services/simulator.ts`, `client/src/components/PredictionsPanel.tsx` |
| **M5** | Realtime fan chat, 5 msgs/10s rate limit (`429`), AI moderation (`422`) | Complete | `server/src/services/rateLimit.ts`, `server/src/services/ai.ts`, `client/src/components/ChatPanel.tsx` |
| **M6a** | Non-blocking one-line AI commentary per ball | Complete | `server/src/services/simulator.ts`, `server/src/services/ai.ts` |
| **M6b** | Grounded "Ask the match" with numeric checks & safe refusals | Complete | `server/src/cricket.ts`, `server/src/services/ai.ts`, `client/src/components/AskPanel.tsx` |
| **M7** | Responsive mobile-first UI, loading/empty/error states, accessibility | Complete | `client/src/App.tsx`, `client/src/components/` |
| **G1** | Scale WS hub across 2 instances with Redis pub/sub | Complete | `server/src/services/bus.ts`, `docker-compose.yml`, `nginx.conf` |
| **G2** | AI innings summary with 3 highlights on innings end | Complete | `server/src/services/ai.ts`, `server/src/services/simulator.ts` |
| **Bonus** | Offline PWA scorecard caching | Complete | `client/public/manifest.webmanifest`, `client/public/sw.js` |
| **Bonus** | Wicket notifications (Browser / Service Worker alerts + toast) | Complete | `client/src/App.tsx`, `client/public/sw.js` |
| **Bonus** | Voice "Ask the match" (Web Speech API + read-aloud) | Complete | `client/src/components/AskPanel.tsx` |

---

## Required API & WebSocket Contract

| Endpoint / Socket | Auth | Response / Behavior |
|---|---|---|
| `GET /api/health` | Public | `{ "status": "ok", "db": "mongodb", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { "token": "...", "user": {...} }` (always `role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { "token": "...", "user": {...} }` |
| `GET /api/matches` | Public | `{ "matches": [...] }` with live scoreboards |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ "balls": [...] }` every ball strictly after `seq`, ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Every ball is JSON with `"type": "ball"` and increasing integer `"seq"` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`); `409` if locked or duplicate |
| `GET /api/matches/:id/leaderboard` | Public | `{ "leaderboard": [...] }` ranked by points |
| `GET /api/matches/:id/chat` | Public | Recent fan chat messages |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`; `429` over 5 msgs/10s; `422` if blocked by AI moderation |
| `POST /api/matches/:id/ask` | Optional | `{ question }` → `{ "answer": "...", "grounded": true, "refused": false }` |
| `POST /api/matches/:id/simulate` | **Admin only** | `401` unauth, `403` fan, `200` admin (`step`, `start`, `stop`, `reset`, or ball override) |

---

## Setup

### Prerequisites
- Node.js `>= 22.5.0`
- npm `>= 10`
- **MongoDB** (local `mongod`, Docker `mongo:7`, or free **MongoDB Atlas** cluster)

### Local Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (set MONGODB_URI!)
cp .env.example .env

# 3. Build client + server
npm run build

# 4. Run automated checks (temporary MongoDB by default, TEST_MONGODB_URI overrides the contract suite)
npm test

# 5. Start production server (API + WS + Simulator + built PWA)
npm start
```

Open `http://localhost:3000`.

### Development Mode (Hot Reload)

```bash
# Terminal 1 — backend API + WS hub + simulator on :3000
npm run dev

# Terminal 2 — Vite frontend with /api and /ws proxy on :5173
npm run dev:client
```

### Multi-Instance Scaling with MongoDB + Redis (G1)

Set `JWT_SECRET` and `ADMIN_PASSWORD` in the project root `.env` before starting Compose. Both instances use the same credentials. Nginx sends simulator commands and prediction submissions to `app-1` so they run in order.

```bash
docker compose up --build
```

Runs `mongo:7`, `redis:7-alpine`, `app-1` (simulator enabled), `app-2` (subscriber), and `nginx` load balancer on `http://localhost:8080`.

### Deploying a Public Live Link

[Deploy Krikbuzz Live on Render](https://render.com/deploy?repo=https://github.com/vishaljatav777/Krikbuzz-Live)

The Render Blueprint uses a single free Docker web service. Enter the MongoDB connection string as `MONGODB_URI` in Render. The database user needs read and write access to `krikbuzz_live_production`. Allow the service's outbound addresses in Atlas. Render generates `JWT_SECRET` and `ADMIN_PASSWORD` for a new service. Retrieve the initial admin password in the service's Environment settings. Configure VAPID keys there to enable push alerts.

The root [Dockerfile](./Dockerfile) builds both the React client and Node server into a single container suitable for Render, Railway, Fly.io, or Cloud Run:
- Set `NODE_ENV=production`
- Set `MONGODB_URI` (e.g., MongoDB Atlas `mongodb+srv://...`) and `MONGODB_DB_NAME=krikbuzz_live_production`
- Set a strong random `JWT_SECRET`
- Set `ADMIN_EMAIL` and a unique, strong `ADMIN_PASSWORD` for the initial admin account
- Optionally set `GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY`
- Configure health check path to `GET /api/health`

---

## Environment Variables (`.env.example`)

All configuration is documented in [.env.example](./.env.example):

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP & WebSocket port |
| `JWT_SECRET` | dev-only default | **Required in production** — HS256 signing secret |
| `MONGODB_URI` | *(required)* | MongoDB connection URI (local or Atlas) |
| `MONGODB_DB_NAME` | `krikbuzz_live` | MongoDB database name |
| `CORS_ORIGIN` | `*` | Allowed CORS origins (comma-separated in prod) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@krikbuzz.live` / `Admin@1234` in development | Initial admin account. A password is required in production. |
| `SIMULATOR_ENABLED` | `true` | Auto-run ball simulator for `demo` |
| `SIMULATOR_INTERVAL_MS` | `2500` | Delay between simulated deliveries (ms) |
| `SIMULATOR_OVERS_PER_INNINGS` | `20` | Overs per innings before auto-loop |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | *(empty)* | Optional key pair for desktop push notifications |
| `VAPID_SUBJECT` | `mailto:admin@krikbuzz.live` | Contact address for the push service |
| `REDIS_URL` | *(empty)* | Enables Redis pub/sub multi-instance WS scaling |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` | *(empty)* | Optional LLM provider key (priority: Gemini → Groq → OpenRouter) |
| `AI_TIMEOUT_MS` | `6000` | External LLM timeout before grounded local fallback |

> **Security**: Never commit `.env` or real API keys / connection strings. `.env` is ignored in `.gitignore`.

---

## Test Logins (Demo / Development)

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Admin** (seeded on boot) | `admin@krikbuzz.live` | `Admin@1234` | Full access including Admin Simulator panel & `POST /api/matches/:id/simulate` |
| **Fan** | Sign up in UI or `POST /api/auth/signup` | Any (min 6 chars) | Predictions, leaderboard, rate-limited & moderated fan chat, Ask the match |

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first startup. Changing them later does not update an existing database account.

---

## Verification Results

Run `npm test` to execute unit, contract, and realtime integration tests against MongoDB:

- **50-client WS fan-out**: all 50 concurrent WebSocket clients receive every simulated delivery well under 1 second
- **Reconnect replay**: reconnecting with `?matchId=demo&since=<seq>` delivers every missed ball strictly ascending before live balls with zero gaps or duplicates
- **Auth & RBAC**: verifies `401` unauth, `403` fan, `200` admin on `/simulate`, duplicate email `409`, wrong password `401`, no password hash leak, no role escalation on signup
- **Predictions**: verifies lock enforcement (`409`), duplicate block (`409`), `10 / 3 / 0` scoring, and MongoDB aggregation leaderboard ordering
- **Chat**: verifies AI moderation block (`422`) and sliding-window rate limit (`429` on 6th message in 10s)
- **Ask AI**: verifies grounded answers from stored MongoDB ball data and safe refusals on off-topic/weather/career/injection prompts
- **Innings Summary (G2)**: verifies automatic generation of 3 highlights on innings completion

---

## AI Usage Log

### Development Assistance
- **Google Antigravity (Gemini)**: Used to scaffold the TypeScript monorepo (`server/` + `client/`), implement the MongoDB repository, `ws` replay hub, simulator, React PWA components, unit/contract tests, Docker/Mongo/Redis scaling files, and documentation. Every build and test run (`npm run build`, `npm test`) was executed and verified locally.

### Runtime AI Integration (Inside Krikbuzz Live)
- Supports **Gemini** (`gemini-2.0-flash`), **Groq** (`llama-3.1-8b-instant`), or **OpenRouter** (`meta-llama/llama-3.1-8b-instruct:free`) via environment variables.
- Includes a strict **deterministic grounded engine** (`server/src/services/ai.ts`) used automatically when no external API key is configured, when a provider times out, or when the numeric hallucination guardrail (`findUngroundedNumbers`) catches an ungrounded statistic.
- **No external keys are stored in the repository.**
