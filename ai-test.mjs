import assert from "node:assert/strict";
import { createRequire } from "node:module";
process.env.GEMINI_API_KEY = "local-stub";
const require = createRequire(import.meta.url);
const { advance } = require("./build/match.js");
const ai = require("./build/ai.js");
const b = advance(undefined, 6);
const batch = [
  { seq: 12, ball: b },
  { seq: 13, ball: advance(b, "W") },
];
const reply = (text) =>
  Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
// Return keys in reverse order to exercise delivery attribution.
let next = JSON.stringify({ ball_13: "Breakthrough!", ball_12: "Brilliant!" });
let calls = 0;
globalThis.fetch = async () =>
  ++calls === 1 ? new Response("", { status: 503 }) : reply(next);
const lines = await ai.lines(batch);
assert.equal(calls, 2);
assert.equal(lines[0].line, "Brilliant! A. Desai scores 6 runs.");
assert.equal(lines[1].seq, 13);
assert.match(lines[1].line, /is out/);
assert.equal(lines[0].source, "gemini");
next = JSON.stringify({ ball_12: "999 runs!", ball_13: "Brilliant!" });
assert.deepEqual(await ai.lines(batch), []);
next = "top";
assert.match(await ai.answer("leader?", b), /6 runs/);
next = "fake statistic 123";
assert.doesNotMatch(await ai.answer("nonsense", b), /123/);
next = "block";
assert.equal(await ai.safe("an inappropriate comment"), false);
next = "allow";
assert.equal(await ai.safe("Nice game!"), true);
next = "012";
assert.equal((await ai.summaryFor(b)).length, 3);
globalThis.fetch = async () => {
  throw Error("offline");
};
assert.equal(await ai.safe("unknown"), false);
calls = 0;
globalThis.fetch = async () => {
  calls++;
  return new Response("", { status: 429, headers: { "retry-after": "60" } });
};
assert.deepEqual(await ai.lines(batch), []);
assert.deepEqual(await ai.lines(batch), []);
assert.equal(calls, 1);
console.log(
  "Batch order, retry, invalid reaction, quota, summaries, moderation and grounding passed",
);
