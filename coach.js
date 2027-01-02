// Looks across all reviewed games for the habits behind the mistakes, and picks one to work on.
// Everything here is read off saved reviews, so it needs no engine and costs next to nothing.
import { load, loose, looseBefore, freebie, VAL, NAME } from "./commentary.js";
import { local } from "./store.js";

// name: what goes wrong. title: the habit to build. ask: the question to ask at the board. how: why it works.
// A player's focus is saved under its key, so keys must never be renamed or dropped.
export const HABITS = {
  into: { name: "Moving into danger", title: "Check the square before you land on it", ask: "What can capture my piece there?", how: "Put your finger on the square first. Look along every line and at every knight that reaches it, then let go." },
  trade: { name: "Bad trades", title: "Count before you capture", ask: "If they take back, who comes out ahead?", how: "Before you take something, check what protects it. Add up what you'd win and what you'd lose, and only then take." },
  threat: { name: "Missing their threat", title: "Look for what they're attacking", ask: "Which of my pieces can they take right now?", how: "Before you think about your own plan, look at the piece they just moved and everything it now hits. Then check that nothing was hanging from before." },
  guard: { name: "Leaving a piece unguarded", title: "Check what your piece was guarding", ask: "What loses its protection if I move this?", how: "The piece you want to move may already have a job. Find everything it protects or blocks before you move it." },
  fork: { name: "Walking into forks", title: "Look for moves that hit two things", ask: "Could one of their moves attack two of my pieces at once?", how: "A fork is one piece attacking two things, and you can only save one. Check where their knights, pawns and queen could land, especially with check." },
  check: { name: "Overlooking their checks", title: "Look for their checks", ask: "What checks will they have after my move?", how: "A check forces you to answer, so it's how most surprises start. Go through each one before you commit." },
  reply: { name: "Surprised by their reply", title: "Picture their best reply", ask: "What's the most annoying thing they can do next?", how: "Once you've picked a move, swap sides for a moment and try to punish it." },
  free: { name: "Passing up free pieces", title: "Look for free pieces first", ask: "Can I take anything for free?", how: "Start each turn with a quick look at every capture you have. Check whether anything takes back." },
  shot: { name: "Missing winning tactics", title: "Look at your forcing moves first", ask: "Do I have a check, capture or threat that wins something?", how: "Forcing moves leave them few answers, so they're the easiest to work out. Try them before the quiet moves." },
  mate: { name: "Missing checkmate", title: "Look at every check", ask: "Do any of my checks lead to mate?", how: "When their king is exposed, go through every check, even the ones that look silly." },
  king: { name: "Leaving your king open", title: "Your king comes first", ask: "How could they get at my king?", how: "Castle early, keep the pawns in front of your king at home, and give it a way out of the back row. When their pieces gather nearby, deal with that before your own plans." },
  opening: { name: "Losing ground early", title: "Get everyone into the game", ask: "Which of my pieces hasn't moved yet, and is my king safe?", how: "In the opening, a new piece out or a castled king usually beats moving the same piece twice.", quiet: true },
  plan: { name: "Drifting in quiet positions", title: "Give your worst piece a job", ask: "Which of my pieces is doing the least?", how: "When there's nothing to win and nothing to save, make your least useful piece better.", quiet: true },
  ending: { name: "Losing ground in endgames", title: "Use your king in the endgame", ask: "Can my king or a passed pawn do more?", how: "With few pieces left, the king is a strong piece and every pawn near the end counts.", quiet: true },
};

/* ---------- a small, fast board ---------- */
// 64 squares from a8 to h1, each a FEN letter or "". chess.js would take several milliseconds for the same questions.
const parse = fen => fen.split(" ")[0].replace(/\//g, "").replace(/\d/g, d => "-".repeat(d)).split("").map(x => x === "-" ? "" : x);
const sq = s => (8 - s[1]) * 8 + s.charCodeAt(0) - 97, side = p => p < "a" ? "w" : "b", val = p => VAL[p.toLowerCase()], foeOf = c => c === "w" ? "b" : "w";
const LINES = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]], JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
// Squares from which `color` attacks square `to`, cheapest piece first.
function attackers(b, to, color) {
  const out = [], y = to >> 3, x = to & 7, see = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8 ? r * 8 + f : -1;
  const own = (i, kinds) => i >= 0 && b[i] && side(b[i]) === color && kinds.includes(b[i].toLowerCase());
  for (const [r, f] of JUMPS) { const i = see(y + r, x + f); if (own(i, "n")) out.push(i); }
  LINES.forEach(([r, f], k) => {
    for (let n = 1, i; (i = see(y + r * n, x + f * n)) >= 0; n++) {
      if (!b[i]) continue;
      if (own(i, k < 4 ? "rq" : "bq") || n === 1 && (own(i, "k") || k > 3 && own(i, "p") && r === (color === "w" ? 1 : -1))) out.push(i);
      break;
    }
  });
  return out.sort((i, j) => (val(b[i]) || 99) - (val(b[j]) || 99));
}
function moved(b, from, to, promo) {
  const n = b.slice(), p = b[from], low = p.toLowerCase(); n[from] = ""; n[to] = promo ? (side(p) === "w" ? promo.toUpperCase() : promo) : p;
  if (low === "k" && Math.abs(to - from) === 2) { const r = to > from ? to + 1 : to - 2; n[(to + from) / 2] = b[r]; n[r] = ""; }
  if (low === "p" && (to - from) % 8 && !b[to]) n[(from >> 3) * 8 + (to & 7)] = ""; // en passant
  return n;
}
const inCheck = (b, color) => { const k = b.indexOf(color === "w" ? "K" : "k"); return k >= 0 && attackers(b, k, foeOf(color)).length > 0; };
// Material the side `by` wins by capturing on `to` if both then keep capturing there sensibly. Pinned pieces can't join in.
function gain(b, to, by) {
  if (!b[to] || side(b[to]) === by || !val(b[to])) return 0;
  for (const f of attackers(b, to, by)) { const g = gainWith(b, f, to, by); if (g !== null) return Math.max(0, g); }
  return 0;
}
function gainWith(b, from, to, by) { const n = moved(b, from, to); return inCheck(n, by) ? null : val(b[to]) - gain(n, to, foeOf(by)); }

// Follows an engine line and keeps track of what comes off. Pieces are named by the square they stood on at the start.
// Each capture: {ply, mine: it was your piece, type, v, from, at, by: what took it, pair: the other half if it was a direct trade}.
function follow(fen, line, me) {
  let b = parse(fen); const home = b.map((_, i) => i), taken = []; let net = 0;
  const note = (ply, at, from, gone) => {
    const mine = side(b[gone]) === me, x = { ply, mine, type: b[gone].toLowerCase(), v: val(b[gone]), from: home[gone], at, by: home[from] };
    const first = taken.findLast(y => y.by === x.from && y.at === at && !y.pair); if (first) { first.pair = x; x.pair = first; }
    net += mine ? -x.v : x.v; taken.push(x);
  };
  for (const [ply, { uci }] of line.entries()) {
    const from = sq(uci), to = sq(uci.slice(2)), next = moved(b, from, to, uci[4]);
    const gone = b[to] ? to : next.findIndex((p, i) => !p && b[i] && side(b[i]) !== side(b[from])); // the second case is en passant
    if (gone >= 0) note(ply, to, from, gone);
    if (uci[4]) net += (side(b[from]) === me ? 1 : -1) * (VAL[uci[4]] - 1);
    if (b[from].toLowerCase() === "k" && Math.abs(to - from) === 2) home[(to + from) / 2] = home[to > from ? to + 1 : to - 2];
    home[to] = home[from]; b = next;
  }
  // The saved line can stop in the middle of a trade, so let it finish.
  const end = taken.at(-1), by = end && (end.mine ? me : foeOf(me));
  if (end?.ply === line.length - 1 && gain(b, end.at, by) > 0) note(line.length, end.at, attackers(b, end.at, by)[0], end.at);
  return { net, lost: taken.filter(x => x.mine), won: taken.filter(x => !x.mine) };
}
const sum = xs => xs.reduce((t, x) => t + x.v, 0);
// The piece that was really given up, once fair trades are set against each other, or null.
function givenUp(lost, won) {
  const rest = [...lost];
  for (const w of [...won].sort((a, b) => b.v - a.v)) {
    if (w.pair?.v > w.v) continue; // only part of that piece came back
    // Best match first: what it was directly traded for, a later loss of the same size, a smaller piece it was traded for, anything of the same size.
    const i = [x => x === w.pair && x.v === w.v, x => x.v === w.v && x.ply > 1, x => x === w.pair && x.v < w.v, x => x.v === w.v].reduce((i, f) => i < 0 ? rest.findLastIndex(f) : i, -1);
    if (i >= 0) rest.splice(i, 1);
  }
  return rest.find(x => x.ply === 1 && x.v >= 3) || rest.reduce((a, x) => x.v > (a?.v ?? 0) ? x : a, null);
}

/* ---------- which habit is behind a mistake ---------- */
const known = new WeakMap(); // mistake -> {key, piece}
// piece: the piece of yours it cost, or null when nothing of yours was lost.
export function habitOf(m) {
  if (!known.has(m)) { let h; try { h = sort(m); } catch { h = { key: BY_KIND[m?.kind] || "reply", piece: null }; } if (!m) return h; known.set(m, h); }
  return known.get(m);
}
// For a mistake whose lines are missing or don't show the reason.
const BY_KIND = { "Missed checkmate": "mate", "Walked into checkmate": "king", "Missed winning material": "shot", "Positional slip": "plan" };

function sort(m) {
  const me = m.color, foe = foeOf(me), line = m.line || [], refute = m.refute || [], from = sq(m.uci), to = sq(m.uci.slice(2));
  const before = parse(m.fen), after = moved(before, from, to, m.uci[4]), took = !!before[to];
  const best = follow(m.fen, line, me), real = follow(m.fen, refute, me), r = refute[1], h = (key, piece = null) => ({ key, piece });
  const now = i => i === from ? to : i, hangs = i => gain(before, i, foe), hangsNow = i => gain(after, now(i), foe);

  // What you lost. Leave out pieces that were going anyway, and don't let something you could already have taken make up for it.
  const doomed = xs => xs.filter(x => x.from !== from && best.lost.some(y => y.from === x.from && y.at === y.from && !y.pair));
  const extra = doomed(real.lost.filter(x => !x.pair)), net = real.net + sum(extra), yours = real.lost.filter(x => !extra.includes(x));
  const gone = net < 0 ? givenUp(yours, real.won) : yours.find(x => x.ply === 1 && !x.pair && hangs(x.from) >= 2 && real.won.some(w => gain(before, w.from, me) >= x.v)) || null;
  const cost = gone ? Math.max(-net, gone.ply === 1 ? hangsNow(gone.from) - (took && gone.from === from ? val(before[to]) : 0) : 0) : 0;
  // What you passed up: a capture that simply wins something, or a longer line that does.
  const b = m.best || line[0]?.uci || m.uci, target = sq(b.slice(2)), easy = before[target] && !(took && target === to) ? gainWith(before, sq(b), target, me) ?? 0 : 0;
  const ahead = best.net + sum(doomed(best.lost)), missed = (easy >= 2 ? easy : ahead) - Math.max(0, net);

  const back = took && real.lost.find(x => x.ply === 1 && x.from === from); // your capture was simply taken back
  const guards = (b, a, i) => attackers(b, i, me).includes(a);
  const loss = () => {
    const i = gone.from, piece = gone.type;
    if (i === from && (hangsNow(i) > 0 || gone.ply === 1)) return h(took ? "trade" : "into", piece);
    if (i !== from && hangsNow(i) > 0) return h(hangs(i) >= hangsNow(i) - 1 && hangs(i) > 0 ? "threat" : "guard", piece);
    if (r && forks(after, r.uci, me, gone)) return h("fork", piece);
    // Your piece protected it, and they needed another move to cash in.
    if (i !== from && gone.at === i && guards(before, from, i) && !guards(after, to, i)) return h("guard", piece);
    return h(r?.san.includes("+") ? "check" : "reply", piece);
  };
  const win = () => back && target === to ? h("trade", back.type) : h(easy >= 2 || easy === 1 && ahead === 1 ? "free" : line.some((x, i) => i % 2 === 0 && x.uci[4]) ? "ending" : "shot");

  if (m.kind === "Missed checkmate") {
    // Nobody is expected to see a long mate, so then a piece you gave away or passed up is the better lesson.
    const far = m.bestMate ?? 1;
    if (far <= 2) return h("mate");
    if (cost >= 3 && m.after <= 60) return loss();
    return far <= 4 || line[0]?.san.includes("+") && easy < 2 ? h("mate") : win();
  }
  if (m.kind === "Walked into checkmate") {
    const far = +(/mated in (\d+)/.exec(m.evalAfter)?.[1] ?? 1);
    return far > 2 && cost >= (far > 5 ? 3 : 5) && (far > 5 ? gone.ply <= 3 : gone.ply === 1) ? loss() : h("king");
  }
  const end = m.phase === "Endgame", queens = /q/i.test(m.fen.split(" ")[0]);
  // A free piece in plain sight is the clearer lesson when the loss only came moves later.
  if (easy >= 2 && missed >= 2 && gone && gone.ply > 1 && hangsNow(gone.from) <= 0) return win();
  if (cost >= 1 && cost >= missed) return loss();
  if (missed >= 2 || missed >= 1 && easy >= 1 && (m.drop < 20 || end)) return win(); // one pawn doesn't explain a big drop
  if (cost >= 1) return loss();

  // Nothing came off the board, or not within sight.
  const kinds = xs => xs.map(x => x.type.replace("b", "n")).sort().join(); // knights and bishops count as the same
  if (back && sum(real.lost) >= sum(real.won) && kinds(real.lost) !== kinds(real.won)) return h("trade", back.type); // such as two pieces for a rook and a pawn
  if (refute.some((x, i) => i % 2 && x.uci[4])) return h("ending"); // their pawn gets through
  if (m.kind === "Missed winning material") return win();
  if (!end || queens) {
    if (refute.filter((x, i) => i % 2 && x.san.includes("+")).length > 1) return h("check");
    if (r && matesNext(r.fen, foe) || opensKing(m, before, from, to)) return h("king");
  }
  // A big drop in one move isn't drifting: they had a strong answer.
  if (m.kind === "Hung material" || m.kind === "Allowed a tactic" || m.drop >= 20 && (!end || queens)) return h(r?.san.includes("+") ? "check" : "reply");
  // "Use your king" is bad advice while queens can still chase it.
  return h(m.phase === "Opening" ? "opening" : end && !queens ? "ending" : "plan");
}
// Does their reply attack two things at once, one of which is the piece that was then lost?
function forks(b, uci, me, gone) {
  const from = sq(uci), to = sq(uci.slice(2)), foe = foeOf(me), n = moved(b, from, to, uci[4]);
  if (gone.by !== from || gone.ply < 2 || inCheck(n, me) && !attackers(n, n.indexOf(me === "w" ? "K" : "k"), foe).includes(to)) return false; // a check from behind the piece is a check, not a fork
  return n.filter((p, i) => p && side(p) === me && attackers(n, i, foe).includes(to) && (p.toLowerCase() === "k" || val(p) >= 3 && (gainWith(n, to, i, foe) ?? 0) > 0)).length > 1;
}
// Would they have checkmate next if you did nothing about it?
function matesNext(fen, foe) { const f = fen.split(" "); if (inCheck(parse(fen), foeOf(foe))) return false; f[1] = foe; f[3] = "-"; return !!load(f.join(" "))?.moves().some(x => x.endsWith("#")); }
// Castling was the move, or you picked a bad square for the king, gave up castling, or moved a pawn from in front of it.
function opensKing(m, b, from, to) {
  if (m.bestSan?.startsWith("O-O")) return m.phase !== "Opening";
  const k = b.indexOf(m.color === "w" ? "K" : "k"), back = m.color === "w" ? 7 : 0, rights = m.fen.split(" ")[2];
  if (from === k) return Math.abs(to - from) !== 2 && (inCheck(b, m.color) || (m.color === "w" ? /[KQ]/ : /[kq]/).test(rights));
  return b[from].toLowerCase() === "p" && k >> 3 === back && ((k & 7) > 4 || (k & 7) < 3) && Math.abs((from & 7) - (k & 7)) <= 1 && Math.abs((from >> 3) - back) <= 2;
}

/* ---------- the picture across games ---------- */
const usable = r => !r.short && r.accuracy !== null;
// Does the difference between two rates (hits out of n) stand out from ordinary luck?
const clear = (x, y) => Math.abs(x.hit / x.n - y.hit / y.n) >= 1.3 * Math.sqrt(x.hit / x.n ** 2 + y.hit / y.n ** 2);
// Points that decided nothing count for less: the game was already lost before the move, or still won after it.
const counts = m => m.drop * (m.before <= 20 || m.after >= 90 ? .25 : 1);
const HALF = 15, MOST = 50; // games until a mistake counts half; the most one game can add to a habit
let memo = null;
// reviews: newest first. Returns {games, habits: [{key, hits: [{m, r}], urls, games, cost, weight}]}, the one to work on first.
// cost: points of winning chances lost in all. weight: the same after fairness (recent games first, no game counts too much), used for the order.
export function study(reviews) {
  // A saved review and its redone version can share everything but the stale mark.
  const sig = reviews.map(r => `${r.url} ${r.v} ${!!r.stale} ${r.mistakes?.length}`).join();
  if (memo?.sig === sig) return memo;
  const games = reviews.filter(usable), by = {};
  games.forEach((r, i) => {
    const here = {};
    for (const m of r.mistakes) {
      const key = habitOf(m).key, h = by[key] ??= { key, hits: [], urls: new Set(), cost: 0, weight: 0 };
      h.hits.push({ m, r }); h.urls.add(r.url); h.cost += m.drop; here[key] = (here[key] || 0) + counts(m);
    }
    for (const k in here) by[k].weight += Math.min(MOST, here[k]) * .5 ** (i / HALF);
  });
  const habits = Object.values(by).map(h => ({ ...h, games: h.urls.size,
    // Quiet slips are vaguer advice than a lost piece, so they have to cost more to come first. Once is not a habit.
    weight: h.weight * (HABITS[h.key].quiet ? .5 : 1) * (h.urls.size > 1 ? 1 : .3) })).sort((a, b) => b.weight - a.weight);
  return memo = { sig, games, habits };
}
export const habit = (s, key) => s.habits.find(h => h.key === key) || { key, hits: [], urls: new Set(), games: 0, cost: 0, weight: 0 };

/* ---------- your focus ---------- */
const KEY = u => "chess-coach-focus|" + u;
export function getFocus(user) { try { const f = JSON.parse(local.get(KEY(user))); return f && HABITS[f.key] ? f : null; } catch { return null; } }
// since: end time of your newest game when you started, so later games show whether it's working.
export function setFocus(user, key, since) { const f = { key, since }; local.set(KEY(user), JSON.stringify(f)); return f; }

const share = (games, h) => { const on = new Set(games.map(g => g.url)); return { n: games.length, hit: h.hits.filter(x => on.has(x.r.url)).length }; };
// "3 times in 8 games"
export const often = x => `${x.hit === 1 ? "once" : x.hit ? x.hit + " times" : "never"} in ${x.n === 1 ? "1 game" : x.n + " games"}`;
export function progressOn(s, focus) {
  const h = habit(s, focus.key), now = share(s.games.filter(g => g.end > focus.since), h), was = share(s.games.filter(g => g.end <= focus.since), h);
  const a = now.n && now.hit / now.n, b = was.n && was.hit / was.n;
  // Call it only with a fair number of games on both sides, and when it's more than luck.
  const verdict = now.n < 8 || was.n < 8 ? "early" : a > b * .6 && a < b * 1.4 ? "same" : !clear(now, was) ? "early" : a < b ? "better" : "worse";
  return { now, was, verdict };
}
// Habits that changed between your last 10 games and the ones before.
export function trends(s) {
  if (s.games.length < 20) return [];
  const late = s.games.slice(0, 10), early = s.games.slice(10);
  return s.habits.map(h => { const now = share(late, h), was = share(early, h); return { key: h.key, now, was, change: now.hit / now.n - was.hit / was.n }; })
    .filter(t => t.now.hit + t.was.hit >= 5 && clear(t.now, t.was) && Math.abs(t.change) >= .25 && (t.now.hit / t.now.n <= t.was.hit / t.was.n * .6 || t.now.hit / t.now.n >= t.was.hit / t.was.n * 1.4)).sort((a, b) => a.change - b.change);
}
// How often you made something of their big mistakes.
export function punished(games) {
  let n = 0, took = 0;
  for (const r of games) r.moves.forEach((m, i) => {
    if (m.color === r.color || i + 2 >= r.win.length || r.lines[i]?.[0] === m.uci || r.win[i + 1] - r.win[i] < 15) return;
    n++; if (r.lines[i + 1]?.[0] === r.moves[i + 1].uci || r.win[i + 1] - r.win[i + 2] < 5) took++;
  });
  return { n, took };
}
// What the times it happened have in common, as full sentences. Only says so when it's most of them.
export function common(h) {
  const n = h.hits.length, out = []; if (n < 4) return out;
  const top = f => { const c = {}; for (const x of h.hits) { const k = f(x); if (k) c[k] = (c[k] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0]; };
  // Most moves come in the middlegame anyway, so a part of the game is only worth naming when it has more than its share.
  const usual = p => { const rs = [...new Set(h.hits.map(x => x.r))], all = rs.flatMap(r => Object.values(r.phases || {})); return rs.reduce((t, r) => t + (r.phases?.[p] || 0), 0) / (all.reduce((a, b) => a + b, 0) || 1); };
  const piece = top(x => habitOf(x.m).piece), phase = HABITS[h.key].quiet ? null : top(x => x.m.phase), fast = h.hits.filter(x => x.m.rushed).length, low = h.hits.filter(x => x.m.lowTime).length;
  if (piece && piece[1] >= n / 2) out.push(`It was your ${NAME[piece[0]]} ${piece[1]} of ${n} times.`);
  if (fast >= 3 && fast >= n * .4) out.push(`You moved very quickly ${fast} of ${n} times, so a few more seconds there are worth it.`);
  else if (low >= 3 && low >= n * .4) out.push(`You were low on time ${low} of ${n} times.`);
  else if (phase && phase[1] >= n * .6 && phase[1] / n >= usual(phase[0]) * 1.3) out.push(`${phase[1]} of ${n} came in the ${phase[0].toLowerCase()}.`);
  return out;
}

/* ---------- what Clawdmate knows about you ---------- */
const dropAt = (r, i) => r.lines[i]?.[0] === r.moves[i].uci ? 0 : r.win[i] - r.win[i + 1];
const oneIn = (bad, n) => bad ? `1 in ${Math.max(1, Math.round(n / bad))}` : "none";
const points = gs => gs.reduce((t, g) => t + ({ win: 1, draw: .5 }[g.result] || 0), 0) / gs.length;
// Facts about how this player plays, each one counted from their games and left out when there's too little to go on.
// good: true = strength, false = weak spot. size: how much it stands out, for sorting.
export function portrait(s) {
  const games = s.games, out = [], add = (good, size, title, text) => out.push({ good, size, title, text });
  if (games.length < 8) return out;

  // Pace: your own moves outside the opening book, quick ones against considered ones.
  const quick = { n: 0, bad: 0 }, slow = { n: 0, bad: 0 };
  for (const r of games) {
    // Add back the bonus for every move, or quick moves look quicker than they were. Older reviews didn't save it, but the clock going up shows it.
    const clocks = r.moves.filter(m => m.color === r.color).map(m => m.clock), bonus = r.inc ?? Math.ceil(Math.max(0, ...clocks.slice(1).map((c, k) => c !== null && clocks[k] !== null ? c - clocks[k] : 0)));
    let prev = null;
    r.moves.forEach((m, i) => {
      if (m.color !== r.color) return;
      const took = prev !== null && m.clock !== null ? prev - m.clock + bonus : null; prev = m.clock;
      if (took === null || i < r.bookEnd || r.grades[i] === "forced") return;
      const t = took <= 3 ? quick : took >= 8 ? slow : null;
      if (t) { t.n++; if (dropAt(r, i) >= 10) t.bad++; }
    });
  }
  if (quick.n >= 40 && slow.n >= 40) {
    const q = quick.bad / quick.n, w = slow.bad / slow.n, sure = clear({ hit: quick.bad, n: quick.n }, { hit: slow.bad, n: slow.n }), say = `Moves you made within 3 seconds: ${oneIn(quick.bad, quick.n)} was a mistake. Moves you thought about for 8 seconds or more: ${oneIn(slow.bad, slow.n)}.`;
    if (sure && q >= w * 1.4 && quick.bad >= 5) add(false, q / (w || q / 3), "You rush", say + " Try one slow breath before you let go of a piece.");
    else if (sure && w >= q * 1.4 && slow.bad >= 5) add(true, 1.2, "Your quick moves hold up", say + " Long thinks usually come in harder positions, so use some of that time to check your move is safe.");
  }

  // Parts of the game
  const NAMES = { Opening: "first ten moves", Middlegame: "middle of the game", Endgame: "endgame" };
  const ph = Object.keys(NAMES).map(p => ({ p, n: games.reduce((t, g) => t + (g.phases[p] || 0), 0), bad: games.reduce((t, g) => t + g.mistakes.filter(m => m.phase === p).length, 0) }))
    .filter(x => x.n >= 50).map(x => ({ ...x, rate: x.bad / x.n })).sort((a, b) => a.rate - b.rate);
  if (ph.length > 1) {
    const a = ph[0], z = ph.at(-1);
    if (z.bad >= 5 && z.rate >= a.rate * 1.5 && clear({ hit: a.bad, n: a.n }, { hit: z.bad, n: z.n })) {
      add(true, 1.3, `You're steadiest in the ${NAMES[a.p]}`, `Only ${oneIn(a.bad, a.n)} of your moves there is a real mistake.`.replace("Only none of your moves there is a real mistake", "Not one real mistake there"));
      add(false, z.rate / (a.rate || z.rate / 3), `You slip most in the ${NAMES[z.p]}`, `${oneIn(z.bad, z.n)} of your moves there is a mistake.`);
    }
  }

  // Holding on to good positions, and fighting from bad ones
  const top = g => Math.max(...g.win), low = g => Math.min(...g.win), ahead = games.filter(g => top(g) >= 85), won = ahead.filter(g => g.result === "win").length;
  if (ahead.length >= 5) {
    const r = won / ahead.length, say = `You were clearly winning in ${ahead.length} games and won ${won} of them.`;
    if (r >= .85) add(true, 1.5, "You finish the job", say); else if (r < .7) add(false, 2.2 - r, "Winning games slip away", say + " When you're ahead, trade pieces and keep your king safe.");
  }
  const behind = games.filter(g => low(g) <= 15), saved = behind.filter(g => g.result !== "loss").length;
  if (behind.length >= 5 && saved >= behind.length * .25) add(true, 1 + saved / behind.length, "You don't give up", `You were losing badly in ${behind.length} games and still saved ${saved} of them.`);

  const p = punished(games);
  if (p.n >= 8) {
    const r = p.took / p.n, say = `Your opponents made ${p.n} big mistakes, and you made the most of ${p.took}.`;
    if (r >= .7) add(true, 1 + r, "You pounce on mistakes", say); else if (r < .5) add(false, 2 - r, "You let them off the hook", say + " When they make a strange move, ask what it gives you.");
  }

  // Openings and colors, by results
  for (const [c, name] of [["w", "White"], ["b", "Black"]]) {
    const by = {}; for (const g of games) if (g.color === c) (by[g.opening] ??= []).push(g);
    for (const [o, gs] of Object.entries(by)) {
      if (gs.length < 5 || o === "Unknown opening") continue;
      // Results alone may come from what happened much later, so the position after ten moves has to agree.
      const r = points(gs), out10 = Math.round(gs.reduce((t, g) => t + g.win[Math.min(20, g.win.length - 1)], 0) / gs.length), [w, l] = ["win", "loss"].map(x => gs.filter(g => g.result === x).length), d = gs.length - w - l, say = `As ${name}: ${w} won, ${l} lost${d ? `, ${d} drawn` : ""}. After ten moves your winning chances were about ${out10}% on average.`;
      if (r >= .7 && out10 >= 50) add(true, 1 + r, `The ${o} suits you`, say); else if (r <= .3 && out10 < 50) add(false, 1.9 - r, `The ${o} isn't working yet`, say);
    }
  }

  // Playing again right after a loss
  const again = [], rest = [];
  games.forEach((g, i) => { const b = games[i + 1]; if (b) (b.result === "loss" && g.end - b.end < 2700 ? again : rest).push(g); });
  if (again.length >= 8 && rest.length >= 8 && points(rest) - points(again) >= .3)
    add(false, 1.6, "Losses come in streaks", `Right after a loss you won ${again.filter(g => g.result === "win").length} of ${again.length}. The rest of the time it's ${rest.filter(g => g.result === "win").length} of ${rest.length}. Take a short break after a loss.`);
  return out.sort((a, b) => b.size - a.size);
}
// Games in a row, ending with this one, without the habit you're working on.
function streak(s, r, key) {
  const h = habit(s, key), from = s.games.findIndex(g => g.url === r.url); let n = 0;
  if (from >= 0) while (from + n < s.games.length && !h.urls.has(s.games[from + n].url)) n++;
  return n;
}

/* ---------- one game, seen next to the others ---------- */
// The same habit in games before this one, newest first.
export const earlier = (s, m, r) => habit(s, habitOf(m).key).hits.filter(x => x.r.end < r.end);
const times = n => n === 1 ? "1 earlier game" : `${n} earlier games`;
export function recurrence(s, m, r) {
  const n = new Set(earlier(s, m, r).map(x => x.r.url)).size;
  return n ? `Also in ${times(n)}` : "";
}
const moves = ms => { const a = [...new Set(ms.map(m => m.no))]; return a.length === 1 ? `move ${a[0]}` : `moves ${a.slice(0, -1).join(", ")} and ${a.at(-1)}`; };
// The headline for a finished game: your focus first, then whatever cost you most.
export function takeaway(s, r, focus) {
  // A game from before you picked this focus can show the slip, but it can't show you avoiding it on purpose.
  if (focus && r.end <= focus.since && !r.mistakes.some(m => habitOf(m).key === focus.key)) focus = null;
  const l = r.lesson, f = focus && HABITS[focus.key], low = x => x[0].toLowerCase() + x.slice(1);
  if (!usable(r) || !r.mistakes.length && !f || !l.kind && r.mistakes.length) return l;
  if (f) {
    const hits = r.mistakes.filter(m => habitOf(m).key === focus.key);
    if (hits.length) return { title: f.title, body: `The slip you're working on came up on ${moves(hits)}: ${low(f.name)}. Next time, stop and ask: “${f.ask}”` };
    const run = streak(s, r, focus.key), good = run > 1 ? `That's ${run} reviewed games in a row without the slip you're working on (${low(f.name)}).` : `The slip you're working on (${low(f.name)}) didn't come up here.`;
    if (!r.mistakes.length) return { title: l.title, body: `${good} ${l.body}` };
    const m = worst(r), h = HABITS[habitOf(m).key];
    return { title: "You kept your focus", body: `${good} What cost you most was move ${m.no}: ${low(h.name)}. There, ask: “${h.ask}”` };
  }
  const m = worst(r), h = HABITS[habitOf(m).key];
  return { title: h.title, body: `Move ${m.no} cost you most: ${low(h.name)}. Next time, ask: “${h.ask}”` };
}
const worst = r => r.mistakes.reduce((a, b) => b.drop > a.drop ? b : a);

// Praise for doing the thing you're working on, or "" if this move wasn't a test of it.
export function kept(r, i, focus) {
  const mv = r.moves[i], fen = i ? r.moves[i - 1].fen : r.start;
  if (!focus || mv.color !== r.color || r.win[i] - r.win[i + 1] >= 5 && r.lines[i]?.[0] !== mv.uci) return "";
  if (focus.key === "threat") {
    const c = load(fen), old = [...looseBefore(fen, r.color)].filter(q => VAL[c.get(q)?.type] >= 3), still = loose(load(mv.fen), r.color);
    const q = old.find(q => q === mv.uci.slice(0, 2) ? !still.has(mv.uci.slice(2, 4)) : !still.has(q));
    return q ? `Your ${NAME[c.get(q).type]} on ${q} was under attack, and you dealt with it. That's exactly what you're working on.` : "";
  }
  // Taking back right away is routine, so it isn't worth praise.
  const back = i && r.moves[i - 1].san.includes("x") && r.moves[i - 1].uci.slice(2, 4) === mv.uci.slice(2, 4);
  if (focus.key === "free") return !back && freebie(fen, mv.uci) ? "You saw a capture that wins something, and you took it. That's exactly what you're working on." : "";
  if (focus.key === "mate") return mv.san.endsWith("#") ? "You found the checkmate. That's exactly what you're working on." : "";
  return "";
}

// A question for Claude about you, not about one position.
export function askClaude(s, focus) {
  const list = s.habits.slice(0, 5).map(h => `${HABITS[h.key].name}: ${h.hits.length} times in ${h.games} of ${s.games.length} games`).join("; ");
  const me = portrait(s).map(x => `${x.title}: ${x.text}`).join(" "), h = habit(s, focus?.key ?? s.habits[0]?.key), eg = h.hits.slice(0, 4).map(({ m }) => `FEN ${m.fen}: I played ${m.san}, better was ${m.bestSan}${m.rushed ? " (I moved almost instantly)" : ""}`).join("\n");
  return `Please act as my chess coach. I'm a casual player rated about ${s.games[0]?.rating ?? "unknown"}. These are the mistakes that keep coming back in my games: ${list}.${me ? `\n\nMore about how I play: ${me}` : ""}\n\nI want to work on "${HABITS[h.key]?.name}" first. Recent examples:\n${eg}\n\nWhat do these have in common, what am I probably not seeing, and what short routine should I follow before each move? Use plain words, not chess jargon, and please don't just list engine moves.`;
}
