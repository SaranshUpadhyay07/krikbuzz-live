ALTER TABLE "Note" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'legacy';

CREATE TABLE IF NOT EXISTS "PushIdentity" (
  "id" INTEGER PRIMARY KEY,
  "publicKey" TEXT NOT NULL,
  "privateKey" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "Note_source_seq_idx" ON "Note"(source,seq);
CREATE TABLE IF NOT EXISTS "AiDecision" (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS "AiAttempt" (id SERIAL PRIMARY KEY,day TEXT NOT NULL,kind TEXT NOT NULL,"at" BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS "AiAttempt_day_kind_idx" ON "AiAttempt"(day,kind);
CREATE INDEX IF NOT EXISTS "AiAttempt_at_idx" ON "AiAttempt"("at");
