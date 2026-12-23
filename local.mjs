import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFileSync } from "node:fs";
const db = await PGlite.create(process.env.TEST_DB ? undefined : ".data");
if (
  !(await db.query("SELECT to_regclass('public.\"Ball\"') AS name")).rows[0]
    .name
)
  await db.exec(readFileSync("prisma/init.sql", "utf8"));
if (
  !(await db.query("SELECT to_regclass('public.\"Prediction\"') AS name"))
    .rows[0].name
)
  await db.exec(readFileSync("prisma/live.sql", "utf8"));
await db.exec(readFileSync("prisma/commentary.sql","utf8"));
const server = new PGLiteSocketServer({
  db,
  host: "127.0.0.1",
  port: process.env.TEST_DB ? 55433 : 55432,
});
await server.start();
console.log("Local database ready");
