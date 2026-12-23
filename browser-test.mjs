import { chromium } from "playwright";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
process.env.GEMINI_API_KEY = "";
process.env.TEST_DB = "1";
process.env.DATABASE_URL =
  "postgresql://postgres:postgres@127.0.0.1:55433/postgres?connection_limit=1";
process.env.JWT_SECRET = "x".repeat(48);
await import("./local.mjs");
const require = createRequire(import.meta.url);
const { app, tick } = require("./build/app.js");
const { hub } = require("./build/hub.js");
const server = app.listen(0, "127.0.0.1");
hub(server);
await tick(false, 4);
await tick(false, 1);
const browser = await chromium.launch({ channel: "msedge", headless: true });
let code = 1;
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 950 },
  });
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => console.error(e.message));
  // Exercise the transcript handoff without recording a real microphone.
  await page.addInitScript(() => {
    let installed = false;
    window.SpeechRecognition = class {
      get processLocally() {
        return !!this.local;
      }
      set processLocally(v) {
        this.local = v;
      }
      static async available() {
        return installed ? "available" : "downloadable";
      }
      static async install() {
        installed = true;
        return true;
      }
      start() {
        if (!this.processLocally) {
          this.onerror({ error: window.testSpeechError });
          this.onend();
          return;
        }
        this.onresult({
          results: [[{ transcript: "Who is the top scorer?" }]],
        });
        this.onend();
      }
    };
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByText("Live now").waitFor();
  await page.screenshot({ path: "playwright-report/desktop.png" });
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("New here?", { exact: false }).click();
  await page.getByLabel("Display name").fill("Tester");
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill("example-test");
  await page.getByRole("button", { name: "Join Krikbuzz" }).click();
  await page.getByRole("button", { name: "11+" }).click();
  await page.getByText(/Pick saved/).waitFor();
  await page.getByPlaceholder("Write a message…").fill("Great match");
  await page.getByLabel("Send", { exact: true }).click();
  await page.getByText("Great match").waitFor();
  await page.getByRole("button", { name: "Ask the match" }).click();
  await page.getByText("Who is the least scorer?").click();
  await page.getByText(/Lowest score among batters/).waitFor();
  const question = page.getByPlaceholder("Ask about this match…");
  for (const [code, expected] of Object.entries({
    "no-speech": "No speech detected",
    "audio-capture": "could not open the microphone",
    "not-allowed": "Chrome denied microphone",
    network: "could not reach its speech service",
  })) {
    await page.evaluate((value) => (window.testSpeechError = value), code);
    await page.getByLabel("Voice question").click();
    await page.getByText(expected, { exact: false }).waitFor();
  }
  await page.getByText("Download on-device speech", { exact: false }).click();
  await page.getByText("On-device speech is ready", { exact: false }).waitFor();
  await page.getByLabel("Voice question").click();
  assert.equal(await question.inputValue(), "Who is the top scorer?");
  await question.press("Enter");
  await page.getByText(/leads with 5 runs/).waitFor();
  await question.fill("Which batter is leading the run charts?");
  await question.press("Enter");
  await page
    .getByText(/leads with 5 runs/)
    .nth(1)
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "playwright-report/mobile.png" });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  await page.reload();
  await page.getByText(/Offline/).waitFor();
  await page.getByRole("button", { name: "Scorecard" }).click();
  await page.getByText("Extras").waitFor();
  await page.context().setOffline(false);
  await page.getByText("Live now").waitFor();
  console.log(
    "Browser desktop, mobile, auth, pick, chat, ask and offline scorecard passed",
  );
  code = 0;
} catch (e) {
  console.error(e);
} finally {
  await browser.close();
  server.close();
  if (code === 0) process.exit(0);
  else setTimeout(() => process.exit(1), 200);
}
