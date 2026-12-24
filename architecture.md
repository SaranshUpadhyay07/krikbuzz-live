# How Krikbuzz Live works

A delivery has two different numbers. Its `seq` tells a disconnected browser where to resume. Its legal ball count tells a fan how far the innings has progressed. A wide advances the first number and leaves the second alone.

The [live demo](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/) runs one Node.js service and a private PostgreSQL database on Northflank. The dashed links show the optional two-server Redis setup. See the [README](README.md) for installation, screenshots and the demo walkthrough.

```mermaid
flowchart TD
  UI["React client"] -->|HTTP| API["Express API"]
  Timer["T20 simulator"] --> Tick["Score delivery and settle picks"]
  API -->|Admin delivery| Tick
  Tick -->|One transaction| DB[("PostgreSQL")]
  API <--> DB
  Tick -->|After commit| Hub["WebSocket hub"]
  API -->|Chat and rankings| Hub
  Hub -->|Live events and replay| UI
  DB -->|Pending notes| Worker["Commentary worker"]
  Worker -->|Validated reactions| DB
  Worker -->|Updated notes| Hub
  API <-->|Questions and moderation| AI["Gemini"]
  Worker <--> AI
  Tick -->|Wicket| Push["Web Push"]
  Push --> SW["Browser service worker"]
  Hub <-.-> Redis["Optional Redis Pub/Sub"]
  Redis <-.-> Other["Second hub"]
```

## From a timer to the scoreboard

[server.ts](src/server.ts) schedules a delivery roughly every 2 seconds. The next timer targets the last saved delivery’s timestamp plus two seconds. If the last ball is less than 1.7 seconds old, the automatic tick skips the write and checks again in 150 ms. A slow database or a paused host can still delay the feed.

The timer and the admin endpoint both call `tick()` in [app.ts](src/app.ts). The transaction takes an advisory lock, reads the latest state and invokes [game.ts](src/game.ts) and [match.ts](src/match.ts). The scoring functions handle strike changes, extras, wickets, free hits and the chase. The simulation uses simplified dismissals and one-run extras. It doesn’t model run-outs, byes or rain adjustments.

Each Ball row stores the outcome and an innings snapshot. Saving a snapshot costs more space but lets a restarted process resume from one row. The match ID stays `demo`. The game number changes when the next fixture begins. The sequence keeps increasing across games.

One SQL statement inserts the ball and its note and, when the over closes, awards prediction points. The server commits before broadcasting. A fan can therefore fetch any broadcast ball through the replay endpoint. Commentary runs separately and may arrive several balls later.

## Reconnecting during an over

Suppose a phone last saw delivery 103. It opens `/ws?matchId=demo&since=103`. The [hub](src/hub.ts) starts buffering live events for that connection before querying the database for rows with `seq > 103`.

HTTP and WebSocket replay read up to 64 rows at a time, using the last sequence on each page as the next cursor. Concurrent readers share an in-flight page. This keeps long replays from loading the entire archive into memory.

If delivery 106 arrives while the query is running, it can appear in both the result and the buffer. The hub sends replay rows in ascending order, then drains the buffer, skipping deliveries at or below the last sequence sent. It does not assume that sequence numbers are gapless.

Clients reconnecting with the same cursor can share an in-flight history query. The hub pings sockets every 20 seconds and closes slow connections with code `1013` if their outgoing buffer exceeds 4 MB. Only deliveries have ordered replay. The browser refreshes chat and standings separately.

## Browser features

**Offline scorecard.** The [React client](client/main.tsx) loads a recent snapshot on the first visit. It saves up to 60 deliveries in local storage. The [service worker](public/sw.js) caches the built page and assets so the scorecard remains readable offline. Chat, predictions and questions require a connection.

**Wicket alerts.** After the fan grants notification permission, the browser registers a push subscription. The API stores the endpoint and subscription keys in `Subscription`. A committed wicket triggers a Web Push request with a 60-second lifetime. The service worker displays the notification and opens the match when clicked. The server removes expired endpoints on HTTP 404 or 410. Both replicas need the same VAPID identity. They use the configured key pair or share one stored in `PushIdentity`.

**Voice questions.** Browser speech recognition puts an editable transcript in the question field. The user can install an English language pack on supported browsers. Otherwise, recognition may use the browser’s remote speech service. Only the submitted question text goes to the match API.

## Why predictions share the delivery lock

The first delivery of an over locks predictions, even if it’s a wide. Checking the window outside the transaction would leave time for the simulator to start the over before the insert. Both operations take the same database lock.

A unique key on game, innings, over and user prevents two tabs from saving separate picks. When the over closes, the transaction scores pending predictions with 10, 3 or 0 points according to bucket distance. The client refreshes standings on a ranking event and at over completion.

## What Gemini can change

[ai.ts](src/ai.ts) asks Gemini to select a reaction from a short set that fits the recorded outcome. For example, a six can get “Over the rope!” while a dot ball cannot. The server supplies the batter, result and runs. This limits variety but keeps the score independent of model output.

At startup the server loads validated choices from `AiDecision`. When the outcome, runs, phase and permitted reactions match a saved choice, the transaction writes the completed line immediately. The phase is the powerplay (overs 1–6), middle (7–15) or death (16–20).

A new combination gets a factual line while it waits. The primary worker reads up to six recent pending notes and four older ones. It groups identical requests, checks the response against the allowed reactions, then combines the choice with each ball’s own facts. A failed batch leaves uncached choices pending. Updates travel over the socket with the original delivery numbers.

The worker waits 6.5 seconds after each batch. Commentary and moderation can retry a transient failure once. Question routing and highlight selection make one attempt each. A provider quota error pauses the model for the indicated delay. With no delay specified, the server waits an hour for a daily limit or 30 seconds for other limits. Unfinished notes stay in PostgreSQL and survive a restart. The app keeps showing the recorded event while the provider is unavailable. A prolonged outage can leave a backlog.

The Note table uses `gemini-cache` when a validated reaction is reused, `pending` while queued, `gemini` after validation, `local` when no key was configured and `legacy` for older rows. At innings end Gemini can select three highlights from calculated facts. The line source alone does not establish who selected the highlights.

[questions.ts](src/questions.ts) uses the upper delivery cursor fixed by the API at the start of each question. Common queries run directly against the recorded game. For unfamiliar phrasing the model may select known statistic keys. Only server-calculated values reach the answer. Unsupported requests can be refused. Ambiguous phrasing can still select the wrong statistic.

PostgreSQL stores reaction choices by phase and outcome and highlight rankings by innings profile. Rankings contain three distinct indexes. Names and numbers always come from the current delivery. A failed ranking uses score, top scorer and boundaries without caching the failure.

## Quota and chat moderation

| Task | Attempts per Pacific day | Reused decision |
| --- | ---: | --- |
| Commentary | 120 | Reaction by scoring event and phase, stored in PostgreSQL |
| Highlights | 80 | Category order by innings profile, stored in PostgreSQL |
| Ask the match | 100 | Statistic keys for matching question and available fields, one hour in memory |
| Moderation | 150 | Verdict for identical text, one minute in memory |

[quota.ts](src/quota.ts) locks the shared attempt ledger before counting Pacific-day and rolling-minute usage. The transaction ends before the network request. Attempts count even when a provider times out. The server stops background requests once nine attempts have been made in the last 60 seconds. Chat and questions can use the remaining five slots up to 14. Each retry needs a reservation. The 450-attempt daily ceiling resets at midnight in Los Angeles. The ledger only counts attempts from servers sharing this database. Other clients of the same Google project can consume provider quota independently.

[quota-test.mjs](quota-test.mjs) simulates 16 days at the two-second target and reloads the decision cache daily. With seeded outcomes and successful mock replies, 691,200 deliveries and 5,712 innings took 19 commentary calls and 26 highlight calls. This excludes fan traffic and provider retries.

Chat uses a local abuse filter followed by Gemini when configured. A per-user lock protects a rolling limit of five accepted messages in ten seconds. Rejections return 422 for abuse, 429 for the limit or 503 when configured moderation cannot run.

## API reference

The first table lists public routes from the site root. Protected requests send `Authorization: Bearer <token>`. Passwords are hashed with Argon2id. The signed token identifies a user and expires after eight hours. Role checks use the current database record.

| Method and route | Request or result |
| --- | --- |
| GET /api/health | Returns an OK status for the HTTP process |
| GET /api/clock | Server time in milliseconds for the latency test |
| POST /api/auth/signup | name, email, password → token and user |
| POST /api/auth/login | email, password → token and user |
| GET /api/matches | Match list with latest delivery and provider status |

Prefix these HTTP routes with `/api/matches/demo`. Guests can read `/balls`, `/snapshot`, `/leaderboard` and `/chat` with GET. All others require a signed-in user, with admin checks on `/quota` and `/simulate`. The WebSocket connects separately at `/ws?matchId=demo&since=103`.

| Method and route | Request or result |
| --- | --- |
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

## Measured performance and limits

The [hosted test](README.md#load-test) on revision `3d3b748` measured 120 live deliveries on each of 50 sockets. The upper bounds were 308 ms at the 95th percentile and 451 ms for the slowest observation. The longest delivery interval was 2.282 seconds. The test also disconnected a client, checked missed deliveries against a connected peer and verified that live updates resumed.

A single instance can pause during deployment. One replacement left about 23 seconds between deliveries. Replay recovers committed balls a client missed. It cannot create deliveries while the simulator is down.
