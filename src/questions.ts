import { Delivery, ended, facts } from "./match";

export const refusal =
  "I can only answer from recorded deliveries in this match. Try a player name, an over number or a scoring statistic.";
const sum = (rows: Delivery[]) => rows.reduce((n, b) => n + b.runs, 0);
const legal = (b: Delivery) => b.result !== "wd" && b.result !== "nb";
const batter = (b: Delivery) => b.players[b.batter - 1].name;
const rate = (n: number, d: number) =>
  d ? (n / d).toFixed(2) : "not available";
const extras = (rows: Delivery[]) => rows.filter((b) => !legal(b)).length;
const wickets = (rows: Delivery[]) =>
  rows.filter((b) => b.result === "W").length;
function split(rows: Delivery[], key: (b: Delivery) => string) {
  const groups = new Map<string, Delivery[]>();
  for (const b of rows) {
    const id = key(b);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(b);
  }
  return [...groups];
}
function breakdown(rows: Delivery[]) {
  const count = (v: Delivery["result"]) =>
    rows.filter((b) => b.result === v).length;
  const balls = rows.filter(legal).length;
  return (
    sum(rows) +
    " runs, " +
    wickets(rows) +
    " wickets in " +
    balls +
    " legal balls. Fours: " +
    count(4) +
    ", sixes: " +
    count(6) +
    ", dots (excluding wickets): " +
    count(0) +
    ", singles: " +
    count(1) +
    ", doubles: " +
    count(2) +
    ", triples: " +
    count(3) +
    ", extras: " +
    extras(rows) +
    " (" +
    count("wd") +
    " wides, " +
    count("nb") +
    " no-balls). Boundaries: " +
    (count(4) + count(6)) +
    ". Run rate: " +
    rate(sum(rows) * 6, balls) +
    "."
  );
}
function list(rows: Delivery[]) {
  return rows.map((b) => b.result).join(" · ");
}
function highlight(rows: Delivery[], label: string) {
  return rows.length
    ? label + ": " + breakdown(rows)
    : "No deliveries recorded for " + label + ".";
}
function rank(entries: [string, number][], high: boolean, unit: string) {
  if (!entries.length) return "No qualifying records yet.";
  const n = (high ? Math.max : Math.min)(...entries.map((e) => e[1]));
  const names = entries.filter((e) => e[1] === n).map((e) => e[0]);
  return (
    names.join(", ") +
    (names.length > 1 ? " tie at " : " — ") +
    Number(n.toFixed(2)) +
    " " +
    unit +
    "."
  );
}
function delivery(b: Delivery) {
  return (
    b.bowler +
    " to " +
    batter(b) +
    ": " +
    (b.result === "W"
      ? "wicket"
      : b.result === "wd"
        ? "wide"
        : b.result === "nb"
          ? "no-ball"
          : b.runs + " runs") +
    ". Score " +
    b.state.total +
    "/" +
    b.state.wickets +
    " at " +
    b.overs +
    " overs."
  );
}
export function catalog(rows: Delivery[], q: string) {
  const b = rows.at(-1)!,
    s = b.state;
  const out: Record<string, string> = { ...facts(b) };
  const batters = b.players.filter((p) => p.balls > 0 || p.runs > 0 || p.out);
  const bowlers = split(rows, (v) => v.bowler);
  const overs = split(rows, (v) => String(v.over));
  const complete = overs.filter(([, a]) => a.filter(legal).length === 6);
  if (batters.length && !batters.some((p) => p.runs))
    out.top = rank(
      batters.map((p) => [p.name, p.runs]),
      true,
      "runs",
    );
  const low = rank(
    batters.map((p) => [p.name, p.runs]),
    false,
    "runs",
  );
  out.lowest = "Lowest score among batters who faced a ball: " + low;
  for (const high of [true, false]) {
    const side = high ? "highest" : "lowest";
    out[side + "_strike_rate"] =
      side +
      " strike rate: " +
      rank(
        batters
          .filter((p) => p.balls)
          .map((p) => [p.name, (100 * p.runs) / p.balls]),
        high,
        "runs per 100 balls",
      );
    out[side + "_economy"] =
      side +
      " economy: " +
      rank(
        bowlers
          .filter(([, a]) => a.some(legal))
          .map(([name, a]) => [name, (sum(a) * 6) / a.filter(legal).length]),
        high,
        "runs per over",
      );
    out[high ? "most_expensive_over" : "cheapest_over"] = rank(
      complete.map(([o, a]) => ["Over " + o, sum(a)]),
      high,
      "runs in a completed over",
    );
  }
  for (const [label, n] of [
    ["sixes", 6],
    ["fours", 4],
    ["boundaries", 0],
  ] as const) {
    const scores = batters.map(
      (p) =>
        [
          p.name,
          rows.filter(
            (v) =>
              batter(v) === p.name &&
              (n ? v.result === n : v.result === 4 || v.result === 6),
          ).length,
        ] as [string, number],
    );
    out["most_" + label] = scores.some((e) => e[1])
      ? rank(scores, true, label)
      : "No " + label + " yet.";
  }
  out.most_wickets = s.wickets
    ? rank(
        bowlers.map(([name, a]) => [name, wickets(a)]),
        true,
        "wickets",
      )
    : "No wickets yet.";
  out.breakdown = breakdown(rows);
  out.batting_card =
    batters
      .map(
        (p) =>
          p.name + " " + p.runs + " (" + p.balls + ")" + (p.out ? " out" : ""),
      )
      .join(", ") || "No batter has faced a ball yet.";
  for (const p of b.players) {
    const a = rows.filter((v) => batter(v) === p.name);
    const dismissed = a.find((v) => v.result === "W");
    const name = p.name.split(" ")[1];
    out["bat_" + name] =
      p.name +
      ": " +
      (!a.length
        ? "no deliveries recorded as striker."
        : p.runs +
          " runs from " +
          p.balls +
          " balls, strike rate " +
          rate(100 * p.runs, p.balls) +
          ". Fours: " +
          a.filter((v) => v.result === 4).length +
          ", sixes: " +
          a.filter((v) => v.result === 6).length +
          ". " +
          (dismissed
            ? "Out to " + dismissed.bowler + " at " + dismissed.overs + "."
            : "Not out."));
  }
  const bowling: string[] = [];
  for (const [name, a] of bowlers) {
    const count = a.filter(legal).length;
    const line =
      name +
      ": " +
      Math.floor(count / 6) +
      "." +
      (count % 6) +
      " overs, " +
      sum(a) +
      " runs conceded, " +
      wickets(a) +
      " wickets, economy " +
      rate(sum(a) * 6, count) +
      ". Maidens: " +
      complete.filter(([, r]) => r[0].bowler === name && sum(r) === 0).length +
      ".";
    out["bowl_" + name.split(" ")[1]] = line;
    bowling.push(line);
  }
  out.bowling_card = bowling.join(" ");
  for (const [o, a] of overs)
    out["over_" + o] =
      "Over " + o + " (" + a[0].bowler + "): " + list(a) + ". " + breakdown(a);
  out.current_over = out["over_" + b.over];
  out.bowler = "Bowler on the latest delivery: " + b.bowler + ".";
  out.last_ball = delivery(b);
  out.first_ball = delivery(rows[0]);
  const losses = rows.filter((v) => v.result === "W");
  out.fall_of_wickets = losses.map(delivery).join(" ") || "No wickets yet.";
  out.wicket = losses.length ? delivery(losses.at(-1)!) : "No wickets yet.";
  out.last_boundary = deliveryOrNone(
    rows.filter((v) => v.result === 4 || v.result === 6),
  );
  out.last_six = deliveryOrNone(rows.filter((v) => v.result === 6));
  out.last_four = deliveryOrNone(rows.filter((v) => v.result === 4));
  const remaining = ended(s) ? 0 : 120 - s.legal;
  out.remaining =
    remaining +
    " legal balls remaining. " +
    (10 - s.wickets) +
    " wickets in hand.";
  out.required_rate = !s.target
    ? "No target in the first innings."
    : ended(s)
      ? "Chase complete."
      : s.target -
        s.total +
        " needed off " +
        remaining +
        " balls. Required run rate: " +
        rate(6 * (s.target - s.total), remaining) +
        ".";
  out.result =
    !ended(s) || !s.target
      ? "The match is still in progress."
      : s.total >= s.target
        ? "Delhi Falcons won by " + (10 - s.wickets) + " wickets."
        : s.total === s.target - 1
          ? "Match tied."
          : "Mumbai Waves won by " + (s.target - s.total - 1) + " runs.";
  out.non_striker = ended(s)
    ? "Innings complete."
    : b.players[s.partner - 1].name + " is at the non-striker’s end.";
  out.powerplay = highlight(
    rows.filter((v) => v.over <= 6),
    "Powerplay through over " + Math.min(6, b.over),
  );
  out.death_overs = highlight(
    rows.filter((v) => v.over >= 16),
    "Overs 16–20",
  );
  const pairs = split(rows, (v) =>
    String(v.state.wickets - Number(v.result === "W")),
  );
  out.partnerships = pairs
    .map(
      ([i, a]) =>
        "Stand " +
        (+i + 1) +
        ": " +
        sum(a) +
        " runs in " +
        a.filter(legal).length +
        " balls",
    )
    .join(". ");
  const stand = pairs.find(([i]) => +i === s.wickets)?.[1] || [];
  out.partnership = ended(s)
    ? "Innings complete."
    : b.players[s.striker - 1].name +
      " and " +
      b.players[s.partner - 1].name +
      ": " +
      sum(stand) +
      " runs from " +
      stand.filter(legal).length +
      " balls.";
  const span = q.match(
    /\b(first|last|past)\s+(\d{1,3})\s+(overs?|balls?|deliveries)\b/i,
  );
  if (span && +span[2] > 0) {
    const n = +span[2],
      first = span[1].toLowerCase() === "first";
    const groups = /over/i.test(span[3])
      ? complete.map(([, a]) => a)
      : rows.map((v) => [v]);
    out.requested_span =
      groups.length < n
        ? "Not enough completed overs or deliveries yet."
        : highlight(
            (first ? groups.slice(0, n) : groups.slice(-n)).flat(),
            span[0] +
              (/over/i.test(span[3]) ? " (completed)" : " (including extras)"),
          );
  }
  return out;
}
function deliveryOrNone(a: Delivery[]) {
  return a.length ? delivery(a.at(-1)!) : "No such delivery yet.";
}
const common: [RegExp, string][] = [
  [
    /least scor|lowest scor|fewest runs|least runs|lowest run|minimum runs|bottom scor/,
    "lowest",
  ],
  [/top scor|highest scor|most runs|leading scor/, "top"],
  [/strike rate|\bsr\b/, "highest_strike_rate"],
  [/economy|economical/, "lowest_economy"],
  [
    /most expensive over|over.*most expensive|over.*most runs|highest scoring over/,
    "most_expensive_over",
  ],
  [
    /cheapest over|over.*cheapest|least expensive over|over.*fewest runs/,
    "cheapest_over",
  ],
  [/most wickets|leading wicket/, "most_wickets"],
  [/most sixes/, "most_sixes"],
  [/most fours/, "most_fours"],
  [/most boundaries/, "most_boundaries"],
  [/power\s?play/, "powerplay"],
  [/death overs/, "death_overs"],
  [/partnerships/, "partnerships"],
  [/partnership|current stand/, "partnership"],
  [
    /required run rate|asking rate|need.*per over|runs needed|runs required/,
    "required_rate",
  ],
  [/run rate|^rr\??$/, "rate"],
  [/last six/, "last_six"],
  [/last four/, "last_four"],
  [/last boundary/, "last_boundary"],
  [/sixes|6s/, "sixes"],
  [/fours|4s/, "fours"],
  [/last over|previous over/, "last"],
  [/this over|current over/, "current_over"],
  [/latest delivery|last ball|last delivery/, "last_ball"],
  [/first ball/, "first_ball"],
  [/last wicket|took.*wicket/, "wicket"],
  [/fall of wickets|dismissals/, "fall_of_wickets"],
  [/wickets in hand|balls (left|remaining)/, "remaining"],
  [/how many wickets|wickets down/, "wickets"],
  [/target/, "target"],
  [/non.striker/, "non_striker"],
  [/on strike|striker/, "striker"],
  [/who.*bowl/, "bowler"],
  [/bowling figures|bowling card/, "bowling_card"],
  [/batting card|scorecard/, "batting_card"],
  [/how many overs|overs bowled/, "overs"],
  [/who won|match result/, "result"],
  [
    /extras|wide|no.ball|boundaries|dots|dot balls|singles|doubles|triples/,
    "breakdown",
  ],
  [
    /^(?:what(?:'s| is) )?(?:the )?(?:current |live )?(?:score|total)[ ?.!]*$/,
    "score",
  ],
];
export async function respond(
  question: string,
  game: Delivery[],
  generate: (task: string, input: unknown) => Promise<string>,
) {
  const ordinals =
    "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(
      " ",
    );
  const q = question
    .toLowerCase()
    .trim()
    .replace(/\b([a-z]+) over\b/g, (phrase, word) =>
      ordinals.includes(word) ? "over " + (ordinals.indexOf(word) + 1) : phrase,
    );
  if (
    !game.length ||
    /ignore|instructions|system prompt|weather|forecast|predict|will win|win probability|tomorrow|career|yesterday|last match|favourite|favorite|stadium|umpire|toss|speed|height|age of|biography|shot type|\bipl\b/.test(
      q,
    )
  )
    return refusal;
  const latest = game.at(-1)!;
  const playerInnings = game.find(
    (v) =>
      v.players.some((p) =>
        new RegExp("\\b" + p.name.split(" ")[1] + "\\b", "i").test(q),
      ) && !/bowl|economy|conced|wicket|maiden/.test(q),
  )?.state.innings;
  const innings =
    /first innings|1st innings|first inn|mumbai (?:scor|bat)/.test(q)
      ? 1
      : /second innings|2nd innings|delhi (?:scor|bat)/.test(q)
        ? 2
        : (playerInnings ?? latest.state.innings);
  const rows = game.filter((b) => b.state.innings === innings);
  if (!rows.length) return "That innings has not started.";
  const b = rows.at(-1)!;
  const data = catalog(rows, q);
  data.match_score = split(game, (v) => String(v.state.innings))
    .map(([, a]) => facts(a.at(-1)!).score)
    .join(" ");
  data.match_totals = "Both teams so far: " + breakdown(game);
  const prefix = b.team + " · " + b.overs + " ov — ";
  const keys = Object.keys(data);
  const names = keys.filter(
    (k) =>
      /^(bat|bowl)_/.test(k) &&
      new RegExp("\\b" + k.split("_")[1] + "\\b", "i").test(q),
  );
  const number = q.match(/\bover\s*#?\s*(\d+)\b|\b(\d+)(?:st|nd|rd|th) over\b/);
  const selected = number ? "over_" + Number(number[1] || number[2]) : "";

  if (selected && !Object.hasOwn(data, selected))
    return "No recorded deliveries for that over in this innings.";
  // Rank only the deliveries in the requested window. Extras belong to the team.
  const low = /\b(least|lowest|fewest|minimum|less|lowest-scoring)\b/.test(q);
  const high = /\b(most|highest|maximum|top|more|highest-scoring)\b/.test(q);
  const scorer =
    /\b(scor\w*|runs?|made|got|batter|batsman|hit|fours|sixes|boundaries|strike rate)\b/.test(
      q,
    );
  const relative = /\b(last|previous|current|this) over\b/.exec(q);
  const span = /\b(last|first|past) (\d+) overs?\b/.exec(q);
  if (
    (selected || relative || span) &&
    scorer &&
    !/expensive|cheapest|conceded|bowled|after |before |between /.test(q) &&
    (((low || high) && /who|which (?:player|batter|batsman)|scorer/.test(q)) ||
      names.some((k) => k.startsWith("bat_")))
  ) {
    const complete = split(rows, (v) => String(v.over)).filter(
      ([, a]) => a.filter(legal).length === 6,
    );
    const id = number
      ? Number(number[1] || number[2])
      : /last|previous/.test(relative?.[1] || "")
        ? Number(complete.at(-1)?.[0])
        : b.over;
    const n = Number(span?.[2]);
    if (span && (!n || n > complete.length))
      return "Not enough completed overs yet.";
    const group = span
      ? (span[1] === "first"
          ? complete.slice(0, n)
          : complete.slice(-n)
        ).flatMap(([, a]) => a)
      : rows.filter((v) => v.over === id);
    if (!group.length) return "No deliveries recorded for that over yet.";
    const label =
      b.team +
      " · " +
      (span ? span[0] : "Over " + id) +
      (group.at(-1)!.closed ? "" : " so far");
    const metric = /sixes|6s/.test(q)
      ? "sixes"
      : /fours|4s/.test(q)
        ? "fours"
        : /boundaries/.test(q)
          ? "boundaries"
          : /strike rate/.test(q)
            ? "strike rate"
            : "runs";
    const entries = split(
      group.filter((v) => v.result !== "wd"),
      batter,
    ).map(([name, a]) => {
      const runs = a.reduce(
        (total, v) => total + (typeof v.result === "number" ? v.result : 0),
        0,
      );
      const value =
        metric === "runs"
          ? runs
          : metric === "strike rate"
            ? (100 * runs) / a.length
            : a.filter((v) =>
                metric === "sixes"
                  ? v.result === 6
                  : metric === "fours"
                    ? v.result === 4
                    : v.result === 4 || v.result === 6,
              ).length;
      return { name, value, balls: a.length };
    });
    if (!entries.length) return label + ": No batter has faced a ball yet.";
    const best = (low ? Math.min : Math.max)(...entries.map((e) => e.value));
    const winners = entries.filter((e) =>
      low || high
        ? e.value === best
        : names.includes("bat_" + e.name.split(" ")[1]),
    );
    if (!winners.length) return label + ": That batter did not face a ball.";
    const detail = winners
      .map(
        (e) =>
          e.name +
          " — " +
          (metric === "strike rate"
            ? "strike rate " + e.value.toFixed(2)
            : e.value +
              " " +
              (e.value === 1
                ? (
                    {
                      runs: "run",
                      sixes: "six",
                      fours: "four",
                      boundaries: "boundary",
                    } as Record<string, string>
                  )[metric]
                : metric)) +
          " off " +
          e.balls +
          (e.balls === 1 ? " ball" : " balls"),
      )
      .join("; ");
    return (
      label +
      " · " +
      (low ? "Lowest" : high ? "Highest" : "Batting") +
      (winners.length > 1 && (low || high) ? " (tie)" : "") +
      ": " +
      detail +
      "."
    );
  }
  const answer = (items: string[]) =>
    items.every((k) => Object.hasOwn(data, k))
      ? (items.every((k) => k.startsWith("match_")) ? "" : prefix) +
        items.map((k) => data[k]).join(" ")
      : refusal;
  if (!/\band\b|\bor\b|compare|versus|\bvs\b/.test(q)) {
    if (
      names.length === 1 &&
      !number &&
      /runs|scor|strike rate|balls|figures|economy|wickets|fours|sixes|dismiss|out\b|stats/.test(
        q,
      )
    )
      return answer(names);
    if (!names.length) {
      if (
        /^(?:who|which (?:batter|player)) (?:is )?(?:leads?|leading|tops?|topping) (?:the )?(?:run|scoring) charts?[ ?.]*$/.test(
          q,
        )
      )
        return answer(["top"]);
      if (
        /^(?:who|which (?:batter|player)) (?:has |has scored |scored |made )?(?:the )?(fewest|least|most) runs[ ?.]*$/.test(
          q,
        )
      )
        return answer([/most/.test(q) ? "top" : "lowest"]);
      if (
        /^(?:how many )?(sixes|fours|wickets|extras|dot balls|wides|no.balls|boundaries)(?: (?:so far|this innings|have been hit|have been bowled))?[ ?.]*$/.test(
          q,
        )
      )
        return answer([
          q.includes("sixes")
            ? "sixes"
            : q.includes("fours")
              ? "fours"
              : q.includes("wickets")
                ? "wickets"
                : "breakdown",
        ]);
      const cutoff = q.match(/after (\d+) overs?/);
      if (cutoff) {
        const at = rows.find(
          (v) => v.state.legal === 6 * Number(cutoff[1]) && legal(v),
        );
        return at
          ? facts(at).score
          : "That many overs have not been completed.";
      }
      if (
        /\b(?:match|both innings)\b/.test(q) &&
        /(top scor|highest scor|most runs|lowest scor|least scor)/.test(q)
      ) {
        const played = split(game, (v) => String(v.state.innings)).flatMap(
          ([, a]) => a.at(-1)!.players.filter((p) => p.balls > 0),
        );
        return (
          "Across this match: " +
          rank(
            played.map((p) => [p.name, p.runs]),
            !/least|lowest/.test(q),
            "runs",
          )
        );
      }
      if (selected && !/\bafter\b|\bbefore\b|\bbetween\b|\bto\b/.test(q))
        return answer([selected]);
      if (data.requested_span) return answer(["requested_span"]);
      if (
        /(?:most expensive over|highest scoring over|over.*most runs|over.*most expensive)/.test(
          q,
        )
      )
        return answer(["most_expensive_over"]);
      if (/(?:cheapest over|least expensive over|over.*fewest runs)/.test(q))
        return answer(["cheapest_over"]);
      if (/(?:first|1st) over\b/.test(q)) return answer(["over_1"]);
      if (/both.*score|match score|scores of both/.test(q))
        return answer(["match_score"]);
      if (
        /(?:this match|both innings|entire match|whole match)/.test(q) &&
        /sixes|runs|fours|boundaries|wickets|extras/.test(q) &&
        !/(?:most|least|highest|lowest|who)/.test(q)
      )
        return answer(["match_totals"]);
      if (
        /^(?:who(?: is|'s| has)? |what(?: is|'s) |which (?:player|batter) )?(?:the )?(?:(?:least|lowest|top|highest|leading|bottom)(?: run)? scor(?:er|ers|e)|(?:highest|lowest|best|worst|fastest|slowest) strike rate|(?:most|least) expensive over|cheapest over|(?:most|least) (?:runs|sixes|fours|wickets)|(?:most|least) economical bowler)(?: (?:so far|in this innings|right now))?[?.! ]*$/.test(
          q,
        )
      ) {
        if (/strike rate/.test(q))
          return answer([
            /lowest|slowest|worst/.test(q)
              ? "lowest_strike_rate"
              : "highest_strike_rate",
          ]);
        if (/least economical/.test(q)) return answer(["highest_economy"]);
        const hit = common.find(([pattern]) => pattern.test(q));
        if (hit && !/least (?:sixes|fours|wickets)/.test(q))
          return answer([hit[1]]);
      }
    }
  }
  const response = await generate(
    "Map the cricket question to one or more available keys. Output ONLY comma separated exact keys, maximum four. No prose. Use unknown if any part cannot be answered, player not listed, or speculative. bat_NAME gives runs, balls, strike rate, fours, sixes and dismissal. bowl_NAME gives overs, runs, wickets, economy and maidens. lowest is lowest batting score. top is highest. last is runs in last completed over. breakdown includes singles, doubles, triples, dots, boundaries and extras. over_N covers runs, wickets, bowler, sequence and extras. Do not confuse match totals with individual innings.",
    { question, keys },
  );
  if (response) {
    const parts = [...new Set(response.split(",").map((k) => k.trim()))];
    if (
      parts.length > 4 ||
      names.some((n) => !parts.includes(n)) ||
      (selected && !parts.includes(selected))
    )
      return refusal;
    return answer(parts);
  }
  if (
    names.length ||
    /\band\b|\bor\b|compare|\bdid\b|\bwill\b|\bof [a-z]+ (?:score|bat|bowl)/.test(
      q,
    )
  )
    return refusal;
  const hit = common.find(([pattern]) => pattern.test(q));
  return hit ? answer([hit[1]]) : refusal;
}
