import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
Object.assign(process.env, {
  GEMINI_API_KEY: "stub",
  TEST_DB: "1",
  DATABASE_URL:
    "postgresql://postgres:postgres@127.0.0.1:55433/postgres?connection_limit=1",
});
await import("./local.mjs");
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const { quotaDay, reserve, decisionStore } = require("./build/quota.js");
const { advance, ended, facts } = require("./build/match.js");
const ai = require("./build/ai.js");
try {
  let now = Date.parse("2026-12-27T07:57:00Z");
  const attempt = (kind) => reserve(db, kind, () => now);
  const burst = await Promise.all(
    Array.from({ length: 12 }, () => attempt("commentary")),
  );
  assert.equal(burst.filter(Boolean).length, 9);
  for (let i = 0; i < 5; i++) assert(await attempt("chat"));
  assert.equal(await attempt("ask"), false);
  now += 61000;
  assert(await attempt("ask"));
  const day = quotaDay(now);
  await db.$executeRaw`INSERT INTO "AiAttempt" (day,kind,"at") SELECT ${day},'chat',0 FROM generate_series(1,145)`;
  assert.equal(await attempt("chat"), false);
  await db.$executeRaw`INSERT INTO "AiAttempt" (day,kind,"at") SELECT ${day},'ask',0 FROM generate_series(1,290)`;
  assert.equal(await attempt("summary"), false);
  now = Date.parse("2026-12-27T08:00:00Z");
  assert.notEqual(quotaDay(now), day);
  assert(await attempt("chat"));
  console.log(
    "Concurrent budget, reserved interactive slots, daily caps and Pacific reset passed",
  );
  let seed = 901;
  Math.random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  let calls = 0,
    summaryCalls = 0,
    seq = 0,
    innings = 0,
    b;
  const store = decisionStore(db);
  const load = () => ai.configureDecisions({ ...store, reserve: attempt });
  await load();
  global.fetch = async (url, o) => {
    const body = JSON.parse(o.body),
      props = body.generationConfig.responseSchema?.properties;
    calls++;
    if (!props) summaryCalls++;
    const text = props
      ? JSON.stringify(
          Object.fromEntries(
            Object.entries(props).map(([k, v]) => [k, v.enum[0]]),
          ),
        )
      : "301";
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  };
  for (let d = 1; d <= 16; d++) {
    const before = calls;
    for (let i = 0; i < 43200; i += 3) {
      const batch = [];
      for (let j = 0; j < 3; j++) {
        now += 2000;
        b = advance(b);
        seq++;
        if (!ai.cachedLine(b)) batch.push({ seq, ball: b });
        if (ended(b.state)) {
          innings++;
          const f = facts(b);
          assert.deepEqual(await ai.summaryFor(b), [f.rate, f.score, f.top]);
        }
      }
      if (batch.length)
        assert.equal((await ai.lines(batch)).length, batch.length);
    }
    console.log("Day", d, "background attempts", calls - before);
    await load();
  }
  assert.ok(calls <= 63 && summaryCalls <= 36);
  console.log({
    seq,
    innings,
    summaryCalls,
    commentaryCalls: calls - summaryCalls,
    calls,
  });
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}
