# Krikbuzz Live | Day 1 lab

Open this folder in VS Code. Node 22 and packages are already set up here. For a fresh checkout run npm ci and npx prisma generate. Create .env with DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres?connection_limit=1 and a separate JWT_SECRET line with a random 48-byte hex value. Never commit .env.

## Run locally
1. In terminal A run `npm.cmd run db`. Wait for Local database ready. PGlite stores data in .data and listens on loopback only. Use dummy credentials for this lab.
2. In terminal B run `npm.cmd run dev`. Open http://127.0.0.1:3000/api/health then http://127.0.0.1:3000/api/matches. Refresh after three seconds.
3. Run `npm.cmd test` for isolated checks on port 55433 and `npm.cmd run check` for TypeScript checks. Stop each running service with Ctrl+C.

## Read the code in this order
1. [Node refresher](https://www.youtube.com/watch?v=ENrzD9HAZK4) and [Express Hello World](https://expressjs.com/en/starter/hello-world/). In src/server.ts listen opens port 3000. In src/app.ts app.get matches an HTTP method and path. req carries incoming data. res.json serializes an object and ends the response. The underscore names an unused parameter. Health checks the server only.
2. [TypeScript everyday types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html). In src/game.ts as const keeps the exact permitted outcomes. The spread copies the previous score so you can test deliver without a server. At 5 legal balls a wide adds one run and leaves overs at 0.5. A legal single then changes overs to 1.0. Two strike changes cancel each other. Overs are cricket notation. Run rate uses total times six divided by legal balls.
3. [PostgreSQL tutorial](https://www.postgresql.org/docs/current/tutorial.html). Compare prisma/schema.prisma with prisma/init.sql. User.email is unique even if two requests race. Ball.seq gives each event an ordered identifier. The compound index supports filtering by match then sequence. A JSON snapshot makes restart simple but costs storage. The local initializer runs once and does not migrate existing tables.
4. [Promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises). Trace simulate to tick. Await pauses this function while Node can handle other requests. The transaction locks the scoring step, reads the latest score and saves one new delivery. A failure rolls back the write. The timer schedules another attempt 2.5 seconds after completion. Slow writes can exceed three seconds.
5. In src/app.ts trace signup then login. Argon2id hashes the password. Login verifies the hash. JWT signs the user ID. The simulate route verifies the token and reads admin from the database. Read test.mjs to see why sending admin=true during signup fails to grant privileges.

## Practice
Open /api/matches/demo/balls?since=0 and note the last seq. Substitute it for 0 after a few seconds. Why use gt instead of gte? Change gt to gte locally, run the tests and restore gt. The replay test should detect a duplicate.

## Scope
Single local simulator, numbered batters, simplified extras and wickets. No deployed service, UI, WebSocket, predictions, chat or Gemini yet. Review Prisma CLI dependency advisories before deployment.
