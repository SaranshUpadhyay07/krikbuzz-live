import { EventEmitter } from "node:events";
import { createClient } from "redis";
import { randomUUID } from "node:crypto";
const id = randomUUID();
export const events = new EventEmitter();
let send: ((s: string) => Promise<unknown>) | undefined;
export async function connectBus() {
  if (!process.env.REDIS_URL) return;
  const pub = createClient({ url: process.env.REDIS_URL }),
    sub = pub.duplicate();
  for (const c of [pub, sub]) {
    c.on("error", () => console.error("Redis connection error"));
    await c.connect();
  }
  await sub.subscribe("krikbuzz", (s) => {
    const msg = JSON.parse(s);
    if (msg.id !== id) events.emit("event", msg.data);
  });
  send = (s) => pub.publish("krikbuzz", s);
}
export function publish(data: object) {
  events.emit("event", data);
  send?.(JSON.stringify({ id, data })).catch(() =>
    console.error("Publish failed"),
  );
}
