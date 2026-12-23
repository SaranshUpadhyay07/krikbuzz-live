import "dotenv/config";
import { createRequire } from "node:module";
import { existsSync, appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import * as push from "web-push";
if (!existsSync(".env") && !process.env.DATABASE_URL) {
  const pair = push.generateVAPIDKeys();
  const vars = {
    DATABASE_URL:
      "postgresql://postgres:postgres@127.0.0.1:55432/postgres?connection_limit=1",
    JWT_SECRET: randomBytes(48).toString("hex"),
    VAPID_PUBLIC_KEY: pair.publicKey,
    VAPID_PRIVATE_KEY: pair.privateKey,
  };
  appendFileSync(
    ".env",
    Object.entries(vars)
      .map(([k, v]) => k + "=" + v)
      .join("\n") + "\n",
  );
  Object.assign(process.env, vars);
}
if (process.env.DATABASE_URL?.includes("@127.0.0.1:55432/"))
  await import("./local.mjs");
createRequire(import.meta.url)("./build/server.js");
