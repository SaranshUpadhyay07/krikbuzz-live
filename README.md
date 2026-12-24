# Krikbuzz Live

**[Wanna see how the backend works? Here's the implementation.](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/backend/)**

[Open the live match](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/) · [Bonus features](#bonus-features) · [Run locally](#run-locally) · [Architecture and API](architecture.md) · [Load test](#load-test)

Mumbai Waves are 88/2. The last six deliveries include a wide, so the board still reads 7.5 overs. Can Delhi Falcons keep the next over under six runs?

Krikbuzz Live runs a simulated T20 between two fictional teams. The server bowls a ball roughly every two seconds, even with no viewers. When the chase ends, a new game starts under the same match ID, `demo`.

![Desktop match centre showing Mumbai at 88/2, the six deliveries including a wide, a saved prediction and fan chat](docs/screenshots/match-centre.png)

*Screenshots come from one local game with fictional fans and Gemini switched off. The live demo runs on Northflank with Gemini enabled.*

## Try a match

Open the [demo](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/) in two windows. Guests can follow the score, read the feed and check the leaderboard. To participate, choose **Sign in → New here? Create an account**. Use a display name, an email and a password of at least eight characters.

1. **Follow an over.** The scoreboard shows the batters, bowler, current run rate and chase equation. **Feed** lists recent balls, newest first. **Scorecard** shows the batting figures and extras. A wide or no-ball adds a run without advancing the legal ball count.
2. **Make a prediction.** Choose **0–5**, **6–10** or **11+** in **Predict & win**. Each fan gets one pick per over. The first delivery locks it, even if that delivery is a wide. Check **Leaderboard** when the over ends.
3. **Send a message.** Open **Fan chat** and watch the message appear in the second window. Each fan can post five messages per ten seconds. The server checks for abuse before broadcasting.
4. **Check a statistic.** In **Ask the match**, try “Who is the top scorer?” and compare the answer with **Scorecard**. After over nine, try “Who scored least in over 9?” Extras don't count towards a batter's runs. A question about a future over should get no invented score.
5. **Watch an innings change.** Expand **Last innings highlights** in the feed to see three facts from the completed innings. The leaderboard follows the current game.

In the example below, over seven produced 14 runs. Aditi picked **11+** and earned 10 points. Kabir picked the adjacent range **6–10** for 3 points. Meera picked **0–5** for 0. In the next over, S. Kale's 47 is the same figure shown on the batting card.

| Standings after over seven | Ask the match at 7.5 overs |
| --- | --- |
| ![Leaderboard showing Aditi with 10 points, Kabir with 3 and Meera with 0](docs/screenshots/leaderboard.png) | ![Top scorer question answered with S. Kale on 47 runs, with the microphone beside the input](docs/screenshots/ask.png) |

## Bonus features

### Wicket notifications

Sign in, click the **bell** beside your name and allow **Notifications** for the site. Wait for “Wicket alerts enabled on this device.” Switch to another tab and leave the browser running. At the next wicket, look for **Wicket! • Krikbuzz Live** in your device's notification centre. Clicking the alert opens the match. Click the bell again to unsubscribe.

The confirmation means the server saved the subscription. If no banner appears, check the site's notification permission, your operating system's notification settings and Do Not Disturb. On Windows, press **Win + N** to check notification history. Web Push needs a supported browser and HTTPS or localhost.

### Voice questions

In **Ask the match**, tap the **microphone**, allow microphone access and wait for **Listening…**. Say “How many sixes?” Review the transcript, edit it if needed, then press **Send**. Speech fills the question box. The answer appears as text.

When Chrome offers **Download on-device speech**, you can install the English language pack and dictate locally. Otherwise, recognition depends on your browser's speech service. Typed questions work without microphone access. The match server still needs a connection to answer.

### Offline scorecard

Visit the live site once while online. Wait for **Live now**, then take the browser offline and reload. Look for **Offline · saved score** and open **Scorecard**. Restore the connection and watch the score catch up.

The [service worker](public/sw.js) caches the built app. The browser keeps the latest 60 deliveries, including the batting figures. The saved score stays readable while chat, predictions and questions wait for a connection. Use the hosted site or the production build for this test. The Vite development server skips service worker registration.

| Saved match on mobile | Batting card while offline |
| --- | --- |
| <img src="docs/screenshots/mobile.png" alt="Offline indicator and saved 88/2 score on a phone-sized screen" width="285"> | <img src="docs/screenshots/offline.png" alt="Offline batting card showing S. Kale on 47 from 18 balls and one extra" width="285"> |

## Architecture

[Follow a delivery through the backend](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/backend/). Pick a step to inspect its inputs and outputs, or pause the live event stream for a few balls and resume to see replay in action. No account needed.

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

The TypeScript server saves the delivery, its initial commentary and any points due before broadcasting. A slow Gemini response can delay a commentary update without holding up the score. The match simulator uses simplified dismissals and extras. It doesn't model byes, run-outs, rain adjustments or super overs.

**Reconnect example.** A phone that last saw delivery 103 reconnects to `/ws?matchId=demo&since=103`. The hub buffers new arrivals while it reads later deliveries from PostgreSQL. It sends the saved rows in order, then drains the buffer and skips duplicates. This also works across innings because the sequence keeps increasing. A fresh page starts with a recent snapshot.

The [architecture notes](architecture.md) cover the transaction lock, [API routes](architecture.md#api-reference), replay and scaling trade-offs. Northflank runs one application instance. The [Compose setup](compose.yaml) runs two locally.

## Load test

On [revision 3d3b748](https://github.com/SaranshUpadhyay07/krikbuzz-live/commit/3d3b748), 50 WebSocket clients connected to the public Northflank URL and followed 120 measured deliveries each.

| Measurement | Result |
| --- | ---: |
| Client-delivery observations | 6,000 |
| 95th percentile latency, upper bound | 308 ms |
| Maximum latency, upper bound | 451 ms |
| Longest interval between simulated balls | 2.282 s |
| Intervals over three seconds | 0 |
| Same ordered sequence on all clients | Passed |
| Disconnect, replay missed balls and resume live | Passed |

[The test](verify-live.mjs) samples the server clock to bound the time difference between client and server. These results describe one uninterrupted run. During a separate deployment, replacing the single container left a gap of about 23 seconds.

```sh
node verify-live.mjs https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/ 120
```

## Run locally

Use Node.js 22.21 or later in the 22.x series. On a fresh checkout, start in the repository root without a pre-existing `.env` or `DATABASE_URL`.

```sh
npm ci
npx prisma generate
npm run build
npm start
```

Open [localhost on port 3000](http://127.0.0.1:3000). On Windows, [Start-Krikbuzz.cmd](Start-Krikbuzz.cmd) also handles a fresh checkout. Use one startup method at a time.

On first launch, [run.mjs](run.mjs) creates a local `.env` with a random signing secret and VAPID keys. PGlite stores the match in `.data/`. Keep both out of Git. A separate PostgreSQL installation and Gemini key are optional for local development.

**Admin controls.** Register a local account you control. In a second terminal, run `node admin.mjs your-email@example.com` with that account's email, then sign in again. The server checks the stored role for protected actions. A fan cannot simulate a delivery or inspect the quota ledger.

### Gemini and request limits

Add `GEMINI_API_KEY` to the generated `.env` and restart. For hosted deployments, use a runtime secret. The default model is `gemini-3.1-flash-lite`. Set `GEMINI_MODEL` to override it with a model that supports structured responses. With Gemini enabled, chat messages and questions may be sent to the provider.

| Feature | How the app uses Gemini | Daily attempt limit |
| --- | --- | ---: |
| Commentary | Chooses a permitted reaction for a delivery outcome and phase. The scorer supplies the name and runs. | 120 |
| Innings highlights | Ranks three categories for a similar innings profile. The server fills in fresh figures. | 80 |
| Ask the match | Common questions use local calculations. Gemini can map other wording to known statistics. | 100 |
| Fan chat | A local abuse filter runs first. Gemini checks the remaining messages. | 150 |

PostgreSQL stores validated reaction choices and highlight rankings across restarts. Question interpretations can be reused for one hour when the available statistics match. Each answer reads the current game. Identical chat text can share a verdict for one minute.

[The quota ledger](src/quota.ts) allows 450 attempts per Pacific day and 14 per rolling minute. Background work stops at nine attempts in the last minute, leaving five slots for interactive requests. Retries count. Admins can check `GET /api/matches/demo/quota`. The ledger only covers attempts from servers sharing this database.

Without a key, the app uses local commentary, question matching and a basic chat filter. If configured moderation becomes unavailable, chat returns HTTP 503 and the message stays unpublished. Abuse returns 422 and rate-limited messages return 429. The [live snapshot](https://p01--krikbuzz-live--b5k47tnyzfpq.code.run/api/matches/demo/snapshot) shows the source of each recent note, including pending and cached reactions.

### PostgreSQL and Redis

For a separate two-server demo, stop the local app, set a random URL-safe `PG_PASSWORD` and a `JWT_SECRET` of at least 32 characters, then run `docker compose up --build`. Open [port 3000](http://127.0.0.1:3000) and [port 3001](http://127.0.0.1:3001). The primary simulates deliveries. The secondary sets `SIMULATOR=off`. Redis distributes events between hubs and PostgreSQL supplies replay.

For an empty PostgreSQL database, apply [init.sql](prisma/init.sql), [live.sql](prisma/live.sql) and [commentary.sql](prisma/commentary.sql) in order. Existing databases with the live tables need only the last script. Set `DATABASE_URL`, `JWT_SECRET`, `HOST` and `PORT`, build and run `npm run serve`. Use HTTPS and a proxy that supports WebSockets.

Set `VAPID_CONTACT` to a contact URL or mailto address. Supply `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` together, or let the server create a pair in the private `PushIdentity` table. Protect database backups and resubscribe browsers if you rotate those keys.

## Development and tests

For hot reload, stop the combined process after the first run. Start `npm run db`, `npm run dev` and `npm run ui` in separate terminals. Rebuild before returning to `npm start`.

Run the tests **one at a time** after building. The API, quota and browser suites share port 55433 for isolated databases.

| Command | Coverage |
| --- | --- |
| `npm run check` | Server and client types |
| `npm test` | Scoring, HTTP routes, roles, chat, prediction races, replay and 50 sockets |
| `node questions-test.mjs` | Match statistics, ties, over-specific answers and refusals |
| `node ai-test.mjs` | Mock provider responses, invalid output, retries and moderation |
| `node quota-test.mjs` | Concurrent reservations, daily reset and 16 simulated days with mocked replies and cache reloads |
| `node browser-test.mjs` | Edge desktop and mobile layouts, sign-in, predictions, chat, simulated speech errors, offline reload and recovery |
| `node verify-live.mjs` | A running local server with 50 clients and a deliberate disconnect |
