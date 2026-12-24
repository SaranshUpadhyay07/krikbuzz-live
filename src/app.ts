import "dotenv/config";
import express from "express";
import { PrismaClient, Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import argon from "argon2";
import { advance, Delivery, buckets, points, ended } from "./match";
import { usage } from "./quota";
import * as ai from "./ai";
import { publish } from "./bus";
import * as push from "web-push";
export const db = new PrismaClient();
export const app = express();
const secret = process.env.JWT_SECRET || "";
if (secret.length < 32) throw Error("Set JWT_SECRET");
app.use(express.json({ limit: "8kb" }));
app.get("/api/health", (_, res) => res.json({ status: "ok" }));
app.get("/api/clock", (_, res) => {
  res.set("Cache-Control", "no-store").json({ time: Date.now() });
});

for (const action of ["signup", "login"]) {
  app.post("/api/auth/" + action, async (req, res) => {
    const { email, password, name } = req.body ?? {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 8 ||
      (action === "signup" &&
        (typeof name !== "string" || !name.trim() || name.length > 32))
    )
      return res.sendStatus(400);
    const key = email.toLowerCase();
    try {
      const user =
        action === "signup"
          ? await db.user.create({
              data: {
                email: key,
                name: name.trim(),
                hash: await argon.hash(password, { type: argon.argon2id }),
              },
            })
          : await db.user.findUnique({ where: { email: key } });
      if (
        !user ||
        (action === "login" && !(await argon.verify(user.hash, password)))
      )
        return res.sendStatus(401);
      res.json({
        token: jwt.sign({ sub: String(user.id) }, secret, { expiresIn: "8h" }),
        user: {
          id: user.id,
          name: user.name,
          email: key,
          role: user.admin ? "admin" : "fan",
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      )
        return res.sendStatus(409);
      throw e;
    }
  });
}

const matchId = "demo";
const latest = (tx: Prisma.TransactionClient = db) =>
  tx.ball.findFirst({ where: { matchId }, orderBy: { seq: "desc" } });
function read(row: any): Delivery | undefined {
  return row?.data?.players ? row.data : undefined;
}
function message(row: any) {
  return { type: "ball", matchId, seq: row.seq, ...row.data };
}
async function history(since: number, take: number) {
  const rows = await db.ball.findMany({
    where: { matchId, seq: { gt: since } },
    orderBy: { seq: take ? "desc" : "asc" },
    take,
  });
  return (take ? rows.reverse() : rows).map(message);
}

const pageSize = 64;
async function pageAfter(cursor: number) {
  const rows = await db.ball.findMany({
    where: { matchId, seq: { gt: cursor } },
    orderBy: { seq: "asc" },
    take: pageSize,
  });
  return rows.map(message);
}
// Share in-flight reads, releasing each page as soon as it resolves.
const reading = new Map<number, ReturnType<typeof pageAfter>>();
export async function* replay(cursor: number) {
  for (;;) {
    const key = cursor;
    if (!reading.has(key))
      reading.set(
        key,
        pageAfter(key).finally(() => reading.delete(key)),
      );
    const page = await reading.get(key)!;
    if (!page.length) return;
    cursor = page.at(-1)!.seq;
    yield page;
    if (page.length < pageSize) return;
  }
}
const lock = (tx: Prisma.TransactionClient) =>
  tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(9021)`;
let keys =
  process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY
    ? {
        privateKey: process.env.VAPID_PRIVATE_KEY,
        publicKey: process.env.VAPID_PUBLIC_KEY,
      }
    : undefined;
export async function configurePush() {
  // One identity across restarts and replicas. Never return the private key.
  if (!keys) {
    const pair = push.generateVAPIDKeys();
    await db.pushIdentity.createMany({
      data: [{ id: 1, ...pair }],
      skipDuplicates: true,
    });
    keys = await db.pushIdentity.findUniqueOrThrow({ where: { id: 1 } });
  }
  push.setVapidDetails(
    process.env.VAPID_CONTACT || "https://github.com/SaranshUpadhyay07",
    keys.publicKey,
    keys.privateKey,
  );
}
async function notify(body: string) {
  if (!keys) return;
  for (const s of await db.subscription.findMany()) {
    push
      .sendNotification(s.payload as unknown as push.PushSubscription, body, {
        TTL: 60,
      })
      .catch(async (e) => {
        if ([404, 410].includes(e.statusCode))
          await db.subscription.deleteMany({ where: { endpoint: s.endpoint } });
      })
      .catch(console.error);
  }
}
export async function tick(
  automatic = false,
  outcome?: Parameters<typeof advance>[1],
) {
  const row = await db.$transaction(async (tx) => {
    await lock(tx);
    const prev = await latest(tx);
    const old = read(prev);
    if (automatic && old && Date.now() - old.time < 1700) return null;
    const data = advance(old, outcome);
    if (!old && prev)
      data.state.game = data.window.game = (prev.data as any).state.game + 1;
    const { game, innings } = data.state;
    const cached = ai.cachedLine(data);
    const line = cached ?? ai.describe(data)[0];
    const source = cached
      ? "gemini-cache"
      : ai.configured
        ? "pending"
        : "local";

    // One round trip under the match lock. The note, over points and ball
    // either commit together or all roll back. Broadcast only after commit.
    const scoring = data.closed
      ? Prisma.sql`
      , scored AS (
        UPDATE "Prediction" SET points = CASE bucket
          WHEN '0-5' THEN ${points(data.overRuns, "0-5")}::int
          WHEN '6-10' THEN ${points(data.overRuns, "6-10")}::int
          WHEN '11+' THEN ${points(data.overRuns, "11+")}::int END
        WHERE game=${game} AND innings=${innings} AND "over"=${data.over}
          AND points IS NULL
      )`
      : Prisma.empty;
    const [note] = await tx.$queryRaw<{ seq: number }[]>`
      WITH ball AS (
        INSERT INTO "Ball" ("matchId", data)
        VALUES (${matchId}, ${JSON.stringify(data)}::jsonb)
        RETURNING seq
      ) ${scoring}
      INSERT INTO "Note" (seq,line,source)
      SELECT seq, ${line}, ${source} FROM ball RETURNING seq`;
    return { seq: note.seq, data, line, source };
  });
  if (!row) return;
  const ball = message(row);
  // Scores must reach fans even when the model takes several seconds.
  publish(ball);
  const b = read(row)!;
  if (b.result === "W") notify(ai.describe(b)[0]).catch(console.error);
  publish({
    type: "commentary",
    seq: row.seq,
    line: row.line,
    source: row.source,
    mode: ai.status,
  });
  if (ended(b.state))
    ai.summaryFor(b)
      .then(async (summary) => {
        const note = await db.note.update({
          where: { seq: row.seq },
          data: { summary },
        });
        publish({ type: "commentary", ...note, mode: ai.status });
      })
      .catch(console.error);
  return ball;
}

// Only the primary runs this worker. Read a few older jobs alongside live
// deliveries so a backlog cannot starve the match currently on screen.
export async function flushCommentary() {
  const pending = { source: "pending" };
  const recent = await db.note.findMany({
    where: pending,
    select: { seq: true },
    orderBy: { seq: "desc" },
    take: 6,
  });
  if (!recent.length) return 0;
  const older = await db.note.findMany({
    where: { ...pending, seq: { lt: recent.at(-1)!.seq } },
    select: { seq: true },
    orderBy: { seq: "asc" },
    take: 4,
  });
  const rows = await db.ball.findMany({
    where: { seq: { in: [...older, ...recent].map((n) => n.seq) } },
    orderBy: { seq: "asc" },
  });
  const lines = await ai.lines(
    rows.map((row) => ({ seq: row.seq, ball: read(row)! })),
  );
  for (const note of lines) {
    const saved = await db.note.updateMany({
      where: { seq: note.seq, ...pending },
      data: { line: note.line, source: note.source },
    });
    if (saved.count) publish({ type: "commentary", mode: ai.status, ...note });
  }
  return lines.length;
}
app.get("/api/matches", async (_, res) => {
  const row = await latest();
  res.json({
    matches: [{ id: matchId, latest: row ? message(row) : null }],
    ai: ai.status,
    pushKey: keys?.publicKey,
  });
});
const api = express.Router();
app.use(
  "/api/matches/:id",
  (req, res, next) =>
    req.params.id === matchId ? next() : res.sendStatus(404),
  api,
);
api.get("/balls", async (req, res) => {
  const since = Number(req.query.since ?? 0);
  if (!Number.isSafeInteger(since) || since < 0 || since > 2147483647)
    return res.sendStatus(400);
  // Stream the same JSON envelope even for a full match archive.
  res.type("json");
  let prefix = '{"balls":[';
  for await (const page of replay(since)) {
    if (res.destroyed) return;
    const chunk = prefix + page.map((ball) => JSON.stringify(ball)).join(",");
    prefix = ",";
    if (!res.write(chunk)) {
      await new Promise<void>((resolve) => {
        const done = () => {
          res.off("close", done);
          res.off("drain", done);
          resolve();
        };
        res.once("close", done);
        res.once("drain", done);
      });
      if (res.destroyed) return;
    }
  }
  res.end((prefix === "," ? "" : prefix) + "]}");
});
api.get("/snapshot", async (_, res) => {
  const balls = await history(0, 60);
  const notes = await db.note.findMany({ orderBy: { seq: "desc" }, take: 60 });
  const chat = await db.chat.findMany({ orderBy: { id: "desc" }, take: 60 });
  const summary = await db.note.findFirst({
    where: { summary: { not: Prisma.DbNull } },
    orderBy: { seq: "desc" },
  });
  res.json({
    balls,
    chat: chat.reverse(),
    notes,
    summary,
    ai: ai.status,
    pushKey: keys?.publicKey,
  });
});
api.get("/leaderboard", async (_, res) => {
  const game = read(await latest())?.state.game || 1;
  const leaderboard =
    await db.$queryRaw`SELECT u.id,u.name,COALESCE(SUM(p.points),0)::int AS points, COUNT(p.points)::int AS played FROM "Prediction" p JOIN "User" u ON p."userId"=u.id WHERE p.game=${game} GROUP BY u.id ORDER BY points DESC,u.id LIMIT 100`;
  res.json({ leaderboard, game });
});
api.get("/chat", async (_, res) =>
  res.json({
    messages: (
      await db.chat.findMany({ orderBy: { id: "desc" }, take: 60 })
    ).reverse(),
  }),
);
api.use(async (req, res, next) => {
  let id: number;
  try {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || "";
    id = Number(jwt.verify(token, secret).sub);
    if (!Number.isSafeInteger(id)) throw Error();
  } catch {
    return res.sendStatus(401);
  }
  const user = await db.user.findUnique({ where: { id } });
  if (!user) return res.sendStatus(401);
  res.locals.user = user;
  next();
});
api.get("/quota", async (_, res) => {
  if (!res.locals.user.admin) return res.sendStatus(403);
  res.json(await usage(db));
});
api.post("/simulate", async (_, res) => {
  if (!res.locals.user.admin) return res.sendStatus(403);
  res.json(await tick());
});
api.get("/predictions", async (_, res) => {
  const userId = res.locals.user.id;
  res.json({
    picks: await db.prediction.findMany({
      where: { userId },
      orderBy: { id: "desc" },
      take: 45,
    }),
  });
});
api.post("/predictions", async (req, res) => {
  const { game, innings, over, bucket } = req.body ?? {};
  if (
    !buckets.includes(bucket) ||
    ![1, 2].includes(innings) ||
    !Number.isInteger(over) ||
    over < 1 ||
    over > 20
  )
    return res.sendStatus(400);
  const saved = await db.$transaction(async (tx) => {
    await lock(tx);
    // The same lock guards tick(), so a first delivery cannot race this check.
    const window = read(await latest(tx))?.window || {
      game: 1,
      innings: 1,
      over: 1,
    };
    if (
      window.innings !== innings ||
      window.over !== over ||
      (game !== undefined && game !== window.game)
    )
      return null;
    return tx.prediction.create({
      data: { ...window, bucket, userId: res.locals.user.id },
    });
  });
  if (!saved) return res.status(409).json({ error: "That over is locked." });
  publish({ type: "ranking" });
  res.json(saved);
});
api.post("/ask", async (req, res) => {
  const q = req.body?.question;
  if (typeof q !== "string" || !q.trim() || q.length > 200)
    return res.sendStatus(400);
  // Freeze the upper cursor so a delivery cannot change the answer mid-query.
  const snapshot = await latest();
  const ball = read(snapshot);
  if (!snapshot || !ball)
    return res.json({
      answer: "Waiting for the first delivery.",
      ai: ai.status,
    });
  const game: Delivery[] = [];
  let cursor = snapshot.seq;
  pages: while (cursor > 0) {
    const page = await db.ball.findMany({
      where: { matchId, seq: { lte: cursor } },
      orderBy: { seq: "desc" },
      take: 128,
    });
    if (!page.length) break;
    for (const row of page) {
      const v = read(row);
      if (!v || v.state.game !== ball.state.game) break pages;
      game.push(v);
      cursor = row.seq - 1;
    }
  }
  res.json({
    answer: await ai.answer(q, ball, game.reverse()),
    seq: snapshot.seq,
    ai: ai.status,
  });
});
api.post("/chat", async (req, res) => {
  const text = req.body?.text;
  if (typeof text !== "string" || !text.trim() || text.length > 280)
    return res.sendStatus(400);
  const { id: userId, name } = res.locals.user;
  // Avoid paying for a verdict on a message we already know must be refused.
  // The locked check below still arbitrates simultaneous requests.
  if (
    (await db.chat.count({
      where: { userId, time: { gt: new Date(Date.now() - 10000) } },
    })) >= 5
  )
    return res
      .status(429)
      .json({ error: "Five messages per 10 seconds. Please wait." });
  const allowed = await ai.moderate(text);
  if (!allowed)
    return res.status(allowed === null ? 503 : 422).json({
      error:
        allowed === null
          ? "Moderation unavailable. Try again shortly."
          : "Please keep chat respectful.",
    });
  const saved = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(1,${userId}::int)`;
    if (
      (await tx.chat.count({
        where: { userId, time: { gt: new Date(Date.now() - 10000) } },
      })) >= 5
    )
      return null;
    return tx.chat.create({
      data: { userId, name, text: text.trim(), time: new Date() },
    });
  });
  if (!saved)
    return res
      .status(429)
      .json({ error: "Five messages per 10 seconds. Please wait." });
  publish({ type: "chat", ...saved });
  res.json(saved);
});
api.post("/subscribe", async (req, res) => {
  const { endpoint, keys: sub } = req.body ?? {};
  if (
    !keys ||
    typeof endpoint !== "string" ||
    !/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//i.test(
      endpoint,
    ) ||
    !sub?.auth ||
    !sub?.p256dh
  )
    return res.sendStatus(400);
  const payload = { endpoint, keys: sub };
  await db.subscription.upsert({
    where: { endpoint },
    create: { endpoint, payload },
    update: { payload },
  });
  res.sendStatus(204);
});
api.post("/unsubscribe", async (req, res) => {
  if (typeof req.body?.endpoint !== "string") return res.sendStatus(400);
  await db.subscription.deleteMany({ where: { endpoint: req.body.endpoint } });
  res.sendStatus(204);
});
app.use(
  express.static("dist", {
    setHeaders: (r) => r.setHeader("Cache-Control", "no-cache"),
  }),
);
app.use(((err, req, res, next) => {
  if (err.code === "P2002")
    return res.status(409).json({ error: "Already submitted." });
  if (err.status === 400 || err.status === 413)
    return res.sendStatus(err.status);
  console.error(err.code || err.name);
  res.sendStatus(500);
}) as express.ErrorRequestHandler);
