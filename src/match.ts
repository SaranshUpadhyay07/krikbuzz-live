import { start, deliver } from "./game";
export const teams = ["Mumbai Waves", "Delhi Falcons"];
const squads = [
  [
    "A. Desai",
    "R. Naik",
    "S. Kale",
    "K. Rao",
    "N. Patil",
    "D. Joshi",
    "M. Shah",
    "P. Roy",
    "T. Sen",
    "V. Das",
    "B. Gill",
  ],
  [
    "I. Khan",
    "A. Verma",
    "Y. Singh",
    "M. Kapoor",
    "S. Sharma",
    "P. Anand",
    "R. Mehra",
    "K. Malik",
    "N. Yadav",
    "A. Rana",
    "H. Jain",
  ],
];
export const buckets = ["0-5", "6-10", "11+"];
export function points(runs: number, pick: string) {
  return [10, 3, 0][
    Math.abs((runs <= 5 ? 0 : runs <= 10 ? 1 : 2) - buckets.indexOf(pick))
  ];
}
type Score = typeof start;
export const ended = (s: Score) =>
  s.legal >= 120 || s.wickets >= 10 || !!(s.target && s.total >= s.target);
type Player = { name: string; runs: number; balls: number; out: boolean };
export type Delivery = ReturnType<typeof deliver> & {
  over: number;
  overRuns: number;
  players: Player[];
  bowler: string;
  team: string;
  time: number;
  closed: boolean;
  window: { game: number; innings: number; over: number };
  sixes: number;
  fours: number;
  lastWicket: string;
  lastOver: number | null;
};
export function advance(
  last?: Delivery,
  outcome?: Parameters<typeof deliver>[1],
): Delivery {
  const ball = deliver(last?.state, outcome);
  const s = ball.state;
  const prev = last && !ended(last.state) ? last : undefined;
  const over = Math.floor((prev?.state.legal || 0) / 6) + 1;
  const same = prev?.over === over;
  const overRuns = (same ? prev.overRuns : 0) + ball.runs;
  const players = structuredClone(
    prev?.players ||
      squads[s.innings - 1].map((name) => ({
        name,
        runs: 0,
        balls: 0,
        out: false,
      })),
  );
  const player = players[ball.batter - 1];
  if (typeof ball.result === "number") player.runs += ball.runs;
  if (ball.result !== "wd") player.balls++;
  if (ball.result === "W") player.out = true;
  const bowler = squads[2 - s.innings][10 - ((over - 1) % 5)];
  const closed = ended(s) || s.legal === 6 * over;
  const nextInnings = ended(s) || over === 20;
  const window = nextInnings
    ? {
        game: s.game + Number(s.innings === 2),
        innings: s.innings === 1 ? 2 : 1,
        over: 1,
      }
    : { game: s.game, innings: s.innings, over: over + 1 };
  return {
    ...ball,
    players,
    team: teams[s.innings - 1],
    bowler,
    over,
    overRuns,
    closed,
    window,
    time: Date.now(),
    sixes: (prev?.sixes || 0) + Number(ball.result === 6),
    fours: (prev?.fours || 0) + Number(ball.result === 4),
    lastWicket: player.out ? bowler : prev?.lastWicket || "",
    lastOver: closed ? overRuns : (prev?.lastOver ?? null),
  };
}
export function facts(b: Delivery) {
  const top = Math.max(...b.players.map((p) => p.runs));
  const s = b.state;
  const leaders = b.players
    .filter((p) => p.runs === top)
    .map((p) => p.name)
    .join(", ");
  return {
    score:
      b.team + " " + s.total + "/" + s.wickets + " in " + b.overs + " overs.",
    top: top
      ? leaders + " leads with " + top + " runs."
      : "No batter has scored yet.",
    rate: "Run rate: " + b.runRate + " per over.",
    sixes:
      b.sixes === 1 ? "1 six this innings." : b.sixes + " sixes this innings.",
    fours:
      b.fours === 1 ? "1 four this innings." : b.fours + " fours this innings.",
    last:
      b.lastOver === null
        ? "No completed over yet."
        : b.lastOver + " runs in the last completed over.",
    wicket: b.lastWicket
      ? "Last wicket taken by " + b.lastWicket + "."
      : "No wickets yet.",
    target: s.target
      ? "Target " +
        s.target +
        ". " +
        Math.max(0, s.target - s.total) +
        " runs needed."
      : "No target during the first innings.",
    striker: ended(s)
      ? "Innings complete."
      : b.players[s.striker - 1].name + " is on strike.",
    overs: b.overs + " overs bowled.",
    wickets: s.wickets + " wickets down.",
  };
}
