# How Krikbuzz Live works

A delivery has two different numbers. Its `seq` tells a disconnected browser where to resume. Its legal ball count tells a fan how far the innings has progressed. A wide advances the first number and leaves the second alone.

That distinction drives most of the design.

```mermaid
flowchart LR
  UI[React client] -->|HTTP| API[Express]
  Timer[Simulator] --> Tick[Delivery transaction]
  API -->|Admin delivery| Tick
  API --> DB[(PostgreSQL)]
  Tick --> DB
  Tick -->|After commit| Hub[WebSocket hub]
  Tick --> Notes[Commentary]
  Notes --> Gemini
  Notes --> DB
  Notes --> Hub
  API -->|Moderation and question routing| Gemini
  Hub -->|Balls, notes, chat, rankings| UI
  Hub <-.-> Redis
  Redis <-.-> Replica[Second hub]
```

## From a timer to the scoreboard

[server.ts](src/server.ts) schedules a delivery roughly every 2 seconds. It schedules against the previous event timestamp. If the database lock check finds a recent ball, it checks again after 150 ms. A slow database or a paused host can still delay the feed.

The timer and the admin endpoint both call `tick()` in [app.ts](src/app.ts). The transaction takes an advisory lock, reads the latest state and invokes [game.ts](src/game.ts) and [match.ts](src/match.ts). The scoring functions handle strike changes, extras, wickets, free hits and the chase. The simulation uses simplified dismissals and one-run extras. It doesn’t model run-outs, byes or rain adjustments.

Each Ball row stores the outcome and an innings snapshot. Saving a snapshot costs more space but lets a restarted process resume from one row. The match ID stays `demo`. The game number changes when the next fixture begins. The sequence keeps increasing across games.

The server commits before broadcasting. A fan can therefore fetch any broadcast ball through the replay endpoint. Commentary runs separately and may arrive several balls later.

## Reconnecting during an over

Suppose a phone last saw delivery 103. It opens `/ws?matchId=demo&since=103`. The [hub](src/hub.ts) starts buffering live events for that connection before querying the database for rows with `seq > 103`.

If delivery 106 arrives while the query is running, it can appear in both the result and the buffer. The hub sends replay rows in ascending order, then drains the buffer, skipping deliveries at or below the last sequence sent. It does not assume that sequence numbers are gapless.

The React client loads a recent snapshot on the first visit. It saves up to 60 deliveries in local storage. The [service worker](public/sw.js) caches the built page and assets so the scorecard remains readable offline. Chat and predictions require a connection.

## Why predictions share the delivery lock

The first delivery of an over locks predictions, even if it’s a wide. Checking the window outside the transaction would leave time for the simulator to start the over before the insert. Both operations take the same database lock.

A unique key on game, innings, over and user prevents two tabs from saving separate picks. When the over closes, the transaction scores pending predictions with 10, 3 or 0 points according to bucket distance. The client refreshes standings on a ranking event and at over completion.

## What Gemini can change

[ai.ts](src/ai.ts) asks Gemini to select a reaction from a short set that fits the recorded outcome. For example, a six can get “Over the rope!” while a dot ball cannot. The server supplies the batter, result and runs. This limits variety but keeps the score independent of model output.

Each delivery and its initial factual note commit together. A single worker reads the six newest pending notes and up to four older ones. It sends their events together and requires one permitted reaction for each sequence key. If a reply is incomplete or invalid, none of the lines in that batch change. Completed lines replace the original notes and travel over the socket with their original delivery numbers.

The worker waits 6.5 seconds after each batch. A transient failure gets one quick retry. A provider quota error pauses the model for the indicated delay. With no delay specified, the server waits an hour for a daily limit or 30 seconds for other limits. Unfinished notes stay in PostgreSQL and survive a restart. The app keeps showing the recorded event while the provider is unavailable. A prolonged outage can leave a backlog.

The Note table uses `gemini-cache` when a validated reaction is reused, `pending` while queued, `gemini` after validation, `local` when no key was configured and `legacy` for older rows. At innings end Gemini can select three highlights from calculated facts. The line source alone does not establish who selected the highlights.

[questions.ts](src/questions.ts) uses the upper delivery cursor fixed by the API at the start of each question. Common queries run directly against the recorded game. For unfamiliar phrasing the model may select known statistic keys. Only server-calculated values reach the answer. Unsupported requests can be refused. Ambiguous phrasing can still select the wrong statistic.

PostgreSQL stores reaction choices by phase and outcome and highlight rankings by innings profile. Rankings contain three distinct indexes. Names and numbers always come from the current delivery. A failed ranking uses score, top scorer and boundaries without caching the failure.

[quota.ts](src/quota.ts) locks the shared attempt ledger before counting Pacific-day and rolling-minute usage. The transaction ends before the network request. Attempts count even when a provider times out. The five slots above the background threshold are reserved for chat and questions.

Chat uses a local abuse filter followed by Gemini when configured. A per-user lock protects a rolling limit of five accepted messages in ten seconds. Rejections return 422 for abuse, 429 for the limit or 503 when configured moderation cannot run.

## API reference

The base path for match routes below is `/api/matches/demo`. Protected requests send `Authorization: Bearer <token>`. Passwords are hashed with Argon2id. The signed token identifies a user and expires after eight hours. Role checks use the current database record.

| Method and route | Request or result |
| --- | --- |
| GET /api/health | Returns an OK status for the HTTP process |
| POST /api/auth/signup | name, email, password → token and user |
| POST /api/auth/login | email, password → token and user |
| GET /api/matches | Match list with latest delivery and provider status |
| GET /balls?since=103 | All later deliveries in sequence order |
| GET /snapshot | Recent balls, commentary, chat and latest summary |
| GET /leaderboard | Top 100 fans for this game |
| GET /predictions | Signed-in fan’s recent picks |
| POST /predictions | innings, over, bucket and optional game |
| GET /chat | Recent messages |
| POST /chat | text, up to 280 characters |
| POST /ask | question → answer and delivery cursor when available |
| GET /quota | Admin-only attempt counts and limits |
| POST /simulate | Admin-only extra delivery |
| POST /subscribe and /unsubscribe | Browser push subscription or endpoint |

## Running more than one server

[compose.yaml](compose.yaml) starts two Node processes that share PostgreSQL and Redis. The primary runs the timer. The secondary sets `SIMULATOR=off`. Each instance publishes local events immediately and ignores its own Redis echo. Pub/Sub does not retain history. PostgreSQL supplies replay on reconnect. A broker outage can leave an already connected client behind until it reconnects.

The first capacity tests should measure network throughput, socket buffers, event-loop delay and simultaneous replay queries. At 100,000 fans, even a 2 KB update means about 200 MB of outbound traffic per ball. The hub already serializes each live event once and shares that frame across sockets. At that scale, distribute connections across replicas, cache recent events and page large replays. An outbox would close the gap between committing a ball and publishing it if the process crashes.

Before public hosting, set up TLS, origin checks, request limits ahead of expensive model calls, database backups and monitoring. The local 50-client test does not measure latency through a public proxy.
