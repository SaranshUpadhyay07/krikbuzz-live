# Krikbuzz Live | January 12 interview guide

## Your opening demo

Open the match in two windows. Register two fans and choose different buckets for the same upcoming over. Explain why a wide adds a run but does not advance the legal ball count. Point out the order number in the socket messages. Take one window offline, bring it back and show the replay. Finish by comparing the top-scorer answer with the batting card.

## Follow one delivery

1. **src/server.ts** schedules one tick about every 2.5 seconds. The timer subtracts elapsed work from the delay. Watch for slow commits and event-loop stalls. Timers cannot guarantee deadlines.
2. **src/app.ts** takes a PostgreSQL transaction-scoped advisory lock. Admin simulation, automatic delivery generation and prediction writes all coordinate on the same lock. The database commit is the point that makes a ball visible. The same transaction awards points on closure of an over.
3. **src/game.ts** updates legal balls, wickets, strike and free hits. **src/match.ts** derives batter statistics, next prediction window and the current innings facts. A six-ball over counts legal deliveries. A wide or no-ball still gets a sequence number. A free hit suppresses simulated bowler wickets. This T20 model excludes byes, run-outs, weather, super overs and complex extras.
4. **src/bus.ts** pushes locally and optionally through Redis. **src/hub.ts** sends ordered JSON messages. Every browser can display the score before commentary arrives. **src/ai.ts** processes the same delivery asynchronously and publishes a separate note keyed by seq.
5. **client/main.tsx** starts from a recent snapshot, saves up to 60 deliveries locally and listens for new events. The scorecard comes from the latest complete innings state. The UI limits the visible feed to recent balls. The full history is available through the balls API.

## Three questions the brief calls out

### How does a reconnecting fan catch up?

The client supplies the last received seq. The server installs a temporary live buffer before reading history. It fetches seq greater than the cursor in ascending order, drains buffered events and skips any ball at or below the last sent seq. A ball committed while the history query runs can appear in both sources. Deduplication handles that overlap. Two clients with the same cursor can share an in-flight history query. SQL sequences can have gaps, so never assume every integer exists. A new page starts from a snapshot. A dropped socket resumes from its cursor.

Practice by running `node verify-live.mjs`. Explain why sending history before subscribing to live updates could lose a delivery. Also explain why unrestricted history from zero eventually needs pagination and backpressure.

### How do you prevent invented numbers?

The backend computes facts from saved simulation state. Gemini classifies the question, then the server returns only a value from the allowed fact map. Unknown keys are refused. For commentary, the server sends a batch of recorded events. Gemini selects a permitted reaction for each sequence key. The server checks all keys and combines each reaction with its original outcome. Summaries select three indices from verified highlights. This sacrifices variety to constrain output. A classifier can still misunderstand the user. Local rules cover fewer questions. Try “How many sixes?” then “Who will win tomorrow?”

### What breaks first at 100,000 fans?

Measure outbound bandwidth, pending socket buffers, CPU spent serializing and connection count first. At a hypothetical 2 KB per event and 100,000 fans, a single ball is about 200 MB before protocol overhead. At 2.5-second intervals this averages about 80 MB/s for scores alone. Replaying old history after a mass reconnect can hit PostgreSQL much harder than steady-state traffic. Serialize once per event, shard WebSocket connections across replicas, cache recent immutable events and paginate earlier history. Set slow-client policies. Redis Pub/Sub distributes events but lacks durable replay. Use a transactional outbox or stream for reliable recovery after process or broker failure. Current Redis mode relies on one active simulator, without automatic failover. Leaderboard refreshes on many clients can cause another traffic spike. Broadcast cached standings in production.

## Other questions to practise

* **Why a unique constraint?** Two tabs may submit simultaneously. The compound key combines game, innings, over and fan. A race can lead to only one successful insert. Public signup ignores admin fields.
* **How do overs lock?** Before over 7 begins the window points at 7. Once its first delivery commits, even a wide, the window advances. Final-over predictions can target the following innings. An unfinished over closes on innings completion. Scores use 10 for the correct bucket, 3 for a neighbouring bucket and 0 otherwise.
* **How does moderation work?** A local abuse check rejects obvious insults. Configured Gemini reviews other text. Rejections return 422. Provider failure returns 503. A per-user lock protects the sliding count of five accepted messages over ten seconds. Public release also needs throttling before the model call to limit costs.
* **What is stored?** User password hashes, delivery snapshots, predictions, chat, commentary and subscriptions. Bearer tokens expire after eight hours. The current browser uses local storage, so XSS prevention and a stronger production session strategy matter.
* **Which checks are real?** Demonstrate npm test, the local live test and the Edge smoke test. Distinguish mocked Gemini tests from live service verification. Do not claim production performance or browser notification delivery without measuring it.

## Study path after Lecture 4

| Session | Read and trace | Exercise |
| --- | --- | --- |
| 5 · SQL | prisma/schema.prisma, prisma/live.sql and [PostgreSQL tutorial](https://www.postgresql.org/docs/current/tutorial.html) | Explain the compound indexes and rewrite the replay query in SQL. |
| 6 · Auth | src/app.ts and [Express middleware](https://expressjs.com/en/guide/using-middleware.html) | Trace 401 vs 403 and duplicate email 409. |
| 7 · Simulation | src/game.ts, src/match.ts | Work through 5 legal balls, a wide, a no-ball and a free hit. |
| 8 · Testing | test.mjs and [Git basics](https://git-scm.com/book/en/v2/Git-Basics-Getting-a-Git-Repository) | Predict which assertion fails if gt becomes gte. |
| 9 · Networking | src/hub.ts, verify-live.mjs and [event loop talk](https://www.youtube.com/watch?v=8aGhZQkoFbQ) | Draw the reconnect race on paper. |
| 10 · React | client/main.tsx, client/style.css and [React quick start](https://react.dev/learn) | Follow one socket message to a rendered score. |
| 11 · Gemini | src/ai.ts, ai-test.mjs and [Gemini text generation](https://ai.google.dev/gemini-api/docs/text-generation) | Add a mock invalid answer and verify refusal. |
| 12 · Operations | Dockerfile, compose.yaml, public/sw.js | Explain the duties of the primary, secondary, PostgreSQL, Redis and service worker. |

Finish with a timed ten-minute mock interview. Use the actual project and show one failure path as well as the happy path.
