// Turns one finished chess.com game into a review: win chances per move, key mistakes, and plain-language reasons.
import { Chess } from "./vendor/chess.js";
import { describe, sacrifice, freebie } from "./commentary.js";
import { addBook } from "./book.js";

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
// How long the engine looks at a position. Everything gets SCAN; CLOSE is for grades that could go either way, DEEP for your own mistakes.
const SCAN = ["nodes 80000", 2], CLOSE = ["nodes 200000", 2], DEEP = ["nodes 600000", 4];
// Points of winning chances, the same cut-offs chess.com publishes for its expected points (0.02, 0.05, 0.10, 0.20).
const GOOD = 2, INACCURACY = 5;
export const MISTAKE = 10; const BLUNDER = 20;
const RUIN = 35;
export const VERSION = 13;

// Winning chances from an engine score. Lichess published this curve for players around 2300; weaker players turn the same lead into a win
// less often, so the curve is flatter for them. chess.com says its curve depends on the rating too, but not how, so the amount is our estimate.
const LICHESS = 0.00368208;
export const slopeFor = rating => LICHESS * (0.65 + 0.35 * Math.max(0, Math.min(1, ((rating || 1200) - 400) / 1800)));
export const winPct = (c, slope = LICHESS) => Math.abs(c) >= 10000 ? (c > 0 ? 100 : 0) : 100 / (1 + Math.exp(-slope * Math.max(-1500, Math.min(1500, c))));

// Brings a saved review up to date without running the engine again, or returns null if it's too old to use.
// r.stale = true: still good to show and to learn from, but graded from less than we look at now, so the game should be reviewed again when there's time.
export function upgrade(r) {
  if (r.v === VERSION) return r;
  if (!(r.v >= 9 && r.v < VERSION)) return null;
  // Version 12 saved everything the grades are read from.
  if (r.v === 12 && !r.stale && r.cp) { gradeAll(r, {}, true); r.v = VERSION; return r; }
  if (r.v === 12) return Object.assign(r, { v: VERSION, stale: true });
  if (r.v === 9) addBook(r);
  if (r.v < 11) settle(r);
  rescale(r);
  return Object.assign(r, { v: VERSION, stale: true });
}
// Up to version 11 every player got Lichess's curve. Moves the numbers onto the curve for this player's rating and redoes what follows from them.
// The special grades stay: they need second-best moves, which weren't saved.
function rescale(r) {
  const slope = slopeFor(r.rating), fens = [r.start, ...r.moves.map(m => m.fen)];
  const back = p => Math.log(p / (100 - p)) / LICHESS, to = p => p <= 0 ? 0 : p >= 100 ? 100 : winPct(back(p), slope);
  const score = i => { const m = r.evals[i].match(/^(mate|mated) in (\d+)/), c = back(r.win[i]); return m && Math.abs(c) > 1499 ? (m[1] === "mate" ? 10000 - m[2] : m[2] - 10000) : Math.round(c); };
  const cps = r.win.map((_, i) => score(i)), fix = t => t && t.replace(/(\d+)%/g, (_, p) => `${Math.round(to(+p))}%`);
  r.win = r.win.map(to);
  const old = Object.fromEntries(r.mistakes.map(m => [m.ply, m])), drops = dropsOf(r);
  r.mistakes = []; r.counts = { me: {}, opp: {} };
  r.moves.forEach((m, i) => {
    const d = drops[i], g = r.grades[i], mine = m.color === r.color;
    if (d >= MISTAKE || !["best", "great", "brilliant", "forced", "book"].includes(g)) r.grades[i] = g === "miss" && d >= MISTAKE || g === "tricky" && d >= GOOD && d < MISTAKE ? g : plain(d);
    const c = r.counts[mine ? "me" : "opp"]; c[r.grades[i]] = (c[r.grades[i]] || 0) + 1;
    r.notes[i] = { text: fix(r.notes[i].text), better: fix(r.notes[i].better) };
    if (mine && d >= MISTAKE && !(i === r.moves.length - 1 && over(m.fen))) {
      const k = old[i] || mistakeOf(r, i, cps[i], cps[i + 1], fens[i], []);
      r.mistakes.push({ ...k, before: Math.round(r.win[i]), after: Math.round(r.win[i + 1]), drop: d });
    }
  });
  r.lesson = lessonOf(r);
}
// Parts of the game and the opening's short name, read off the finished review.
function settle(r) {
  r.phases = {};
  r.moves.forEach((m, i) => { if (m.color === r.color) { const p = phaseOf(i ? r.moves[i - 1].fen : r.start); r.phases[p] = (r.phases[p] || 0) + 1; } });
  for (const m of r.mistakes) m.phase = phaseOf(m.fen);
  r.opening = r.names.at(-1)?.split(":")[0] || r.opening;
  return r;
}

const cp = l => l.mate !== undefined ? (l.mate > 0 ? 10000 - l.mate : -10000 - l.mate) : l.cp;
const text = c => Math.abs(c) > 9000 ? (c > 0 ? "mate in " : "mated in ") + (10000 - Math.abs(c)) : (c >= 0 ? "+" : "−") + Math.abs(c / 100).toFixed(1);
const uciMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export function lineOf(fen, ucis, n = 6) {
  const c = new Chess(fen), out = [];
  for (const u of ucis.slice(0, n)) {
    let m; try { m = c.move(uciMove(u)); } catch { break; }
    out.push({ san: m.san, uci: u, fen: c.fen(), piece: m.piece, captured: m.captured, promotion: m.promotion, color: m.color, to: m.to });
  }
  return out;
}
// Material won or lost for `color` along a line; runs on past `plies` while captures continue.
function swing(line, color, plies) {
  let t = 0;
  for (let i = 0; i < line.length; i++) {
    const m = line[i];
    if (i >= plies && (!m.captured || i >= plies + 4)) break;
    const v = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
    t += m.color === color ? v : -v;
  }
  return t;
}
function phaseOf(fen) {
  const f = fen.split(" ");
  // With queens on, it only counts as an endgame once almost everything else is gone.
  if ((f[0].match(/[nbrq]/gi) || []).length <= (/q/i.test(f[0]) ? 4 : 6)) return "Endgame";
  return +f[5] <= 10 ? "Opening" : "Middlegame";
}
const pts = n => n === 1 ? "a pawn" : n <= 3 ? `about ${n} points of material` : n === 5 ? "5 points of material (the value of a rook)" : `${n} points of material`;

function explain(m, before, bestLine, refute, lost, lostLong, gain) {
  const him = m.color === "w" ? "Black" : "White", b0 = bestLine[0], r = refute[1];
  if (m.kind === "Missed checkmate") return `You had checkmate in ${m.bestMate}, starting with ${b0.san}.`;
  if (m.kind === "Walked into checkmate") return `After ${m.san}, ${him} can force checkmate${r ? `, starting with ${r.san}` : ""}.`;
  if (m.kind === "Hung material") return r?.captured
    ? `After ${m.san}, ${him} takes your ${NAME[r.captured]} on ${r.to} with ${r.san}, and you end up down ${pts(-lost)} from the exchange.`
    : `${m.san} loses ${pts(-lost)} straight away.`;
  if (m.kind === "Missed winning material") return `${b0.san} wins ${pts(gain)}${b0.captured ? "" : " a few moves later"}. ${m.san} let that chance go.`;
  if (m.kind === "Allowed a tactic") return `${m.san} looks playable, but ${r ? `${r.san} starts` : "it allows"} a sequence that costs you ${pts(-lostLong)}.`;
  if (m.kind === "Lost a pawn") return r?.captured === "p"
    ? `After ${m.san}, ${him} wins a pawn with ${r.san}. ${b0.san} avoids that.`
    : `${m.san} costs you about a pawn's worth of material within a few moves. ${b0.san} avoids that.`;
  const piece = NAME[b0.piece];
  let why = `${b0.san} was stronger`;
  if (b0.san.startsWith("O-O")) why = `Castling with ${b0.san} was stronger. It gets your king safe and brings a rook into play`;
  else if ((b0.piece === "n" || b0.piece === "b") && /[18]/.test(b0.uci[1]) && m.phase === "Opening") why = `Developing your ${piece} with ${b0.san} was stronger`;
  else if (b0.san.includes("+")) why = `The check ${b0.san} was stronger because ${him} has to respond to it`;
  else if (b0.captured) why = `Taking the ${NAME[b0.captured]} with ${b0.san} was stronger`;
  else if (new Chess(before).isAttacked(b0.uci.slice(0, 2), m.color === "w" ? "b" : "w") && b0.piece !== "p") why = `Your ${piece} on ${b0.uci.slice(0, 2)} was under attack, and ${b0.san} was the best way to handle it`;
  return `${why}. ${m.san} doesn't lose any pieces in the main line, but it leaves you with a clearly worse position.`;
}

const over = fen => new Chess(fen).isGameOver();
const plain = d => d >= BLUNDER ? "blunder" : d >= MISTAKE ? "mistake" : d >= INACCURACY ? "inaccuracy" : d >= GOOD ? "good" : "excellent";
// What each move cost the side that played it, in points of winning chances.
const dropsOf = r => r.moves.map((m, i) => r.lines[i]?.[0] === m.uci ? 0 : Math.max(0, (m.color === r.color ? 1 : -1) * (r.win[i] - r.win[i + 1])));
// What the move on ply i did, against what was possible. b and a: engine scores before and after, from the side of the player who moved.
function consequences(r, i, fen, b, a) {
  const { uci, color } = r.moves[i], bestLine = lineOf(fen, r.lines[i] || [], 10), refute = lineOf(fen, [uci, ...(r.lines[i + 1] || [])], 11);
  return { bestLine, refute, lost: swing(refute, color, 2), lostLong: swing(refute, color, 6), gain: swing(bestLine, color, 5), mate: b > 9000 && a <= 9000, mated: a < -9000 && b >= -9000 };
}
// The record of one of your own mistakes. lines: every engine line from the position before it, if we have them.
function mistakeOf(r, i, b, a, fen, lines) {
  const mv = r.moves[i], slope = slopeFor(r.rating), { bestLine, refute, lost, lostLong, gain, mate, mated } = consequences(r, i, fen, b, a);
  const kind = mate ? "Missed checkmate" : mated ? "Walked into checkmate"
    : lost <= -2 && gain > lost ? "Hung material"
    : gain >= 2 && gain > lostLong ? "Missed winning material"
    : lostLong <= -2 && gain > lostLong ? "Allowed a tactic"
    : Math.min(lost, lostLong) <= -1 && gain > Math.min(lost, lostLong) ? "Lost a pawn" : "Positional slip";
  const base = +(r.base || 0), before = i > 1 ? r.moves[i - 2].clock : base || null, spent = base && mv.clock !== null && before !== null ? Math.max(0, before - mv.clock + (r.inc || 0)) : null;
  const m = {
    id: `${r.url}#${i}`, url: r.url, ply: i, no: +fen.split(" ")[5], fen, color: mv.color, phase: phaseOf(fen), kind,
    last: r.moves[i - 1]?.uci ?? null, san: mv.san, uci: mv.uci, best: bestLine[0].uci, bestSan: bestLine[0].san,
    good: lines.filter(l => winPct(b, slope) - winPct(cp(l), slope) <= 4 && l.pv[0] !== mv.uci).map(l => l.pv[0]),
    before: Math.round(winPct(b, slope)), after: Math.round(winPct(a, slope)), drop: winPct(b, slope) - winPct(a, slope), evalBefore: text(b), evalAfter: text(a), bestMate: b > 9000 ? 10000 - b : null,
    lowTime: !!(base && mv.clock !== null && mv.clock < base * 0.1), rushed: spent !== null && spent < base / 150,
  };
  m.why = explain(m, fen, bestLine, refute, lost, lostLong, gain);
  m.line = bestLine.slice(0, 6).map(({ san, uci, fen }) => ({ san, uci, fen }));
  m.refute = refute.slice(0, 6).map(({ san, uci, fen }) => ({ san, uci, fen }));
  return m;
}

// Grades and explains every move from the numbers on the review, without the engine. With costly set, only the moves that lose 10+ points: that's quick
// enough to do for every saved game when the app opens.
function gradeAll(r, sacs = {}, costly = false) {
  const moves = r.moves, fens = [r.start, ...moves.map(m => m.fen)], slope = slopeFor(r.rating), pct = c => winPct(c, slope), last = moves.length - 1, drops = dropsOf(r);
  const captured = i => i < 0 || !moves[i].san.includes("x") ? null : new Chess(fens[i]).get(moves[i].uci.slice(2, 4))?.type || "p"; // nothing there: en passant
  if (!costly) r.counts = { me: {}, opp: {} };
  const mistakeAt = Object.fromEntries(r.mistakes.map(m => [m.ply, m]));
  moves.forEach((m, i) => {
    if (costly && !(drops[i] >= MISTAKE)) return;
    const mine = m.color === r.color, own = j => mine ? r.win[j] : 100 - r.win[j], d = drops[i], after = own(i + 1);
    const recapture = m.san.includes("x") && moves[i - 1]?.san.includes("x") && moves[i - 1].uci.slice(2, 4) === m.uci.slice(2, 4);
    const isBest = r.lines[i]?.[0] === m.uci || m.san.endsWith("#"), only = r.second[i] === null, gap = specialGap(r, i, slope);
    // What you'd have had without this move: the next best one, or the best one if this wasn't it.
    const without = m.san.endsWith("#") ? 100 : isBest ? (only ? 0 : mine ? pct(r.second[i]) : 100 - pct(r.second[i])) : own(i);
    let grade = m.san.endsWith("#") ? "best" : only ? "forced" : isBest ? "best" : plain(d), sac = null, chance = false;
    if (["best", "excellent"].includes(grade) && !m.san.endsWith("#")) {
      // Brilliant: a sound piece sacrifice, the best move or nearly, that doesn't leave you worse, when you weren't winning easily anyway.
      if (!recapture && after >= 45 && without < WON) sac = (sacs[i] ??= sacrifice(fens[i], m.uci, m.fen, m.color) || false) || null;
      if (sac) grade = "brilliant";
      // Great: the only good move, unless it was the obvious one.
      else if (gap !== null && gap >= greatGap(slope) && after >= 40 && without < WON && !recapture && !freebie(fens[i], m.uci)) grade = "great";
    }
    if (d >= MISTAKE && !["best", "forced"].includes(grade)) {
      const s = mine ? 1 : -1, x = consequences(r, i, fens[i], s * r.cp[i], s * r.cp[i + 1]);
      chance = i > 0 && own(i) - own(i - 1) >= MISTAKE - 2;
      // Miss: you had the upper hand, or a mate, and let it slip with a move that does no harm of its own.
      if (!x.mated && Math.min(x.lost, x.lostLong) >= 0 && (x.mate || own(i) >= 60 && after >= 35)) grade = "miss";
      // Blunder: chess.com keeps it for moves that lose material or allow mate. Anything else that costs as much is a mistake, unless it throws away nearly everything.
      else if (grade === "blunder" && !x.mated && x.lost > -2 && d < RUIN) grade = "mistake";
    }
    // Tricky: not the top move, but every reply except one lets the position slip, and that reply isn't a plain recapture.
    const answer = r.lines[i + 1]?.[0], replyGap = i < last ? specialGap(r, i + 1, slope, true) : null;
    const obvious = !answer || answer.slice(2, 4) === m.uci.slice(2, 4) || freebie(m.fen, answer);
    if (["good", "inaccuracy"].includes(grade) && replyGap >= MISTAKE && !obvious && after >= 25 && after <= 90) grade = "tricky";
    const c = r.counts[mine ? "me" : "opp"], was = costly && r.grades[i], book = costly && r.notes[i].text.match(/ (It does have a name: |That's the first move out of book).*$/)?.[0];
    if (grade === was) return;
    if (was && !--c[was]) delete c[was];
    c[grade] = (c[grade] || 0) + 1; r.grades[i] = grade;
    r.notes[i] = describe({ fen: fens[i], san: m.san, uci: m.uci, after: m.fen, mine, color: m.color, grade, before: r.win[i], now: r.win[i + 1],
      best: lineOf(fens[i], r.lines[i] || [], 8), reply: lineOf(m.fen, r.lines[i + 1] || [], 8), gap, mistake: mistakeAt[i] || null, sac, chance,
      last: i ? { to: moves[i - 1].uci.slice(2, 4), captured: captured(i - 1) } : null });
    if (book) r.notes[i].text += book;
  });
  if (!costly) settle(addBook(r));
}

export const HOW = { checkmated: "checkmate", resigned: "resignation", timeout: "timeout", abandoned: "abandonment", agreed: "agreement", repetition: "repetition", stalemate: "stalemate", insufficient: "not enough pieces", timevsinsufficient: "timeout with too few pieces", "50move": "the 50-move rule" };

// chess.com's own accuracy for a game that has been through its Game Review, or null. It can appear later than our review, so read it from the newest copy of the game.
export function siteAccuracy(raw, user) {
  const a = raw.accuracies, white = raw.white.username.toLowerCase() === user.toLowerCase();
  return Number.isFinite(a?.white) && Number.isFinite(a?.black) ? { me: white ? a.white : a.black, opp: white ? a.black : a.white } : null;
}
// Cheap facts about a game that need no engine.
export function gameInfo(raw, user) {
  const white = raw.white.username.toLowerCase() === user.toLowerCase();
  const me = white ? raw.white : raw.black, op = white ? raw.black : raw.white;
  const result = me.result === "win" ? "win" : op.result === "win" ? "loss" : "draw";
  let o = (raw.eco || raw.pgn.match(/\[ECOUrl "([^"]+)"/)?.[1] || "").split("/").pop().split(/-?\d+\./)[0].replace(/-/g, " ").trim();
  o = o.match(/^.*?\b(?:Defense|Opening|Game|Gambit|Attack|System)\b/)?.[0] || o || "Unknown opening";
  return { url: raw.url, end: raw.end_time, tc: raw.time_class, color: white ? "w" : "b", opponent: op.username, oppRating: op.rating, rating: me.rating, result, how: HOW[result === "win" ? op.result : me.result] || "", opening: o, siteAccuracy: siteAccuracy(raw, user) };
}

export async function reviewGame(raw, user, pool, prio, onProgress = () => {}) {
  const info = gameInfo(raw, user), me = info.color;
  const c = new Chess(); c.loadPgn(raw.pgn);
  const clocks = {};
  for (const { fen, comment } of c.getComments()) {
    const t = comment?.match(/%clk (\d+):(\d+):([\d.]+)/);
    if (t) clocks[fen] = +t[1] * 3600 + +t[2] * 60 + +t[3];
  }
  const h = c.history({ verbose: true });
  const moves = h.map(m => ({ san: m.san, uci: m.lan, color: m.color, fen: m.after, clock: clocks[m.after] ?? null }));
  const start = h[0]?.before ?? c.fen(), fens = [start, ...moves.map(m => m.fen)];
  const out = { v: VERSION, ...info, start, moves, win: Array(fens.length).fill(null), evals: Array(fens.length).fill(""), mistakes: [], accuracy: null, topMoves: 0, myMoves: 0, phases: {}, short: moves.length < 6, grades: [], notes: [], lines: [], oppAccuracy: null, counts: { me: {}, opp: {} } };
  const [, base, inc] = (raw.time_control || "").match(/^(\d+)(?:\+(\d+))?$/) || [];
  if (base) { out.base = +base; out.inc = +(inc || 0); }
  const slope = slopeFor(info.rating), pct = c => winPct(c, slope), last = moves.length - 1, ended = over(fens.at(-1));
  const sign = i => moves[i].color === me ? 1 : -1, toMove = fens.map(f => f.split(" ")[1] === me ? 1 : -1);
  const looks = [], level = []; // every line the engine gave for a position, and how long it looked: 1 SCAN, 2 CLOSE, 3 DEEP
  out.cp = Array(fens.length).fill(null); out.second = Array(fens.length).fill(null); // scores of the best and second-best move, from your side
  async function look(i, n) {
    const r = await pool.run(fens[i], ...[SCAN, CLOSE, DEEP][n - 1], prio);
    level[i] = n; if (!r.lines.length) return;
    looks[i] = r.lines; out.lines[i] = r.lines[0].pv.slice(0, 11);
    out.cp[i] = toMove[i] * cp(r.lines[0]); out.second[i] = r.lines[1] ? toMove[i] * cp(r.lines[1]) : null;
    out.win[i] = pct(out.cp[i]); out.evals[i] = text(out.cp[i]);
  }
  let done = 0;
  await Promise.all(fens.map(async (fen, i) => {
    if (i === last + 1 && ended) {
      const mate = new Chess(fen).isCheckmate();
      out.cp[i] = mate ? -toMove[i] * 10000 : 0; out.evals[i] = mate ? "checkmate" : "draw"; out.win[i] = pct(out.cp[i]); level[i] = 9;
    } else await look(i, 1);
    out.cp[i] ??= 0; out.win[i] ??= 50;
    onProgress(++done / fens.length * 0.7, out);
  }));

  // Look longer only where it can change a grade: mistakes, moves close to a cut-off, and moves that may be great or brilliant.
  const sacs = {}, near = (x, line, by) => Math.abs(x - line) < by;
  for (let round = 0; round < 2; round++) {
    const want = [], ask = (i, n) => { if (!(level[i] >= n)) want[i] = Math.max(want[i] || 0, n); }, drops = dropsOf(out);
    moves.forEach((m, i) => {
      const d = drops[i], special = specialGap(out, i, slope);
      if (m.san.endsWith("#")) return;
      if (d >= MISTAKE) { ask(i, sign(i) > 0 ? 3 : 2); ask(i + 1, 2); }
      else if (near(d, INACCURACY, 2) || near(d, MISTAKE, 3)) { ask(i, 2); ask(i + 1, 2); }
      else if (special !== null && near(special, greatGap(slope), 4)) ask(i, 2);
      if (d < 4 && (sacs[i] ??= sacrifice(fens[i], m.uci, m.fen, m.color) || false)) { ask(i, 2); ask(i + 1, 2); }
    });
    const list = Object.keys(want).map(Number); let n = 0;
    await Promise.all(list.map(async i => { await look(i, want[i]); onProgress(0.7 + 0.15 * (round + ++n / list.length), out); }));
  }

  const drops = dropsOf(out);
  moves.forEach((m, i) => {
    if (m.color !== me) return;
    const ph = phaseOf(fens[i]); out.phases[ph] = (out.phases[ph] || 0) + 1; out.myMoves++;
    if (out.lines[i]?.[0] === m.uci) out.topMoves++;
    if (drops[i] >= MISTAKE && !(i === last && ended)) out.mistakes.push({ ...mistakeOf(out, i, out.cp[i], out.cp[i + 1], fens[i], looks[i]), drop: drops[i] });
  });
  // Lichess's accuracy formula, on Lichess's own curve, which is what it was made for.
  const avg = mine => {
    const a = moves.flatMap((m, i) => (m.color === me) !== mine ? [] : [Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (drops[i] && Math.max(0, sign(i) * (winPct(out.cp[i]) - winPct(out.cp[i + 1]))))) - 3.1669))]);
    return a.length ? Math.round(a.reduce((x, y) => x + y) / a.length) : null;
  };
  out.accuracy = avg(true); out.oppAccuracy = avg(false);

  gradeAll(out, sacs);
  out.lines = out.lines.map(l => l.slice(0, 8));
  out.lesson = lessonOf(out);
  onProgress(1, out);
  return out;
}
const WON = 85; // from here on a game counts as already won
// How far behind the second-best move is when the best one was played (or for the side to reply, if any), in points for the side to move. null if it wasn't, or there was no choice.
function specialGap(r, i, slope, any) {
  if (r.second[i] === null || !any && r.lines[i]?.[0] !== r.moves[i]?.uci) return null;
  return Math.abs(winPct(r.cp[i], slope) - winPct(r.second[i], slope));
}
// chess.com is more generous with great moves for newer players. The flatter curve alone would do the opposite, so this line shrinks along with it.
const greatGap = slope => MISTAKE * slope / LICHESS;

export const HABIT = {
  "Hung material": ["Check what they can take", "Before you let go of a piece, look at every capture your opponent will have. This one habit stops most lost pieces."],
  "Missed winning material": ["Look at your forcing moves first", "Before settling on a quiet move, check your own checks, captures and threats. There was a winning shot on the board."],
  "Allowed a tactic": ["Picture their best reply", "Once you've picked a move, ask what your opponent's most annoying answer is, and follow it two moves deep."],
  "Missed checkmate": ["Look at every check", "When their king is exposed, go through each check before anything else, even ones that look silly."],
  "Walked into checkmate": ["Your king comes first", "When pieces are gathering near your king, find your opponent's checks before you make your own plans."],
  "Lost a pawn": ["Check what your piece was guarding", "Before you move a piece, look at what it was protecting. Small pawn losses add up, especially in endgames."],
  "Positional slip": ["Give your worst piece a job", "When there's nothing to win, improve your least useful piece or make your king safer."],
};
function lessonOf(g) {
  if (g.short) return { title: "Too short to review", body: "This game ended before there was much to learn from it." };
  const end = g.win.at(-1);
  if (g.result === "loss" && g.how === "timeout" && end >= 40) return { title: "The clock beat you, not the position", body: `You still had about a ${Math.round(end)}% chance when your time ran out. Decide faster on moves where nothing is under attack.` };
  if (!g.mistakes.length) return { title: g.result === "loss" ? "No single big mistake" : "Clean game", body: g.result === "loss" ? "You were outplayed bit by bit, with no one move to blame. Step through the graph to see where it drifted." : "No move cost you more than 10 points of winning chances." };
  const by = {};
  for (const m of g.mistakes) by[m.kind] = (by[m.kind] || 0) + m.drop;
  const kind = Object.entries(by).sort((a, b) => b[1] - a[1])[0][0];
  const worst = g.mistakes.filter(m => m.kind === kind).sort((a, b) => b.drop - a.drop)[0];
  return { title: HABIT[kind][0], body: `${HABIT[kind][1]} It mattered most on move ${worst.no}.`, kind };
}
