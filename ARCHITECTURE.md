# Architecture — Krikbuzz Live

This document describes the system architecture, MongoDB data model, real-time delivery guarantees, AI grounding pipeline, and key engineering trade-offs behind **Krikbuzz Live**.

## 1. System Architecture

```mermaid
flowchart TD
  Client["Mobile-First React PWA (Vite + Tailwind + SW)"]
  LB["Nginx Load Balancer (ip_hash + WS upgrade)"]
  API1["App Instance 1 (Express + ws + Simulator)"]
  API2["App Instance 2 (Express + ws)"]
  Redis["Redis Pub/Sub (optional, REDIS_URL)"]
  Mongo["MongoDB (Official Driver, Indexes + Atomic Counters)"]
  AI["AI Service (Gemini / Groq / OpenRouter + Grounded Local Fallback)"]

  Client -->|"HTTPS REST + WSS /ws"| LB
  LB --> API1
  LB --> API2
  API1 -->|"publish krikbuzz:events"| Redis
  Redis -->|"fan-out"| API1
  Redis -->|"fan-out"| API2
  API1 --> Mongo
  API2 --> Mongo
  API1 -.->|"setImmediate (non-blocking)"| AI
  API1 -->|"Ask / Moderation"| AI
  API2 -->|"Ask / Moderation"| AI
  AI -->|"Save commentary & summaries"| Mongo
```

### Runtime Modes
- **Single-instance (default)**: When `REDIS_URL` is empty, `MatchEventBus` uses an in-process emitter for simple local development and single-container deployments backed by local MongoDB or MongoDB Atlas.
- **Multi-instance (G1 horizontal scaling)**: When `REDIS_URL` is set (`docker compose up --build`), `app-1` runs the ball simulator and publishes every event to Redis channel `krikbuzz:events`. Both `app-1` and `app-2` share the same MongoDB database, subscribe to Redis, and fan out frames to their connected WebSocket clients.

---

## 2. Reconnect Replay Flow (Zero Gaps, Zero Duplicates)

```mermaid
sequenceDiagram
  participant C as Client (lastSeq = 13)
  participant WS as WsHub
  participant DB as MongoDB (balls)
  participant Bus as EventBus

  C->>WS: Connect /ws?matchId=demo&since=13
  Note over WS: Register session with replaying = true
  Bus-->>WS: Live ball seq=18 arrives during catch-up
  Note over WS: Queued in session.buffer (not sent yet)
  WS->>DB: balls.find({ matchId: "demo", seq: { $gt: 13 } }).sort({ seq: 1 })
  DB-->>WS: Balls [14, 15, 16, 17]
  WS-->>C: Send ball 14, 15, 16, 17 (lastSentSeq = 17)
  WS-->>C: Send snapshot (scoreboard + summaries)
  Note over WS: replaying = false, drain session.buffer
  WS-->>C: Send ball 18 (18 > 17, delivered once)
```

### Key Guarantee
- Every delivery gets a strictly monotonic integer `seq` per match via an atomic MongoDB `counters` document (`findOneAndUpdate` + `$inc`) enforced by a unique index `{ matchId: 1, seq: 1 }` — **even across demo loop resets** (`cycle` increments while `seq` keeps rising).
- Because MongoDB reads are async, the WebSocket session registers immediately in `replaying = true` mode before the first DB query so any live event published during catch-up queues in `session.buffer` and drains after replay, skipping any `seq <= lastSentSeq`.

---

## 3. MongoDB Data Model

```mermaid
erDiagram
  counters {
    string _id PK "ball_seq:demo | ball_id | prediction_id | chat_id | summary_id"
    number value
  }

  users {
    string id UK
    string email UK
    string name
    string passwordHash
    string role "fan | admin"
    string createdAt
  }

  matches {
    string id UK
    string title
    string shortTitle
    string series
    string venue
    string teamA
    string teamB
    string format
    number oversPerInnings
    string status
    number currentCycle
    string createdAt
  }

  balls {
    number id
    string matchId
    number seq "UNIQUE(matchId, seq)"
    number cycle
    number innings
    number over
    number ballInOver
    string ballLabel
    boolean legal
    string batter
    string nonStriker
    string bowler
    number runsOffBat
    number extras
    string extraType
    number totalRuns
    boolean wicket
    string wicketType
    string dismissedBatter
    string commentary
    string commentarySource
    string scoreSummary
    string createdAt
  }

  predictions {
    number id
    string matchId
    number cycle
    string userId
    number innings
    number over
    string bucket "0-5 | 6-10 | 11+"
    number actualRuns
    string actualBucket
    number points "10 | 3 | 0"
    boolean scored
    string createdAt
  }

  chat_messages {
    number id
    string matchId
    string userId
    string userName
    string userRole
    string text
    string createdAt
  }

  innings_summaries {
    number id
    string matchId
    number cycle
    number innings
    string battingTeam
    number runs
    number wickets
    string overs
    string summary
    array highlights
    string source
    string createdAt
  }

  push_subscriptions {
    string userId
    string endpoint UK
    string p256dh
    string auth
    string createdAt
  }

  matches ||--o{ balls : records
  matches ||--o{ predictions : accepts
  users ||--o{ predictions : submits
  matches ||--o{ chat_messages : hosts
  matches ||--o{ innings_summaries : summarizes
```

### Critical Indexes
- `users`: unique `{ id: 1 }`, unique `{ email: 1 }`
- `matches`: unique `{ id: 1 }`
- `balls`: unique `{ matchId: 1, seq: 1 }`, compound `{ matchId: 1, cycle: 1, seq: 1 }`
- `predictions`: unique `{ matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 }`, lookup `{ matchId: 1, cycle: 1, innings: 1, over: 1, scored: 1 }`, `{ matchId: 1, userId: 1 }`
- `chat_messages`: `{ matchId: 1, id: -1 }`
- `innings_summaries`: unique `{ matchId: 1, cycle: 1, innings: 1 }`
- `push_subscriptions`: unique `{ endpoint: 1 }`

---

## 4. AI Grounding & Safety Pipeline

| Feature | Non-blocking? | Grounding Strategy | Fallback |
|---|---|---|---|
| **Ball Commentary (M6a)** | Yes (`setImmediate` after `type: "ball"` WS broadcast) | Receives only that ball's structured JSON; numeric check rejects invented figures | Deterministic cricket template strictly using ball fields |
| **Ask the Match (M6b)** | Sync HTTP (bounded by `AI_TIMEOUT_MS`) | Pre-filter refuses off-topic/career/weather/betting/injection prompts; LLM receives only computed `MatchFactSheet` JSON; `findUngroundedNumbers()` verifies every digit in output | Deterministic Q&A over `MatchFactSheet` or explicit refusal |
| **Chat Moderation (M5)** | Sync before persist/broadcast | L1 leetspeak-normalized regex rules for profanity, insults, threats, hate speech, spam; L2 optional LLM check | L1 rules always block abusive messages with HTTP `422` |
| **Innings Summary (G2)** | Yes (`setImmediate` when innings ends) | Computes innings totals, top batters/bowlers, boundaries, and extras; verifies JSON shape (`3` highlights) & numbers | Deterministic 3-highlight summary from innings scoreboard |

---

## 5. Key Trade-offs

1. **Official `mongodb` driver vs Mongoose**
   - *Chosen*: Official `mongodb` Node driver for lightweight queries, explicit index control, atomic `findOneAndUpdate` sequence counters, and clean aggregation pipelines for the leaderboard.
   - *Trade-off*: Validation is handled at the API edge via `zod` rather than schema hooks, keeping DB operations fast and transparent.
2. **Native `ws` vs Socket.IO**
   - *Chosen*: Native `ws` directly implements the exact `/ws?matchId=<id>&since=<seq>` contract with minimal framing overhead and single pre-serialization per broadcast.
   - *Trade-off*: Reconnect backoff and room routing are implemented explicitly (~160 lines) rather than bundled by a framework.
3. **Monotonic `seq` across looping demo cycles**
   - *Chosen*: Keep `seq` strictly increasing forever via atomic MongoDB counters while incrementing `cycle` when the demo match restarts.
   - *Trade-off*: Clients and automated tests tracking `since=<seq>` never hit sequence collisions or stalled replay across match resets.
4. **Password hashing & JWT via `node:crypto`**
   - *Chosen*: `scryptSync` with per-user random salt + `timingSafeEqual` and HS256 JWT signing using Node's standard library.
   - *Trade-off*: Eliminates external auth dependencies while remaining cryptographically sound and easy to audit.
5. **Dual-mode AI Engine (Optional LLM + Grounded Local)**
   - *Chosen*: Supports Gemini, Groq, and OpenRouter via env keys, with automatic deterministic fallback when keys are absent or providers fail/hallucinate.
   - *Trade-off*: Local mode has less linguistic variety than an LLM, but guarantees deterministic accuracy, zero cost in CI tests, and zero invented numbers.

---

## 6. What Breaks First at 100,000 Concurrent Fans?

1. **Single-node WebSocket memory & event-loop fan-out**: At ~30–50 KB per socket, 100k connections need ~3–5 GB RAM plus OS file-descriptor tuning (`ulimit -n`).
   - *Mitigation*: Run multiple stateless WS gateway nodes behind an L4/L7 balancer subscribed to Redis pub/sub (`REDIS_URL`). Keep payloads pre-serialized once per node.
2. **Reconnect thundering herd on MongoDB**: If 100k fans reconnect simultaneously after a brief drop, hitting MongoDB for 100k `seq > since` queries saturates read connections and CPU.
   - *Mitigation*: Add randomized jitter to client reconnect backoff, keep the last ~500 balls in a shared Redis Stream / in-memory ring buffer for O(1) replay, and route cold historical reads to MongoDB secondary replicas.
3. **Per-user AI calls & REST read load**: Uncached reads or LLM bursts hit rate limits and cost spikes.
   - *Mitigation*: Commentary and innings summaries are already generated **once per ball/innings** and fanned out; keep L1 local moderation ahead of LLM checks and cache read-heavy endpoints at the CDN edge.
