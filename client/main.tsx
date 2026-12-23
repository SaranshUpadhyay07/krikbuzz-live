import React, { useEffect, useState, useRef, FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronRight,
  Radio,
  Send,
  Mic,
  Sparkles,
  Trophy,
  Target,
  MessagesSquare,
  X,
  LogOut,
  Shield,
  Check,
  WifiOff,
  Waves,
  Bird,
} from "lucide-react";
import { Stadium } from "./Stadium";
import type { Delivery } from "../src/match";
import "./style.css";
type Ball = Delivery & { seq: number };
type User = { id: number; name: string; role: string };
type Pick = Delivery["window"] & { bucket: string; points: number | null };
type Chat = { id: number; name: string; text: string; time: string };
type Rank = User & { points: number; played: number };
const base = "/api/matches/demo/";
const saved = (key: string) => JSON.parse(localStorage.getItem(key) || "null");
const store = (key: string, v: unknown) =>
  localStorage.setItem(key, JSON.stringify(v));
const team = ["Mumbai Waves", "Delhi Falcons"];
const choices = ["0-5", "6-10", "11+"];
async function api(path: string, body?: object) {
  const res = await fetch(path.startsWith("/") ? path : base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (saved("auth")?.token || ""),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth")) {
      localStorage.removeItem("auth");
      window.dispatchEvent(new Event("expired"));
    }
    throw Error(
      data.error ||
        (
          {
            400: "Check the fields and try again.",
            401: "Please check your login details.",
            403: "Admin access required.",
            409: "Email or pick already registered.",
            429: "Please slow down.",
          } as Record<number, string>
        )[res.status] ||
        "Request failed. Please try again.",
    );
  }
  return data;
}
function Chip({ b }: { b: Ball }) {
  return <span className={"chip c" + b.result}>{b.result}</span>;
}
function App() {
  const [balls, setBalls] = useState<Ball[]>(() => saved("balls") || []);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [summary, setSummary] = useState<string[]>([]),
    [chat, setChat] = useState<Chat[]>([]);
  const [online, setOnline] = useState(false),
    [mode, setMode] = useState("Connecting");
  const [user, setUser] = useState<User | undefined>(() => saved("auth")?.user);
  const [panel, setPanel] = useState("Feed"),
    [social, setSocial] = useState("Fan chat");
  const [auth, setAuth] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [ranks, setRanks] = useState<Rank[]>([]),
    [picks, setPicks] = useState<Pick[]>([]);
  const [input, setInput] = useState(""),
    [answers, setAnswers] = useState<string[]>([]);
  const [pushKey, setPushKey] = useState(""),
    [alerts, setAlerts] = useState(false);
  const end = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const b = balls.at(-1),
    s = b?.state,
    w = b?.window;
  const pick = picks.find(
    (p) => p.game === w?.game && p.innings === w.innings && p.over === w.over,
  );
  const refresh = () =>
    api("leaderboard")
      .then((d) => setRanks(d.leaderboard))
      .catch(() => {});
  const mine = () =>
    saved("auth") &&
    api("predictions")
      .then((d) => setPicks(d.picks))
      .catch(() => {});
  useEffect(() => {
    if (auth) dialog.current?.showModal();
    else dialog.current?.close();
  }, [auth]);
  useEffect(() => {
    setPicks([]);
    setAnswers([]);
    if (!user) setInput("");
    mine();
  }, [user]);
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [chat, answers, social]);
  useEffect(() => {
    let socket: WebSocket | undefined,
      timer: number,
      done = false,
      first = true;
    const expire = () => {
      setUser(undefined);
      setAuth("Sign in");
    };
    window.addEventListener("expired", expire);
    function note(n: any) {
      // An older ball may finish generating commentary after a newer one.
      setNotes((prev) => ({ ...prev, [n.seq]: n.line }));
      if (n.summary) setSummary(n.summary);
    }
    async function connect() {
      try {
        const snap = await api("snapshot");
        if (done) return;
        const list: Ball[] = snap.balls.filter((v: any) => v.players);
        const cached: Ball[] = saved("balls") || [];
        const last = cached.at(-1)?.seq || 0;
        const replay = !first && last > 0 && last <= (list.at(-1)?.seq || 0);
        first = false;
        if (!replay) {
          setBalls(list);
          store("balls", list);
        }
        setChat(snap.chat);
        setMode(snap.ai);
        setPushKey(snap.pushKey || "");
        snap.notes.reverse().forEach(note);
        if (snap.summary) setSummary(snap.summary.summary);
        refresh();
        mine();
        const since = replay ? last : list.at(-1)?.seq || 0;
        socket = new WebSocket(
          (location.protocol === "https:" ? "wss://" : "ws://") +
            location.host +
            "/ws?matchId=demo&since=" +
            since,
        );
        socket.onopen = () => {
          setOnline(true);
          api("chat")
            .then((d) => setChat(d.messages))
            .catch(() => {});
        };
        socket.onmessage = (e) => {
          const d = JSON.parse(e.data);
          if (d.type === "ball") {
            setBalls((old) => {
              if ((old.at(-1)?.seq || 0) >= d.seq) return old;
              const next = [...old, d].slice(-60);
              store("balls", next);
              return next;
            });
            if (d.closed || d.state.legal === 1) {
              refresh();
              mine();
            }
          } else if (d.type === "commentary") {
            note(d);
            if (d.mode) setMode(d.mode);
          } else if (d.type === "chat")
            setChat((old) =>
              old.some((m) => m.id === d.id) ? old : [...old, d].slice(-60),
            );
          else if (d.type === "ranking") refresh();
        };
        socket.onclose = retry;
      } catch {
        retry();
      }
    }
    function retry() {
      if (!done) {
        setOnline(false);
        setMode("Reconnecting");
        timer = window.setTimeout(connect, 1800);
      }
    }
    connect();
    return () => {
      done = true;
      socket?.close();
      clearTimeout(timer);
      window.removeEventListener("expired", expire);
    };
  }, []);
  async function run(fn: () => Promise<void>, requires = true) {
    if (requires && !user) {
      setAuth("Sign in");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const data = await api(
        "/api/auth/" + (auth === "Sign in" ? "login" : "signup"),
        body,
      );
      store("auth", data);
      setUser(data.user);
      setAuth("");
    }, false);
  }
  const ask = social === "Ask the match";
  function submit(text: string) {
    if (!text.trim()) return;
    run(async () => {
      if (ask) {
        const data = await api("ask", { question: text });
        setAnswers((old) => [...old, text, data.answer]);
        setMode(data.ai);
      } else await api("chat", { text });
      setInput("");
    });
  }
  const speech = useRef<any>(null);
  const SR =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;
  const [localLang, setLocalLang] = useState("");
  const [pack, setPack] = useState("");
  const [installing, setInstalling] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    setVoiceHint("");
    if (!ask || !SR?.available || !("processLocally" in SR.prototype)) return;
    let active = true;
    // Checking availability never starts the microphone or downloads a model.
    async function checkPacks() {
      let candidate = "";
      for (const lang of ["en-IN", "en-US"]) {
        const result = await SR.available({
          langs: [lang],
          processLocally: true,
        });
        if (!active) return;
        if (result === "available") {
          setLocalLang(lang);
          setPack("");
          return;
        }
        if (result === "downloadable" && !candidate) candidate = lang;
      }
      if (SR.install) setPack(candidate);
    }
    checkPacks().catch(() => {});
    return () => {
      active = false;
    };
  }, [ask, SR]);
  async function installSpeech() {
    setInstalling(true);
    setVoiceHint("");
    try {
      const options = { langs: [pack], processLocally: true };
      if (
        !(await SR.install(options)) ||
        (await SR.available(options)) !== "available"
      )
        throw Error();
      setLocalLang(pack);
      setPack("");
      setVoiceHint("On-device speech is ready. Tap the microphone and speak.");
    } catch {
      setVoiceHint(
        "Chrome could not install the speech pack. Try again when online.",
      );
    } finally {
      setInstalling(false);
    }
  }
  const [listening, setListening] = useState(false);
  useEffect(
    () => () => {
      const active = speech.current;
      speech.current = null;
      active?.abort();
    },
    [social, user],
  );
  useEffect(() => setListening(false), [social, user]);
  function voice() {
    if (speech.current) {
      speech.current.stop();
      return;
    }
    setError("");
    setVoiceHint("");
    if (!SR)
      return setError(
        "Voice input is unavailable here. Type a question instead.",
      );
    const rec = new SR();
    rec.lang = localLang || "en-IN";
    if (localLang) rec.processLocally = true;
    let received = false;
    speech.current = rec;
    const finish = () => {
      if (speech.current !== rec) return;
      speech.current = null;
      setListening(false);
    };
    rec.onresult = (e: any) => {
      if (speech.current !== rec) return;
      received = true;
      setInput(e.results[0][0].transcript.slice(0, 200));
    };
    rec.onend = () => {
      if (!received && speech.current === rec)
        setVoiceHint(
          "No words detected. Check your selected microphone and speak after Listening appears.",
        );
      finish();
    };
    rec.onerror = (e: any) => {
      if (speech.current !== rec) return;
      finish();
      const messages: Record<string, string> = {
        "no-speech":
          "No speech detected. Check the selected microphone in Chrome and speak after Listening appears.",
        "audio-capture":
          "Chrome could not open the microphone. Check the input device and close other apps using it.",
        network:
          "Chrome could not reach its speech service. Try on-device speech or check your connection.",
        "not-allowed":
          "Chrome denied microphone access. Check both the site and system microphone settings.",
        "service-not-allowed":
          "Chrome blocked the speech service. Check the speech pack or browser policy.",
        "language-not-supported":
          "This speech service does not support the selected English language.",
        aborted: "Listening was interrupted. Tap the microphone to restart.",
      };
      setVoiceHint(
        messages[e.error] ||
          "Speech recognition failed (" + e.error + "). Try again.",
      );
    };
    try {
      setListening(true);
      rec.start();
    } catch {
      finish();
      setError("Could not start speech recognition. Type a question instead.");
    }
  }
  async function subscribe() {
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      !pushKey
    )
      throw Error(
        "Push requires a supported browser, HTTPS or localhost, and server push keys.",
      );
    if (
      !alerts &&
      Notification.permission !== "granted" &&
      (await Notification.requestPermission()) !== "granted"
    )
      throw Error(
        "Allow notifications in your browser to receive wicket alerts.",
      );
    const sw = await navigator.serviceWorker.ready;
    const existing = await sw.pushManager.getSubscription();
    if (existing && alerts) {
      await api("unsubscribe", { endpoint: existing.endpoint });
      await existing.unsubscribe();
      setAlerts(false);
      setNotice("Wicket alerts disabled.");
      return;
    }
    const sub =
      existing ||
      (await sw.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKey,
      }));
    await api("subscribe", sub.toJSON());
    setAlerts(true);
    setNotice("Wicket alerts enabled on this device.");
  }
  useEffect(() => {
    if ("serviceWorker" in navigator && "PushManager" in window)
      navigator.serviceWorker.ready
        .then((r) => r.pushManager.getSubscription())
        .then((x) => setAlerts(!!x))
        .catch(() => {});
  }, []);
  const feed = balls.filter(
    (x) => x.state.game === s?.game && x.state.innings === s?.innings,
  );
  const finished =
    s &&
    (s.legal >= 120 ||
      s.wickets >= 10 ||
      (s.target > 0 && s.total >= s.target));
  const lastPick = picks.find((p) => p.points !== null);
  const problem = error && (
    <div role="alert" className="error">
      {error}
      <button onClick={() => setError("")} aria-label="Dismiss">
        <X size={16} />
      </button>
    </div>
  );
  return (
    <>
      <header>
        <nav>
          <strong className="brand">
            <img src="/mark.svg" alt="" />
            Krikbuzz <i>LIVE</i>
          </strong>
          <div className="row">
            <button
              title={alerts ? "Disable wicket alerts" : "Enable wicket alerts"}
              aria-label="Wicket notifications"
              aria-pressed={alerts}
              disabled={busy}
              className={alerts ? "bell on" : "bell"}
              onClick={() => run(subscribe)}
            >
              <Bell size={19} />
            </button>
            {user ? (
              <button
                className="account"
                title="Sign out"
                onClick={() => {
                  localStorage.removeItem("auth");
                  setUser(undefined);
                }}
              >
                {user.name.slice(0, 16)} <LogOut size={15} />
              </button>
            ) : (
              <button className="lime" onClick={() => setAuth("Sign in")}>
                Sign in <ArrowRight size={16} />
              </button>
            )}
          </div>
        </nav>
      </header>
      <main>
        <div className="title row">
          <div>
            <div className="eyebrow">
              T20 SERIES &nbsp; / &nbsp; MATCH {s?.game || 1}
            </div>
            <h1>Match centre</h1>
          </div>
          <span className={"status " + (online ? "live" : "")}>
            {online ? <Radio size={16} /> : <WifiOff size={16} />}
            {online
              ? "Live now"
              : mode === "Connecting"
                ? "Connecting"
                : b
                  ? "Offline · saved score"
                  : "Reconnecting"}
          </span>
        </div>
        {!auth && problem}
        {notice && !error && (
          <div
            className="error"
            style={{ background: "#eaf8da", color: "#173f19" }}
            role="status"
          >
            {notice}
          </div>
        )}
        {b && s && w ? (
          <div className="layout">
            <div className="left">
              <section className="hero">
                <Stadium />
                <div className="heroBody">
                  <div className="row meta">
                    <span>
                      <span className="dot" /> {s.innings === 1 ? "1st" : "2nd"}{" "}
                      innings
                    </span>
                    <span>20 overs · Simulation</span>
                  </div>
                  <div className="team">
                    {s.innings === 1 ? <Waves /> : <Bird />}
                    {b.team}
                  </div>
                  <div className="score" aria-live="polite">
                    {s.total}
                    <em>/{s.wickets}</em>
                    <small>({b.overs} ov)</small>
                  </div>
                  <div className="opponent">
                    vs {team[2 - s.innings]} &nbsp; · &nbsp; CRR{" "}
                    <b>{b.runRate.toFixed(2)}</b>
                  </div>
                  <div className="chase">
                    {finished
                      ? s.innings === 1
                        ? "Innings complete"
                        : s.total >= s.target
                          ? "Delhi win!"
                          : s.total === s.target - 1
                            ? "Match tied"
                            : "Mumbai win!"
                      : s.target
                        ? "Need " +
                          (s.target - s.total) +
                          " from " +
                          (120 - s.legal) +
                          " balls"
                        : s.freeHit
                          ? "Free hit next"
                          : "Mumbai elected to bat"}
                  </div>
                </div>
                <div className="over row">
                  <b>Over {b.over}</b>
                  <div className="chips">
                    {feed
                      .filter((v) => v.over === b.over)
                      .map((v) => (
                        <Chip key={v.seq} b={v} />
                      ))}
                  </div>
                  <strong>{b.overRuns} runs</strong>
                </div>
              </section>
              <section className="card bat">
                <div className="row small">
                  <span>BATTER</span>
                  <span>R &nbsp; (B)</span>
                </div>
                {!finished &&
                  [s.striker, s.partner].map((id, i) => {
                    const p = b.players[id - 1];
                    return (
                      <div className="row batter" key={id}>
                        <strong>
                          {p.name} {i === 0 && <i>*</i>}
                        </strong>
                        <span>
                          <b>{p.runs}</b> ({p.balls})
                        </span>
                      </div>
                    );
                  })}
                <div className="row bowler">
                  <span>Bowler</span>
                  <b>{b.bowler}</b>
                </div>
              </section>
            </div>
            <section className="card prediction">
              <h2>
                <Target /> Predict & win <span className="badge">+10 PTS</span>
              </h2>
              <p>
                How many runs in over {w.over}
                {w.innings !== s.innings ? " of the next innings" : ""}?
              </p>
              <div className="options">
                {choices.map((bucket) => (
                  <button
                    key={bucket}
                    disabled={busy || !!pick || !online}
                    className={pick?.bucket === bucket ? "picked" : ""}
                    onClick={() =>
                      run(async () => {
                        const data = await api("predictions", { ...w, bucket });
                        setPicks((old) => [data, ...old]);
                      })
                    }
                  >
                    {pick?.bucket === bucket && <Check size={15} />}
                    {bucket}
                  </button>
                ))}
              </div>
              <div className="muted">
                {pick
                  ? "Pick saved · " + pick.bucket + " runs"
                  : "Locks on the first delivery · +3 for adjacent"}
              </div>
              {lastPick && (
                <div className="result">
                  Over {lastPick.over} · {lastPick.bucket} runs{" "}
                  <b>+{lastPick.points} pts</b>
                </div>
              )}
            </section>
            <section className="card feed">
              <div className="tabs">
                {["Feed", "Scorecard", "Leaderboard"].map((t) => (
                  <button
                    key={t}
                    aria-pressed={panel === t}
                    onClick={() => setPanel(t)}
                  >
                    {t === "Feed" ? (
                      <Activity />
                    ) : t === "Leaderboard" ? (
                      <Trophy />
                    ) : (
                      <Shield />
                    )}
                    {t}
                  </button>
                ))}
              </div>
              {panel === "Feed" ? (
                <>
                  {summary.length > 0 && (
                    <details>
                      <summary>Last innings highlights</summary>
                      {summary.map((t) => (
                        <p key={t}>{t}</p>
                      ))}
                    </details>
                  )}
                  {[...feed]
                    .reverse()
                    .slice(0, 16)
                    .map((x) => (
                      <article key={x.seq}>
                        <span>{x.overs}</span>
                        <Chip b={x} />
                        <div>
                          <strong>
                            {x.bowler} to {x.players[x.batter - 1].name}
                          </strong>
                          <p>
                            {notes[x.seq]?.replace(
                              x.bowler +
                                " to " +
                                x.players[x.batter - 1].name +
                                ". ",
                              "",
                            ) ||
                              (x.result === "W" ? "Wicket!" : x.runs + " runs")}
                          </p>
                        </div>
                      </article>
                    ))}
                </>
              ) : panel === "Leaderboard" ? (
                <>
                  {ranks.length ? (
                    ranks.map((v, i) => (
                      <div className="row entry" key={v.id}>
                        <strong>
                          #{i + 1} &nbsp; {v.name}{" "}
                          {v.id === user?.id ? "(you)" : ""}
                        </strong>
                        <b>{v.points} pts</b>
                      </div>
                    ))
                  ) : (
                    <p className="empty">
                      Make the first prediction to join the leaderboard.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <div className="row entry small">
                    BATTER <span>RUNS (BALLS)</span>
                  </div>
                  {b.players.map((p, i) => (
                    <div className="row entry" key={i}>
                      <strong>
                        {p.name}{" "}
                        {p.out
                          ? " · out"
                          : !finished && s.striker === i + 1
                            ? "*"
                            : ""}
                      </strong>
                      <span>
                        {p.runs} ({p.balls})
                      </span>
                    </div>
                  ))}
                  <div className="row entry">
                    Extras{" "}
                    <b>{s.total - b.players.reduce((n, p) => n + p.runs, 0)}</b>
                  </div>
                </>
              )}
            </section>
            <section className="card community">
              <div className="tabs">
                {["Fan chat", "Ask the match"].map((t, i) => (
                  <button
                    key={t}
                    aria-pressed={social === t}
                    onClick={() => {
                      setSocial(t);
                      setInput("");
                    }}
                  >
                    {i ? <Sparkles /> : <MessagesSquare />}
                    {t}
                  </button>
                ))}
              </div>
              <div ref={end} className="conversation" aria-live="polite">
                {ask ? (
                  <>
                    <p className="muted">Match data · {mode}</p>
                    {answers.length
                      ? answers.map((v, i) => (
                          <p key={i} className={i % 2 ? "reply" : "question"}>
                            {v}
                          </p>
                        ))
                      : [
                          "Who is the top scorer?",
                          "Who is the least scorer?",
                          "Who has the highest strike rate?",
                        ].map((t) => (
                          <button
                            key={t}
                            className="suggest"
                            onClick={() => submit(t)}
                          >
                            {t}
                            <ChevronRight size={16} />
                          </button>
                        ))}
                  </>
                ) : chat.length ? (
                  chat.map((m) => (
                    <div className="msg" key={m.id}>
                      <strong>{m.name}</strong>
                      <time>
                        {new Date(m.time).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                      <p>{m.text}</p>
                    </div>
                  ))
                ) : (
                  <div className="empty">
                    <MessagesSquare size={34} />
                    <b>Start the conversation</b>
                    <p>What’s your call on this over?</p>
                  </div>
                )}
              </div>
              <form
                className="send"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(input);
                }}
              >
                <input
                  aria-label={social}
                  placeholder={
                    listening
                      ? "Listening…"
                      : ask
                        ? "Ask about this match…"
                        : "Write a message…"
                  }
                  value={input}
                  maxLength={ask ? 200 : 280}
                  onChange={(e) => setInput(e.target.value)}
                />
                {ask && (
                  <button
                    type="button"
                    disabled={installing}
                    onClick={voice}
                    aria-pressed={listening}
                    title={listening ? "Stop listening" : "Dictate a question"}
                    aria-label={listening ? "Stop listening" : "Voice question"}
                  >
                    <Mic size={18} />
                  </button>
                )}
                <button
                  className="submit"
                  aria-label="Send"
                  disabled={!online || busy}
                >
                  <Send size={17} />
                </button>
              </form>
              {ask && (voiceHint || pack || localLang) && (
                <div className="speech-help" role="status">
                  {voiceHint && (
                    <div>
                      {voiceHint}{" "}
                      {navigator.platform.startsWith("Win") &&
                        !voiceHint.includes("is ready") &&
                        "You can also click the question box and press Windows + H."}
                    </div>
                  )}
                  {pack && (
                    <button
                      type="button"
                      disabled={installing || listening}
                      onClick={installSpeech}
                    >
                      {installing
                        ? "Installing speech pack..."
                        : "Download on-device speech (" + pack + ")"}
                    </button>
                  )}
                  {localLang &&
                    !voiceHint &&
                    "On-device speech (" + localLang + ")"}
                </div>
              )}
              <div className="foot">
                {busy
                  ? "Working…"
                  : ask
                    ? "Answers use recorded deliveries"
                    : mode + " · Moderated chat"}
              </div>
            </section>
          </div>
        ) : (
          <section className="card waiting" role="status">
            Waiting for a delivery… The match will reconnect automatically.
          </section>
        )}
        {user?.role === "admin" && (
          <button
            className="admin"
            disabled={!online || busy}
            onClick={() =>
              run(async () => {
                await api("simulate", {});
              })
            }
          >
            Admin · Simulate delivery
          </button>
        )}
      </main>
      <dialog ref={dialog} onCancel={() => setAuth("")}>
        <form onSubmit={login}>
          <div className="row">
            <h2>{auth}</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => {
                setAuth("");
                setError("");
              }}
            >
              <X />
            </button>
          </div>
          <p>Predict overs, chat and ask about the match.</p>
          {auth === "Join Krikbuzz" && (
            <label>
              Display name
              <input name="name" maxLength={32} required />
            </label>
          )}
          <label>
            Email
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              minLength={8}
              placeholder="At least 8 characters"
              autoComplete={
                auth === "Sign in" ? "current-password" : "new-password"
              }
              required
            />
          </label>
          {problem}
          <button className="lime" disabled={busy}>
            {busy ? "Please wait…" : auth}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuth(auth === "Sign in" ? "Join Krikbuzz" : "Sign in");
              setError("");
            }}
          >
            {auth === "Sign in"
              ? "New here? Create an account"
              : "Already registered? Sign in"}
          </button>
        </form>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if ("serviceWorker" in navigator && location.port !== "5173")
  navigator.serviceWorker.register("/sw.js").catch(() => {});
