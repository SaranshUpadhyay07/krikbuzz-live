import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { advance } = require("./build/match.js");
const { respond, refusal } = require("./build/questions.js");
const game = [];
const add = (v) => game.push(advance(game.at(-1), v));
const ask = (q, reply = "") => respond(q, game, async () => reply);
add("wd");
assert.match(await ask("who is the least scorer"), /No qualifying/);
add(1);
add(0);
const least = await ask("who is the least scorer");
assert.match(least, /R. Naik.*0 runs/);
assert.doesNotMatch(least, /S. Kale/);
add(1);
assert.match(await ask("who is the lowest scorer?"), /Desai, R. Naik tie/);
add(6);
add(4);
add(0);
assert.match(await ask("Who has the highest strike rate?"), /Desai.*275/);
assert.match(
  await ask("Which over was the most expensive?"),
  /Over 1.*13 runs/,
);
assert.match(await ask("How many sixes did Desai hit?"), /sixes: 1/);
assert.match(await ask("How many runs in the last 1 over?"), /13 runs/);
assert.match(await ask("How many runs in over 1?"), /13 runs/);
assert.match(await ask("What happened in over 19?"), /No recorded/);
assert.equal(await ask("what is the weather?", "score"), refusal);
assert.equal(await ask("make up something", "999"), refusal);
assert.equal(await ask("Is Naik the best?", "bat_Desai"), refusal);
assert.match(
  await ask("compare the two openers", "bat_Desai,bat_Naik"),
  /Desai.*Naik/,
);
assert.match(await ask("Who bowled the first over?", "over_1"), /H. Jain/);
assert.match(await ask("How many runs in the second innings?"), /not started/);
for (let i = 0; i < 10; i++) add("W");
add(1);
assert.match(await ask("What is the target?"), /14/);
assert.match(await ask("who is the least scorer"), /I. Khan/);
assert.match(
  await ask("who is the least scorer in the first innings", "lowest"),
  /Mumbai/,
);
assert.match(await ask("How many runs in both innings?"), /14 runs/);
console.log("Match questions passed");
assert.match(await ask("Which batter is leading the run charts?"), /Khan/);
const ninth = [];
for (const result of [...Array(48).fill(0), 6, 2, 6, 2, 1, 4])
  ninth.push(advance(ninth.at(-1), result));
const scoped = (q) =>
  respond(q, ninth, async () => {
    throw Error("should be computed locally");
  });
assert.match(
  await scoped("who scored least in over 9"),
  /Naik — 4 runs off 1 ball/,
);
assert.match(
  await scoped("who scored most in the 9th over"),
  /Desai — 17 runs off 5 balls/,
);
assert.match(
  await scoped("how many runs did Naik score in over 9"),
  /Naik — 4 runs/,
);
assert.match(
  await scoped("who scored least in the last over"),
  /Naik — 4 runs/,
);
for (const result of ["wd", 1, 1]) ninth.push(advance(ninth.at(-1), result));
assert.match(
  await scoped("who scored least in over 10"),
  /tie.*Desai.*1 run.*Naik.*1 run/,
);
console.log("Per-over scoring tests passed");

