// Turns one finished chess.com game into a review: win chances per move, key mistakes, and plain-language reasons.
import { Chess } from "./vendor/chess.js";
import { describe, sacrifice, freebie } from "./commentary.js";
import { addBook } from "./book.js";

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const SCAN = "nodes 80000", DEEP = "nodes 800000", CHECK = "nodes 300000", LIGHT = "nodes 200000";
export const MISTAKE = 10, BLUNDER = 20; // points of winning chances
export const VERSION = 11;
// Brings a saved review up to date without running the engine again, or returns null if it has to be redone.
export function upgrade(r) {
  if (r.v === VERSION) return r;
  if (r.v !== 9 && r.v !== 10) return null;
  return Object.assign(settle(r.v === 9 ? addBook(r) : r), { v: VERSION });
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
// Lichess's published curve from engine score to winning chances.
export const winPct = c => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, c))));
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

export const HOW = { checkmated: "checkmate", resigned: "resignation", timeout: "timeout", abandoned: "abandonment", agreed: "agreement", repetition: "repetition", stalemate: "stalemate", insufficient: "not enough pieces", timevsinsufficient: "timeout with too few pieces", "50move": "the 50-move rule" };

// Cheap facts about a game that need no engine.
export function gameInfo(raw, user) {
  const white = raw.white.username.toLowerCase() === user.toLowerCase();
  const me = white ? raw.white : raw.black, op = white ? raw.black : raw.white;
  const result = me.result === "win" ? "win" : op.result === "win" ? "loss" : "draw";
  let o = (raw.eco || raw.pgn.match(/\[ECOUrl "([^"]+)"/)?.[1] || "").split("/").pop().split(/-?\d+\./)[0].replace(/-/g, " ").trim();
  o = o.match(/^.*?\b(?:Defense|Opening|Game|Gambit|Attack|System)\b/)?.[0] || o || "Unknown opening";
  return { url: raw.url, end: raw.end_time, tc: raw.time_class, color: white ? "w" : "b", opponent: op.username, oppRating: op.rating, rating: me.rating, result, how: HOW[result === "win" ? op.result : me.result] || "", opening: o };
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
  const best = [], gaps = [], only = [];
  const mine = f => f.split(" ")[1] === me ? 1 : -1;
  let done = 0;
  await Promise.all(fens.map(async (fen, i) => {
    let score;
    const g = i === fens.length - 1 ? new Chess(fen) : null;
    if (g?.isCheckmate()) { score = -mine(fen) * 10000; out.evals[i] = "checkmate"; }
    else if (g?.isGameOver()) { score = 0; out.evals[i] = "draw"; }
    else {
      const r = await pool.run(fen, SCAN, 2, prio);
      score = mine(fen) * (r.lines[0] ? cp(r.lines[0]) : 0);
      out.evals[i] = text(score); best[i] = r.best;
      out.lines[i] = r.lines[0]?.pv.slice(0, 8) ?? [];
      only[i] = r.lines.length === 1; gaps[i] = r.lines[1] ? winPct(cp(r.lines[0])) - winPct(cp(r.lines[1])) : null;
    }
    out.win[i] = winPct(score);
    onProgress(++done / fens.length * 0.8, out);
  }));

  const [, base, inc] = (raw.time_control || "").match(/^(\d+)(?:\+(\d+))?$/) || [];
  const suspects = [], drops = [];
  let prev = base ? +base : null;
  moves.forEach((m, i) => {
    const mine_ = m.color === me, sign = mine_ ? 1 : -1;
    drops[i] = best[i] === m.uci ? 0 : Math.max(0, sign * (out.win[i] - out.win[i + 1]));
    const s = { i, mine: mine_, ph: phaseOf(fens[i]), spent: null, clock: m.clock };
    if (mine_) {
      out.myMoves++; out.phases[s.ph] = (out.phases[s.ph] || 0) + 1;
      if (best[i] === m.uci) out.topMoves++;
      if (m.clock !== null && prev !== null) s.spent = Math.max(0, prev - m.clock + +(inc || 0));
      prev = m.clock;
    }
    if (drops[i] >= MISTAKE && !(i === moves.length - 1 && new Chess(m.fen).isGameOver())) suspects.push(s);
  });

  let checked = 0;
  const found = await Promise.all(suspects.map(async s => {
    const fen = fens[s.i], mv = moves[s.i];
    const [top, aft] = await Promise.all([s.mine ? pool.run(fen, DEEP, 4, prio) : pool.run(fen, LIGHT, 1, prio), pool.run(mv.fen, s.mine ? CHECK : LIGHT, 1, prio)]);
    onProgress(0.8 + 0.2 * ++checked / suspects.length, out);
    if (!top.lines.length || !aft.lines.length) return null;
    const b = cp(top.lines[0]), a = -cp(aft.lines[0]), wb = winPct(b), wa = winPct(a);
    // The deeper look replaces the quick one, whether or not it confirms the mistake.
    const same = top.lines[0].pv[0] === mv.uci;
    s.deep = s.mine ? [wb, wa] : [100 - wb, 100 - wa];
    drops[s.i] = same ? 0 : Math.max(0, wb - wa);
    out.lines[s.i] = top.lines[0].pv.slice(0, 8); out.lines[s.i + 1] = aft.lines[0].pv.slice(0, 8);
    if (!s.mine || wb - wa < MISTAKE || same) return null;
    const bestLine = lineOf(fen, top.lines[0].pv, 10), refute = lineOf(fen, [mv.uci, ...aft.lines[0].pv], 11);
    const lost = swing(refute, me, 2), lostLong = swing(refute, me, 6), gain = swing(bestLine, me, 5);
    const mateFor = x => x > 9000, mateAgainst = x => x < -9000;
    const kind = mateFor(b) && !mateFor(a) ? "Missed checkmate"
      : mateAgainst(a) && !mateAgainst(b) ? "Walked into checkmate"
      : lost <= -2 && gain > lost ? "Hung material"
      : gain >= 2 && gain > lostLong ? "Missed winning material"
      : lostLong <= -2 && gain > lostLong ? "Allowed a tactic"
      : Math.min(lost, lostLong) <= -1 && gain > Math.min(lost, lostLong) ? "Lost a pawn" : "Positional slip";
    const m = {
      id: `${info.url}#${s.i}`, url: info.url, ply: s.i, no: +fen.split(" ")[5], fen, color: me, phase: s.ph, kind,
      last: moves[s.i - 1]?.uci ?? null, san: mv.san, uci: mv.uci, best: bestLine[0].uci, bestSan: bestLine[0].san,
      good: top.lines.filter(l => wb - winPct(cp(l)) <= 4 && l.pv[0] !== mv.uci).map(l => l.pv[0]),
      before: Math.round(wb), after: Math.round(wa), drop: wb - wa, evalBefore: text(b), evalAfter: text(a), bestMate: mateFor(b) ? 10000 - b : null,
      lowTime: !!(base && s.clock !== null && s.clock < base * 0.1), rushed: !!(base && s.spent !== null && s.spent < base / 150),
    };
    m.why = explain(m, fen, bestLine, refute, lost, lostLong, gain);
    m.line = bestLine.slice(0, 6).map(({ san, uci, fen }) => ({ san, uci, fen }));
    m.refute = refute.slice(0, 6).map(({ san, uci, fen }) => ({ san, uci, fen }));
    return m;
  }));
  // One set of numbers for everything on screen: the deeper look wins, then drops are read off it.
  for (const s of suspects) if (s.deep) out.win[s.i + 1] = s.deep[1];
  for (const s of suspects) if (s.deep) out.win[s.i] = s.deep[0];
  moves.forEach((m, i) => { drops[i] = out.lines[i]?.[0] === m.uci ? 0 : Math.max(0, (m.color === me ? 1 : -1) * (out.win[i] - out.win[i + 1])); });
  out.mistakes = found.filter(m => m && drops[m.ply] >= MISTAKE)
    .map(m => ({ ...m, before: Math.round(out.win[m.ply]), after: Math.round(out.win[m.ply + 1]), drop: drops[m.ply] }));
  const avg = mineOnly => {
    const a = moves.flatMap((m, i) => (m.color === me) === mineOnly ? [Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drops[i]) - 3.1669))] : []);
    return a.length ? Math.round(a.reduce((x, y) => x + y) / a.length) : null;
  };
  out.accuracy = avg(true); out.oppAccuracy = avg(false);
  const mistakeAt = Object.fromEntries(out.mistakes.map(m => [m.ply, m]));
  moves.forEach((m, i) => {
    const isMine = m.color === me, k = mistakeAt[i], d = drops[i], own = isMine ? out.win[i] : 100 - out.win[i];
    const isBest = d === 0 && out.lines[i]?.[0] === m.uci || m.san.endsWith("#");
    const recapture = m.san.includes("x") && moves[i - 1]?.san.includes("x") && moves[i - 1].uci.slice(2, 4) === m.uci.slice(2, 4);
    let grade = only[i] && !m.san.endsWith("#") ? "forced"
      : isBest ? (gaps[i] >= 12 && !recapture && own > 10 && own < 97 ? "great" : "best")
      : k?.kind.startsWith("Missed") ? "miss"
      : d >= BLUNDER ? "blunder" : d >= MISTAKE ? "mistake" : d >= 5 ? "inaccuracy" : d >= 2 ? "good" : "excellent";
    // Brilliant: a sound piece sacrifice that is the best move or very close, in a game that wasn't already won.
    const after = isMine ? out.win[i + 1] : 100 - out.win[i + 1];
    const sac = ["great", "best", "excellent"].includes(grade) && !recapture && after >= 45 && own < 95 ? sacrifice(fens[i], m.uci, m.fen, m.color) : null;
    if (sac) grade = "brilliant";
    // Tricky: not the top move, but every reply except one lets the position slip, and that reply isn't a plain recapture.
    const answer = out.lines[i + 1]?.[0], obvious = !answer || only[i + 1] || answer.slice(2, 4) === m.uci.slice(2, 4) || freebie(m.fen, answer);
    if (["good", "inaccuracy"].includes(grade) && gaps[i + 1] >= MISTAKE && !obvious && after >= 25 && after <= 90) grade = "tricky";
    out.grades[i] = grade;
    const c = out.counts[isMine ? "me" : "opp"]; c[grade] = (c[grade] || 0) + 1;
    out.notes[i] = describe({ fen: fens[i], san: m.san, uci: m.uci, after: m.fen, mine: isMine, color: m.color, grade, before: out.win[i], now: out.win[i + 1],
      best: lineOf(fens[i], out.lines[i] || [], 8), reply: lineOf(m.fen, out.lines[i + 1] || [], 8), gap: gaps[i], mistake: k || null, sac,
      last: i ? { to: moves[i - 1].uci.slice(2, 4), captured: h[i - 1].captured ?? null } : null });
  });
  settle(addBook(out));
  out.lesson = lessonOf(out);
  onProgress(1, out);
  return out;
}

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
