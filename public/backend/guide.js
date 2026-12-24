const $ = (id) => document.getElementById(id);
const icon = (name) =>
  '<svg class="icon" aria-hidden="true"><use href="#ic-' + name + '"/></svg>';
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

let topic = 0,
  step = 0,
  timer;
const two = (n) => String(n).padStart(2, "0");
const escapeText = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function paint() {
  const [, , title, steps] = flows[topic];
  const [, , , heading, body, source, example, data] = steps[step];
  $("title").textContent = title;
  $("counter").textContent =
    "Step " + two(step + 1) + " / " + two(steps.length);
  document.querySelector(".track span").style.width =
    ((step + 1) * 100) / steps.length + "%";
  $("heading").textContent = heading;
  $("body").textContent = body;
  $("source").textContent = source;
  $("example").textContent = example;
  const snippet =
    typeof data === "string" ? data : JSON.stringify(data, null, 2);
  $("payload").innerHTML = escapeText(snippet).replace(
    /"[^"\n]*"(?=:)|"[^"\n]*"|\b\d+(?:\.\d+)?\b|\b(?:true|false)\b/g,
    (s, i, t) =>
      '<span class="' +
      (t[i + s.length] === ":" ? "key" : "val") +
      '">' +
      s +
      "</span>",
  );
  Array.from($("nodes").children).forEach((el, i) => {
    el.setAttribute("aria-pressed", String(i === step));
    el.classList.toggle("done", i < step);
  });
  $("prev").disabled = step === 0;
  $("next").innerHTML =
    step === steps.length - 1
      ? "Restart " + icon("RotateCcw")
      : "Next " + icon("ChevronRight");
  $("play").innerHTML = timer
    ? icon("Pause") + " Pause"
    : icon("Play") + " Play flow";
}
function stop() {
  clearInterval(timer);
  timer = null;
}
function jump(n) {
  stop();
  step = n;
  paint();
}
function select(i) {
  topic = i;
  Array.from($("topics").children).forEach((el, j) =>
    el.setAttribute("aria-pressed", String(j === topic)),
  );
  $("nodes").replaceChildren(
    ...flows[i][3].map(([name, label, sub], j) => {
      const node = document.createElement("button");
      node.className = "node";
      node.setAttribute(
        "aria-label",
        "Step " + (j + 1) + ", " + label + ", " + sub,
      );
      node.innerHTML =
        '<span class="box">' +
        icon(name) +
        "</span><b>" +
        label +
        "</b><small>" +
        sub +
        "</small>";
      node.onclick = () => jump(j);
      return node;
    }),
  );
  jump(0);
}
flows.forEach(([name, symbol], i) => {
  const btn = document.createElement("button");
  btn.innerHTML = icon(symbol) + name;
  btn.onclick = () => select(i);
  $("topics").append(btn);
});
$("prev").onclick = () => jump(step - 1);
$("next").onclick = () => jump((step + 1) % flows[topic][3].length);
$("play").onclick = () => {
  if (timer) {
    stop();
    paint();
    return;
  }
  const last = flows[topic][3].length - 1;
  if (step === last) step = 0;
  timer = setInterval(() => {
    step++;
    if (step === last) stop();
    paint();
  }, 6500);
  paint();
};
$("nodes").onkeydown = (e) => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  e.preventDefault();
  const buttons = $("nodes").children;
  jump(
    (step + (e.key === "ArrowLeft" ? -1 : 1) + buttons.length) % buttons.length,
  );
  buttons[step].focus();
};
select(0);

// The inspector reads match data only. It never sends chat, auth or admin requests.
let socket = null,
  cursor = null,
  connecting = false;
function connection(text, action, active = false) {
  $("connection").textContent = text;
  $("connect").innerHTML = action + icon(active ? "Pause" : "Radio");
  $("dot").classList.toggle("on", active);
  $("connect").disabled = connecting;
}
function pause(reason) {
  const previous = socket;
  socket = null;
  previous?.close();
  connecting = false;
  connection(reason, cursor === null ? "Connect" : "Resume");
}
function showBall(ball, kind) {
  if (
    !Number.isSafeInteger(ball.seq) ||
    ball.seq < 0 ||
    ball.seq <= (cursor ?? -1) ||
    !ball.state
  )
    return;
  cursor = ball.seq;
  const row = document.createElement("div");
  row.className = "event";
  const result =
    { W: "Wicket", wd: "Wide", nb: "No-ball" }[ball.result] ??
    ball.runs + " run" + (ball.runs === 1 ? "" : "s");
  [
    kind,
    "#" + ball.seq,
    ball.team,
    ball.overs + " ov",
    ball.state.total + "/" + ball.state.wickets + " · " + result,
  ].forEach((value, i) => {
    const field = document.createElement(i === 4 ? "b" : "span");
    field.textContent = value;
    row.append(field);
  });
  $("events").querySelector("p")?.remove();
  $("events").prepend(row);
  while ($("events").childElementCount > 8) $("events").lastChild.remove();
}
async function connect() {
  if (socket) {
    pause("Paused at #" + cursor);
    return;
  }
  if (connecting) return;
  connecting = true;
  connection("Reading match…", "Connecting");
  try {
    const response = await fetch("/api/matches", {
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw Error();
    const latest = (await response.json()).matches.find(
      (m) => m.id === "demo",
    )?.latest;
    if (!latest?.state || !Number.isSafeInteger(latest.seq)) throw Error();
    if (cursor === null || cursor > latest.seq || latest.seq - cursor > 300) {
      const reset = cursor !== null;
      cursor = null;
      $("events").replaceChildren();
      showBall(latest, reset ? "Resynced" : "Snapshot");
    }
    const path = "/ws?matchId=demo&since=" + cursor;
    $("path").textContent = path;
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        path,
    );
    socket = ws;
    const timeout = setTimeout(() => {
      if (socket === ws && connecting) pause("Connection timed out");
    }, 10000);
    ws.onopen = () => {
      clearTimeout(timeout);
      if (socket !== ws) return;
      connecting = false;
      connection("Watching demo", "Pause", true);
    };
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      const b = JSON.parse(e.data);
      if (b.type === "ball")
        showBall(b, b.seq <= latest.seq ? "Replay" : "Live");
    };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (socket === ws) pause("Disconnected");
    };
  } catch {
    pause("Demo unavailable · try again");
  }
}
$("connect").onclick = connect;
window.addEventListener("pagehide", () => {
  stop();
  paint();
  if (socket) pause("Paused");
});

const reference = [
  [
    "What runs where?",
    `<p>Northflank hosts one Node.js service and a private PostgreSQL database. Express handles HTTP requests. The WebSocket hub shares that server. The primary process runs the simulator and the commentary worker even when no fans are watching.</p>
 <p>The React client fetches a snapshot, then opens a socket. PostgreSQL stores the outcome and innings state of every delivery. A restart resumes from the latest saved row. The match ID stays <code>demo</code> across games. Sequence numbers keep increasing.</p>
 <p>The simulator switches innings after 120 legal balls or 10 wickets and ends a successful chase early. It models one-run extras and free hits. It omits byes, run-outs and rain adjustments.</p>`,
  ],
  [
    "Which routes can a fan call?",
    `<p>Guests can read a match. Sign-in returns an eight-hour JWT. Protected requests carry <code>Authorization: Bearer &lt;token&gt;</code>. The server reads the user’s current role from PostgreSQL.</p>
 <table><thead><tr><th>Method</th><th>Route</th><th>Access</th></tr></thead><tbody>
 <tr><td>GET</td><td><a href="/api/health">/api/health</a>, <a href="/api/clock">/api/clock</a>, <a href="/api/matches">/api/matches</a></td><td>Public</td></tr>
 <tr><td>POST</td><td>/api/auth/signup, /api/auth/login</td><td>Public</td></tr>
 <tr><td>WS</td><td>/ws?matchId=demo&amp;since=103</td><td>Public</td></tr></tbody></table>
 <p>Prefix the following routes with <code>/api/matches/demo</code>.</p>
 <table><thead><tr><th>Method</th><th>Route</th><th>Access</th></tr></thead><tbody>
 <tr><td>GET</td><td>/snapshot, /balls?since=103, /leaderboard, /chat</td><td>Public</td></tr>
 <tr><td>GET, POST</td><td>/predictions</td><td>Signed in</td></tr>
 <tr><td>POST</td><td>/chat, /ask, /subscribe, /unsubscribe</td><td>Signed in</td></tr>
 <tr><td>GET</td><td>/quota</td><td>Admin</td></tr><tr><td>POST</td><td>/simulate</td><td>Admin</td></tr>
 </tbody></table>`,
  ],
  [
    "How does Gemini stay within budget?",
    `<p>A worker checks for pending commentary 6.5 seconds after its previous batch finishes. It groups equivalent deliveries by phase and scoring outcome. Gemini selects an allowed reaction for each new combination. The server supplies the actual batter and runs. A factual note stays visible if the model is slow.</p>
 <p>For innings summaries, Gemini ranks three categories using the finish, scoring pace, boundary share and batting milestones. PostgreSQL stores those choices and commentary reactions. Every reuse fills in the current facts. If ranking fails, the app shows the score, leading batter and boundaries.</p>
 <table><thead><tr><th>Task</th><th>Daily attempts</th><th>Decision reuse</th></tr></thead><tbody>
 <tr><td>Commentary</td><td>120</td><td>PostgreSQL</td></tr><tr><td>Highlights</td><td>80</td><td>PostgreSQL</td></tr>
 <tr><td>Question routing</td><td>100</td><td>One hour</td></tr><tr><td>Moderation</td><td>150</td><td>One minute</td></tr></tbody></table>
 <p>Before each provider request, the server reserves an attempt under a database lock. Retries count too. The app allows 450 attempts per Pacific day and 14 per rolling minute. Background work stops at nine so interactive requests have room. External usage of the same Google project can still exhaust provider quota.</p>`,
  ],
  [
    "What survives a disconnect?",
    `<p>The service worker caches the production page and assets. Local storage holds up to 60 recent balls, each with a batting snapshot. A reload while offline shows the last saved score. Once online, the client refreshes the snapshot. A dropped socket can resume from its last delivery number.</p>
 <p>Replay covers saved balls. The client fetches chat and rankings separately. If the simulator itself is down, there are no new deliveries to replay. For a short demonstration, the live panel above retains eight rows and starts from a fresh snapshot after a gap of more than 300 sequence numbers.</p>`,
  ],
  [
    "How was the one-second target tested?",
    `<p>In a hosted test of revision <code>3d3b748</code>, 50 clients each followed 120 measured deliveries. All received the same ordered sequence. One client then disconnected and caught up with a connected peer.</p>
 <table><tbody><tr><th>Client observations</th><td>6,000</td></tr><tr><th>95th percentile latency, upper bound</th><td>308 ms</td></tr><tr><th>Maximum latency, upper bound</th><td>451 ms</td></tr><tr><th>Longest delivery interval</th><td>2.282 seconds</td></tr></tbody></table>
 <p><code>verify-live.mjs</code> samples the server clock before measuring latency. This is one uninterrupted run. Replacing the single container during a separate deployment left a gap of about 23 seconds.</p>`,
  ],
  [
    "What changes at 100,000 fans?",
    `<p>At 2 KB per update, one ball means roughly 200 MB of outbound traffic across 100,000 fans. The hub serializes a live event once, but each connection still needs bandwidth. It pings every 20 seconds and closes a socket if its outgoing buffer exceeds 4 MB.</p>
 <p>The local two-server setup uses Redis Pub/Sub to share events. Only one instance simulates balls. The second runs with <code>SIMULATOR=off</code>. Both read history from PostgreSQL. Redis has no replay log, so clients can miss an event during a broker outage until they reconnect.</p>
 <p>Before scaling further, measure bandwidth, event-loop delay and concurrent history reads. Page large replays, cache recent deliveries and consider a transactional outbox to recover events committed immediately before a process crash.</p>`,
  ],
];
$("notes").innerHTML = reference
  .map(([q, a]) => "<details><summary>" + q + "</summary>" + a + "</details>")
  .join("");
