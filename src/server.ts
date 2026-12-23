import { app, tick, db } from "./app";
import { connectBus } from "./bus";
import { hub } from "./hub";
async function start() {
  await db.$connect();
  await connectBus();
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("Krikbuzz Live on port " + port),
  );
  hub(server);
  async function simulate() {
    const t = Date.now();
    try {
      await tick(true);
    } catch (e) {
      console.error(e);
    }
    setTimeout(simulate, Math.max(100, 2500 - (Date.now() - t)));
  }
  if (process.env.SIMULATOR !== "off") simulate();
}
start().catch((e) => {
  console.error(e);
  process.exit(1);
});
