import "dotenv/config";
import { configureDecisions } from "./ai";
import { decisionStore } from "./quota";
import { app, tick, db, configurePush, flushCommentary } from "./app";
import { connectBus } from "./bus";
import { hub } from "./hub";
async function start() {
  await db.$connect();
  await configurePush();
  if (process.env.GEMINI_API_KEY) await configureDecisions(decisionStore(db));
  await connectBus();
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("Krikbuzz Live on port " + port),
  );
  hub(server);
  async function simulate() {
    let delay = 150;
    try {
      const ball = await tick(true);
      // Anchor the next delivery to the committed event's timestamp. A late
      // database read must not make the next tick early and skip a full slot.
      if (ball) delay = Math.max(100, ball.time + 2500 - Date.now());
    } catch (e) {
      console.error(e);
    }
    setTimeout(simulate, delay);
  }
  async function processNotes() {
    // Schedule after completion to keep just one provider request in flight.
    try {
      await flushCommentary();
    } catch (e) {
      console.error(e);
    }
    setTimeout(processNotes, 6500);
  }
  if (process.env.SIMULATOR !== "off") {
    simulate();
    if (process.env.GEMINI_API_KEY) setTimeout(processNotes, 5000);
  }
}
start().catch((e) => {
  console.error(e);
  process.exit(1);
});
