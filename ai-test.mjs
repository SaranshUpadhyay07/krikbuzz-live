import assert from "node:assert/strict";
import { createRequire } from "node:module";
process.env.GEMINI_API_KEY = "local-stub";
const require = createRequire(import.meta.url);
const { advance } = require("./build/match.js");
const ai = require("./build/ai.js");
const b = advance(undefined, 6);
let next = "Brilliant! {event}";
globalThis.fetch = async () =>
  Response.json({ candidates: [{ content: { parts: [{ text: next }] } }] });
assert.match(
  (await ai.commentary(b)).line,
  /Brilliant! A. Desai scores 6 runs/,
);
next = "Brilliant! A. Desai scores 6 runs.";
assert.equal((await ai.commentary(b)).line, next);
next = "999 runs! {event}";
assert.doesNotMatch((await ai.commentary(b)).line, /999/);
next = "top";
assert.match(await ai.answer("leader?", b), /6 runs/);
next = "fake statistic 123";
assert.doesNotMatch(await ai.answer("nonsense", b), /123/);
next = "block";
assert.equal(await ai.safe("an inappropriate comment"), false);
next = "allow";
assert.equal(await ai.safe("Nice game!"), true);
next = "012";
assert.equal(
  (await ai.commentary({ ...b, state: { ...b.state, legal: 120 } })).summary
    .length,
  3,
);
globalThis.fetch = async () => {
  throw Error("offline");
};
assert.equal(await ai.safe("unknown"), false);
console.log(
  "Mock Gemini commentary, summaries, moderation, error and grounding checks passed",
);

