import assert from "node:assert/strict";
import request from "supertest";
import { createRequire } from "node:module";
import "tsx/cjs";
process.env.GEMINI_API_KEY = "";
process.env.VAPID_PUBLIC_KEY = process.env.VAPID_PRIVATE_KEY = "";
process.env.TEST_DB = "1";
process.env.DATABASE_URL =
  "postgresql://postgres:postgres@127.0.0.1:55433/postgres?connection_limit=1";
process.env.JWT_SECRET = "x".repeat(48);
await import("./local.mjs");
const require = createRequire(import.meta.url);
const { app, db, tick } = require("./src/app.ts");
const { deliver, start } = require("./src/game.ts");
try {
  let s = { ...start, legal: 5 };
  for (const outcome of ["wd", "nb"]) s = deliver(s, outcome).state;
  assert.equal(s.legal, 5);
  assert.equal(s.total, 2);
  assert.equal(deliver(s, 4).overs, "1.0");
  assert.equal(deliver(s, "W").state.wickets, 0);
  assert.equal(
    deliver({ ...start, legal: 120, total: 99 }, 1).state.target,
    100,
  );
  assert.equal(
    deliver({ ...start, innings: 2, target: 2, total: 2 }, 1).state.game,
    2,
  );
  const api = request(app);
  await require("./src/app.ts").configurePush();
  const identity = await db.pushIdentity.findUniqueOrThrow({
    where: { id: 1 },
  });
  const snapshot = await api.get("/api/matches/demo/snapshot").expect(200);
  assert.equal(snapshot.body.pushKey, identity.publicKey);
  assert.ok(!snapshot.text.includes(identity.privateKey));
  await api.get("/api/health").expect(200, { status: "ok" });
  const body = {
    email: "test@example.com",
    password: "test-pass",
    name: "Sam",
    admin: true,
  };
  const signup = await api.post("/api/auth/signup").send(body).expect(200);
  assert.equal(signup.body.user.role, "fan");
  await api.post("/api/auth/signup").send(body).expect(409);
  const login = await api.post("/api/auth/login").send(body).expect(200);
  const path = "/api/matches/demo/";
  const simulate = () =>
    api
      .post(path + "simulate")
      .set("Authorization", "Bearer " + login.body.token);
  const quota = () =>
    api.get(path + "quota").set("Authorization", "Bearer " + login.body.token);
  await quota().expect(403);
  await simulate().expect(403);
  await db.user.update({ where: { email: body.email }, data: { admin: true } });
  assert.equal((await quota().expect(200)).body.daily, 450);
  await simulate().expect(200);
  await tick();
  await tick();
  const replay = await api.get(path + "balls?since=1").expect(200);
  assert.deepEqual(
    replay.body.balls.map((b) => b.seq),
    [2, 3],
  );
  console.log("Scoring, auth, permissions and replay passed");
  await integration({ api, db, app, tick, login, require });
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}

async function integration({ api, db, app, tick, login, require }) {
  const { hub } = require("./src/hub.ts");
  const { points } = require("./src/match.ts");
  assert.deepEqual(
    ["0-5", "6-10", "11+"].map((p) => points(12, p)),
    [0, 3, 10],
  );
  const base = "/api/matches/demo/";
  const post = (path, body) =>
    api
      .post(base + path)
      .set("Authorization", "Bearer " + login.body.token)
      .send(body);
  await api.get(base + "balls?since=-1").expect(400);
  await api.post(base + "simulate").expect(401);
  await api.get("/api/matches/xxx/balls").expect(404);
  await post("chat", { text: "you idiot" }).expect(422);
  for (let i = 0; i < 5; i++)
    await post("chat", { text: "great shot" }).expect(200);
  await post("chat", { text: "sixth" }).expect(429);
  const q = await post("ask", { question: "What is the score?" }).expect(200);
  assert.match(q.body.answer, /Mumbai Waves/);
  assert.match(
    (await post("ask", { question: "What is the weather?" })).body.answer,
    /only answer/,
  );
  const pick = { innings: 1, over: 2, bucket: "11+" };
  const both = await Promise.all([
    post("predictions", pick),
    post("predictions", pick),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  await post("predictions", { ...pick, over: 1 }).expect(409);
  let b;
  do {
    b = await tick(false, 0);
  } while (b.state.legal < 6);
  await tick(false, "wd");
  await post("predictions", pick).expect(409);
  for (let i = 0; i < 6; i++) await tick(false, 2);
  assert.equal(
    (await api.get(base + "leaderboard").expect(200)).body.leaderboard[0]
      .points,
    10,
  );
  await api.get(base + "snapshot").expect(200);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  hub(server);
  const WS = require("ws");
  const seed = await db.ball.findFirstOrThrow();
  await db.ball.createMany({
    data: Array.from({ length: 130 }, () => ({
      matchId: "demo",
      data: seed.data,
    })),
  });
  const expected = (
    await db.ball.findMany({ select: { seq: true }, orderBy: { seq: "asc" } })
  ).map((b) => b.seq);
  const archive = await api.get(base + "balls?since=0").expect(200);
  assert.deepEqual(
    archive.body.balls.map((b) => b.seq),
    expected,
  );
  await new Promise((resolve, reject) => {
    const socket = new WS(
      "ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo&since=0",
    );
    const timer = setTimeout(() => reject(Error("Replay timed out")), 8000);
    const seen = [];
    socket.on("error", reject);
    socket.on("message", (buf) => {
      seen.push(JSON.parse(buf).seq);
      if (seen.length === expected.length) {
        clearTimeout(timer);
        socket.terminate();
        assert.deepEqual(seen, expected);
        resolve();
      }
    });
  });
  const last = (await db.ball.findFirst({ orderBy: { seq: "desc" } })).seq;
  const clients = await Promise.all(
    Array.from(
      { length: 50 },
      () =>
        new Promise((resolve, reject) => {
          const socket = new WS(
            "ws://127.0.0.1:" +
              server.address().port +
              "/ws?matchId=demo&since=" +
              (last - 2),
          );
          const received = [];
          socket.on("message", (buf) => {
            const data = JSON.parse(buf);
            if (data.type === "ball")
              received.push([data.seq, performance.now()]);
          });
          socket.on("open", () => resolve({ socket, received }));
          socket.on("error", reject);
        }),
    ),
  );
  let worst = 0;
  for (let i = 1; i <= 5; i++) {
    const t = performance.now();
    await tick(false, 1);
    while (
      clients.some((c) => c.received.length < 2 + i) &&
      performance.now() - t < 1500
    )
      await new Promise((r) => setTimeout(r, 5));
    for (const c of clients) {
      assert.deepEqual(
        c.received.map((v) => v[0]),
        Array.from({ length: 2 + i }, (_, j) => last - 1 + j),
      );
      worst = Math.max(worst, c.received.at(-1)[1] - t);
    }
  }
  assert.ok(worst < 1000, "slowest " + worst);
  console.log(
    "50 sockets: 2 replayed + 5 live each. Worst local latency " +
      Math.ceil(worst) +
      " ms",
  );
  clients.forEach((c) => c.socket.terminate());
  server.close();
}
