import WebSocket from "ws";
import assert from "node:assert/strict";
const base = new URL(process.argv[2] || "http://127.0.0.1:3000/");
const url = new URL("/ws", base);
url.protocol = base.protocol === "https:" ? "wss:" : "ws:";
// The server timestamp falls between each request's send and receive times.
let offsetMin = -Infinity;
let offsetMax = Infinity;
for (let i = 0; i < 8; i++) {
  const start = Date.now();
  const response = await fetch(new URL("/api/clock", base), {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("Clock check HTTP " + response.status);
  const { time } = await response.json();
  const end = Date.now();
  assert.ok(Number.isFinite(time), "Invalid server clock");
  offsetMin = Math.max(offsetMin, time - end);
  offsetMax = Math.min(offsetMax, time - start);
}
assert.ok(offsetMin <= offsetMax, "Clock offset changed during probe");
const snapshot = await (
  await fetch(new URL("/api/matches/demo/snapshot", base))
).json();
const last = snapshot.balls.at(-1);
if (!last) throw Error("Wait for at least one ball before running");
const sockets = [];
const stop = setTimeout(() => {
  console.error("Timed out");
  process.exit(1);
}, 35000);
function open(since) {
  const ws = new WebSocket(url + "?matchId=demo&since=" + since);
  sockets.push(ws);
  const seen = [];
  ws.on("message", (raw) => {
    const b = JSON.parse(raw);
    if (b.type === "ball") {
      assert.ok(b.seq > (seen.at(-1)?.seq ?? since));
      seen.push({ seq: b.seq, elapsed: Date.now() - b.time });
    }
  });
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve({ ws, seen }));
    ws.once("error", reject);
  });
}
async function waitFor(predicate) {
  while (!predicate()) await new Promise((r) => setTimeout(r, 10));
}
const fans = await Promise.all(
  Array.from({ length: 50 }, () => open(last.seq)),
);
await waitFor(() => fans.every((f) => f.seen.length >= 4));
const seqs = fans[0].seen.slice(0, 4).map((b) => b.seq);
for (const f of fans)
  assert.deepEqual(
    f.seen.slice(0, 4).map((b) => b.seq),
    seqs,
  );
const rawMax = Math.max(
  ...fans.flatMap((f) => f.seen.slice(1, 4).map((b) => b.elapsed)),
);
console.log(
  "50 clients, same sequences",
  seqs,
  "clock-adjusted maximum bounds (ms)",
  [Math.max(0, rawMax + offsetMin), rawMax + offsetMax],
);
fans[0].ws.terminate();
await waitFor(() => fans[1].seen.length >= 6);
const reconnect = await open(seqs.at(-1));
await waitFor(() => reconnect.seen.length >= 3 && fans[1].seen.length >= 7);
assert.deepEqual(
  reconnect.seen.slice(0, 3).map((b) => b.seq),
  fans[1].seen.slice(4, 7).map((b) => b.seq),
);
console.log("Reconnect delivered missing balls and resumed live");
sockets.forEach((s) => s.terminate());
clearTimeout(stop);
assert.ok(
  rawMax + offsetMax < 1000,
  "This sample did not establish an upper bound below one second",
);

