# Krikbuzz Live

A live match centre for a simulated T20 between Mumbai Waves and Delhi Falcons. Open it in two browser windows, make different predictions and watch the same over unfold. Disconnect one window for a few balls, then bring it back online. It will pick up from the last delivery it received.

The match runs on the server, even when nobody has the page open. Both squads are fictional. There’s no external cricket feed.

## Run it locally

Use Node.js 22.21 or later in the 22.x series. Run these commands from the repository root, with no `.env` file on a fresh checkout.

```sh
npm ci
npx prisma generate
npm run build
npm start
```

Open [localhost on port 3000](http://127.0.0.1:3000). On Windows, `Start-Krikbuzz.cmd` also handles a fresh checkout. Use one startup method at a time.

The first run creates a local `.env` with a random signing secret and notification keys. A local PostgreSQL build (PGlite) stores the match in `.data/`. Neither folder contents nor credentials belong in Git. No separate database installation is needed.

## Try a match

1. Watch the feed as a guest. Open **Sign in → Create an account** to make a prediction, chat or ask a question.
2. Pick **0–5**, **6–10** or **11+** before the next over starts. A correct pick earns 10 points. A neighbouring bucket earns 3. Check the leaderboard after the over closes.
3. Ask “Who scored least in over 9?” once that over has been played. The result excludes extras and identifies tied batters. Compare the answer with the delivery log.
4. Reload the built site offline after one online visit. You can still read the last saved scorecard. Voice questions need browser speech recognition. Wicket notifications need permission and a supported push service.

To test admin controls, register a local account, then run `node admin.mjs your-email@example.com` in a second terminal and sign in again. Only promote an account you control. The server checks the stored role on every protected request.

## Enable Gemini

Add `GEMINI_API_KEY` to the generated `.env` and restart. The default model is `gemini-3.1-flash-lite`. Override it with `GEMINI_MODEL` if needed. The selected model must support structured JSON responses.

Gemini chooses the reaction for each distinct combination of delivery outcome and phase. The server saves these choices in PostgreSQL and applies them to matching balls, with the actual batter and runs from the scorer. The worker checks for new combinations 6.5 seconds after each batch finishes. For innings highlights, Gemini ranks categories for a profile based on the finish, pace, boundaries and individual milestones. The app fills the three slots with the current innings figures. Neither cache contains user text or credentials.


Match questions reuse the model’s choice of statistic for up to an hour when the question and available fields match. The server reads the numbers from the current match on every request. Chat checks the five-message limit before moderation and again inside the database transaction. Identical text shares a moderation verdict for one minute. Provider failures are never cached as approvals. Each new profile needs one successful selection. The quota ledger covers this database only. Other clients using the same Google project and traffic before the upgrade are outside its counts.

The app reserves at most 450 attempts per Pacific day (120 commentary, 80 summaries, 100 question routing, 150 moderation). A rolling minute allows 14 attempts, with background work stopping at nine. Every retry needs its own reservation. Signed-in admins can inspect GET /api/matches/demo/quota. Check AI Studio for the actual project totals. Keep the same project key through the demo.

Without a key, the app uses local commentary, pattern matching and a basic chat filter. With a configured key, moderation fails closed if the provider is unreachable. Inspect the `notes` array in [the snapshot](http://127.0.0.1:3000/api/matches/demo/snapshot) to check the source of each line. A pending line shows the recorded event while it waits for Gemini. The current provider status alone cannot tell you how earlier balls were handled.

## Development and tests

For hot reload, stop the combined process after the first local run. Start `npm run db`, `npm run dev` and `npm run ui` in separate terminals. Open the URL printed by Vite. Rebuild before returning to `npm start`.

| Command | What it checks |
| --- | --- |
| `npm run check` | Server and client types |
| `npm test` | Scoring, HTTP contract, roles, chat, prediction races, replay and 50 sockets |
| `node questions-test.mjs` | Match statistics, ties, over-specific answers and refusals |
| `node quota-test.mjs` | Limits, Pacific reset and a seeded 16-day simulation with mocked replies and database cache reloads |
| `node ai-test.mjs` | Mock provider responses, invalid output, retries and rate limits |
| `node browser-test.mjs` | Microsoft Edge desktop and mobile flows, including an offline reload |
| `node verify-live.mjs` | A running local server with 50 fans and a deliberate disconnect |

Build before running the standalone tests. Run the API and browser tests separately because both use port 55433 for an isolated database. For a hosted check, pass the base URL to `verify-live.mjs`. Append a sample count to test longer, for example `node verify-live.mjs https://example.com 120`. The script bounds clock differences using the server clock endpoint.

## Running with PostgreSQL and Redis

Set a random URL-safe `PG_PASSWORD` and a `JWT_SECRET` of at least 32 characters in the local environment. Stop the standalone app and run `docker compose up --build`. The two servers listen locally on ports 3000 and 3001. Only the primary generates deliveries.

For a separate empty PostgreSQL database, apply `prisma/init.sql`, `prisma/live.sql` and `prisma/commentary.sql` in that order. Existing databases with the live tables need just the last script. Set `DATABASE_URL`, `JWT_SECRET`, `HOST` and `PORT`, then run `npm run serve` after building. Configure a WebSocket-capable proxy and HTTPS for public access. Set VAPID_CONTACT to your contact URL or mailto address. Without an explicit VAPID key pair, the server creates one in the private PushIdentity table. Protect database backups like other credentials. Changing the key pair requires a fresh browser subscription.

See [Architecture](architechture.md) for the request flow, API contract and trade-offs.
