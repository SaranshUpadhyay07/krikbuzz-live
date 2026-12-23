# Krikbuzz Live

A mobile-first, simulated T20 match centre. Mumbai Waves bat first against Delhi Falcons. All players and results are fictional. The match ID stays `demo` across game resets. Scores, chat and picks are stored in PostgreSQL.

## Run on this Windows laptop

Double-click **Start-Krikbuzz.cmd** in this folder or run `npm.cmd start` after building. Wait for “Krikbuzz Live on port 3000” and open [the match centre](http://127.0.0.1:3000). Use one running copy. Ctrl+C stops a foreground server. Register via **Sign in → New here? Create an account**. Use a test email and an eight-character or longer password.

## Fresh checkout

Use Node 22.21 or newer in the 22 series. In the repository root run

```sh
npm ci
npx prisma generate
npm run build
npm start
```

On first local launch with no .env or DATABASE_URL the runner creates an ignored .env file, a random JWT secret and VAPID keys. It hosts PGlite on 127.0.0.1 port 55432 with disk storage under .data and serves the React bundle and WebSocket from one Express process. Do not copy an empty .env.example over the generated file. PGlite is intended for a trusted local machine. Do not expose its port. Never commit .env or .data.

For development, stop the combined app first. Run `npm run db`, `npm run dev` and `npm run ui` in separate terminals. Visit the URL printed by Vite. After editing sources use `npm run build` before restarting the combined app.

### Configuration

* Add GEMINI_API_KEY to the backend .env and restart to enable Gemini. No keys belong in client code. GEMINI_MODEL overrides the default gemini-3.1-flash-lite. Confirm model access and billing before enabling continuous generation. At 2.5 seconds per ball expect about 1,440 commentary requests per hour, plus summaries, questions and chat. Only enable when authorized. Ball details, submitted chat and questions go to Google when enabled.
* Without a key the UI displays Local rules. Local commentary templates, a limited phrase matcher and a basic abuse filter allow offline development. They cannot replace live Gemini evaluation. With a key, a failed provider call triggers a 30-second cooldown for that feature. Stats and commentary still have local fallbacks. Chat fails closed during provider outages.
* For an admin demonstration sign up locally first. From a second terminal in this folder run `node admin.mjs your-own-test-email@example.com` using that registered email. Sign in again. Only promote a known account. The API rechecks roles in the database.
* Voice input depends on browser speech recognition and microphone permission. Wicket push requires browser support, notification consent, valid VAPID keys and localhost or HTTPS. Set VAPID_CONTACT to a real mailto contact before public use. Supported push hosts are allowlisted. The offline view requires a prior online visit to the built site.

## Demo sequence

1. Open two windows, one private. Check that both scores move together. Join as different fans.
2. Pick a bucket in one window. Watch it lock. After six legal balls compare the points and leaderboard. A precise pick gets 10, an adjacent pick gets 3 and the remaining pick gets 0.
3. Send a message. Try “you idiot” and check the rejection. Ask “Who is the top scorer?” and compare with Scorecard. Ask a weather question and look for refusal.
4. In browser developer tools use Offline, reload and inspect the saved scorecard. Restore networking. The score should catch up. Check the Network tab for /ws, seq and since.
5. Review [the interview guide](WALKTHROUGH.md) for design decisions and limitations.

## Verification

Run tests separately. They use a temporary isolated database on port 55433. Avoid running two copies simultaneously.

| Command | Scope |
| --- | --- |
| npm run check | Server and client TypeScript |
| npm test | Scoring, auth, roles, predictions, replay, chat, Q&A and 50 WebSocket clients |
| node ai-test.mjs | Mock Gemini responses, unsupported output and provider failure after build |
| node browser-test.mjs | Built site in headless Microsoft Edge, desktop, mobile, login, pick, chat, Q&A and offline reload |

Browser test screenshots go into playwright-report in this workspace. Use `node verify-live.mjs` with the local app running for an additional 50-client test with a deliberate disconnect. It compares event time to receipt time, so remote testing requires synchronized clocks. Run npm audit when preparing a release. Prisma 6 uses pinned overrides for deepmerge-ts and effect. Recheck those pins with any Prisma upgrade.

## HTTP and socket contract

Send JSON with Content-Type application/json. Include Authorization Bearer followed by the login token for protected actions. The actual header is `Authorization: Bearer <token>`. The prefix M below means /api/matches/demo.

| Method and path | Input and response |
| --- | --- |
| GET /api/health | status ok |
| POST /api/auth/signup | name, email, password → token and user |
| POST /api/auth/login | email, password → token and user |
| GET /api/matches | matches, latest delivery, AI mode |
| GET M/balls?since=103 | balls after 103 in order |
| GET M/snapshot | latest 60 balls, notes, chat, summary and public push key |
| POST M/predictions | innings, over, bucket and optional game. Use 0-5, 6-10 or 11+ |
| GET M/predictions | signed-in user's recent picks |
| GET M/leaderboard | top 100 for current game |
| GET or POST M/chat | recent messages or submit text |
| POST M/ask | question → answer |
| POST M/simulate | one extra delivery for admin |
| POST M/subscribe or M/unsubscribe | push subscription or endpoint |
| WS /ws?matchId=demo&since=103 | ball messages with seq, plus chat, ranking, commentary |

## Hosting options

No public deployment is needed to run locally. The evaluation checklist calls for a live link, so plan a persistent Node runtime with HTTP Upgrade support and managed PostgreSQL before final submission. A static upload alone cannot host the simulation. For an external empty database apply prisma/init.sql followed by prisma/live.sql once, configure DATABASE_URL and JWT_SECRET, then build and use `npm run serve` with HOST and PORT as required.

For the optional Docker topology, define a random URL-safe PG_PASSWORD and JWT_SECRET of at least 32 characters in .env. Run `docker compose up --build`. The first PostgreSQL initialization applies both schema files. Local ports 3000 and 3001 share PostgreSQL and Redis. Only the primary runs the simulator. Stop the standalone server before using these ports. Verify both instances receive each event and test reconnection through the actual proxy. This configuration has not been run on this machine.

Before public exposure add TLS, appropriate request and quota limits, origin controls, session hardening, backups, log retention and operational monitoring. Load-test from outside the hosting region and check WebSocket timeouts. No external submission or deployment is included.



## Ask the Match

The question endpoint freezes the latest seq and walks backwards through indexed delivery pages until the current game begins. It returns the seq used alongside the answer. The current innings is the default. Specify first innings or second innings to change scope. Try "who is the least scorer", "Which over was the most expensive?", "How many runs in the last 2 overs?", "Desai stats", or "What was the score after 5 overs?".

src/questions.ts builds the answer text from those records. Lowest score excludes players yet to face a ball and lists ties. Over rankings require six legal deliveries. A last-N delivery count includes extras. Gemini can select up to four known fact keys for unfamiliar wording. Generated prose and unknown keys never become statistics. The supported queries are bounded by the calculated facts, and ambiguous wording can still map to a different statistic. Re-run node questions-test.mjs after npm run build to check the analytics.
