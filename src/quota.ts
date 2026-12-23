import type { PrismaClient } from "@prisma/client";

export type Kind = "commentary" | "summary" | "ask" | "chat";
const limits = { commentary: 120, summary: 80, ask: 100, chat: 150 };
const pacific = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  dateStyle: "short",
});
export function quotaDay(ms: number) {
  return pacific.format(ms);
}
type Entry = { at: bigint; kind: Kind };

// A reservation is charged even on timeout. Other replicas use the same lock.
// No user text, model output or credentials are recorded in this ledger.
export async function reserve(db: PrismaClient, kind: Kind, clock = Date.now) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(9022)`;
    const now = clock(),
      day = quotaDay(now),
      cutoff = BigInt(now - 60000);
    const recent = await tx.$queryRaw<
      Entry[]
    >`SELECT "at", kind FROM "AiAttempt" WHERE "at" >= ${cutoff}`;
    const background = kind === "commentary" || kind === "summary";
    if (recent.length >= (background ? 9 : 14)) return false;
    const [counts] = await tx.$queryRaw<{ total: number; used: number }[]>`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE kind = ${kind})::int AS used
      FROM "AiAttempt" WHERE day = ${day}`;
    if (counts.total >= 450 || counts.used >= limits[kind]) return false;
    await tx.$executeRaw`INSERT INTO "AiAttempt" (day,kind,"at") VALUES (${day},${kind},${BigInt(now)})`;
    return true;
  });
}
export async function usage(db: PrismaClient) {
  const day = quotaDay(Date.now());
  const counts = await db.$queryRaw<
    { kind: Kind; used: number }[]
  >`SELECT kind,count(*)::int AS used FROM "AiAttempt" WHERE day=${day} GROUP BY kind`;
  return { day, limits, counts, daily: 450, perMinute: 14 };
}
export function decisionStore(db: PrismaClient) {
  return {
    reserve: (kind: Kind) => reserve(db, kind),
    async load() {
      return db.$queryRaw<
        { key: string; value: string }[]
      >`SELECT key,value FROM "AiDecision"`;
    },
    async save(key: string, value: string) {
      await db.$executeRaw`INSERT INTO "AiDecision" (key,value) VALUES (${key},${value}) ON CONFLICT (key) DO UPDATE SET value=excluded.value`;
    },
  };
}
