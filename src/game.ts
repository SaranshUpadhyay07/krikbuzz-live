const outcomes = [0, 0, 0, 1, 1, 1, 2, 3, 4, 4, 6, "W", "wd", "nb"] as const;
type Outcome = (typeof outcomes)[number];
export const start = {
  game: 1,
  innings: 1,
  target: 0,
  total: 0,
  wickets: 0,
  legal: 0,
  striker: 1,
  partner: 2,
  freeHit: false,
};
export function deliver(
  previous = start,
  result: Outcome = outcomes[Math.floor(Math.random() * outcomes.length)],
) {
  let s = { ...previous };
  if (
    s.legal === 120 ||
    s.wickets === 10 ||
    (s.target && s.total >= s.target)
  ) {
    s =
      s.innings === 1
        ? { ...start, game: s.game, innings: 2, target: s.total + 1 }
        : { ...start, game: s.game + 1 };
  }
  const batter = s.striker;
  const legal = result !== "wd" && result !== "nb";
  if (s.freeHit && result === "W") result = 0;
  if (legal) s.legal++;
  s.freeHit = result === "nb" || (!legal && s.freeHit);
  const runs = typeof result === "number" ? result : result === "W" ? 0 : 1;
  s.total += runs;
  if (result === "W") s.striker = ++s.wickets + 2;
  // An odd run and the end of an over each swap ends. Together they cancel.
  if (legal && (runs % 2 === 1) !== (s.legal % 6 === 0))
    [s.striker, s.partner] = [s.partner, s.striker];
  return {
    state: s,
    batter,
    result,
    runs,
    overs: Math.floor(s.legal / 6) + "." + (s.legal % 6),
    runRate: s.legal ? +((6 * s.total) / s.legal).toFixed(2) : 0,
  };
}
