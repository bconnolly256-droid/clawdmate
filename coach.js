// Looks across all reviewed games for the habits behind the mistakes, and picks one to work on.
// Everything here is read off saved reviews, so it needs no engine and costs next to nothing.
import { load, loose, looseBefore, freebie, VAL, NAME } from "./commentary.js";
import { local } from "./store.js";

// name: what goes wrong. title: the habit to build. ask: the question to ask at the board. how: why it works.
export const HABITS = {
  into: { name: "Moving into danger", title: "Check the square before you land on it", ask: "What can capture my piece there?", how: "Put your finger on the square first. Look along every line and at every knight that reaches it, then let go." },
  threat: { name: "Missing their threat", title: "Find out what their last move did", ask: "What did their last move attack?", how: "Before you think about your own plan, look at the piece they just moved and everything it now hits." },
  guard: { name: "Leaving a piece unguarded", title: "Check what your piece was guarding", ask: "What loses its protection if I move this?", how: "The piece you want to move may already have a job. Find everything it protects or blocks before you move it." },
  check: { name: "Overlooking their checks", title: "Look for their checks", ask: "What checks will they have after my move?", how: "A check forces you to answer, so it's how most surprises start. Go through each one before you commit." },
  reply: { name: "Surprised by their reply", title: "Picture their best reply", ask: "What's the most annoying thing they can do next?", how: "Once you've picked a move, swap sides for a moment and try to punish it." },
  free: { name: "Passing up free pieces", title: "Look for free pieces first", ask: "Can I take anything for free?", how: "Start each turn with a quick look at every capture you have. Check whether anything takes back." },
  shot: { name: "Missing winning tactics", title: "Look at your forcing moves first", ask: "Do I have a check, capture or threat that wins something?", how: "Forcing moves leave them few answers, so they're the easiest to work out. Try them before the quiet moves." },
  mate: { name: "Missing checkmate", title: "Look at every check", ask: "Do any of my checks lead to mate?", how: "When their king is exposed, go through every check, even the ones that look silly." },
  king: { name: "Leaving your king open", title: "Your king comes first", ask: "How could they get at my king?", how: "When their pieces gather near your king, deal with that before you go on with your own plans." },
  opening: { name: "Losing ground early", title: "Get everyone into the game", ask: "Which of my pieces hasn't moved yet, and is my king safe?", how: "In the opening, a new piece out or a castled king usually beats moving the same piece twice.", quiet: true },
  plan: { name: "Drifting in quiet positions", title: "Give your worst piece a job", ask: "Which of my pieces is doing the least?", how: "When there's nothing to win and nothing to save, make your least useful piece better.", quiet: true },
  ending: { name: "Losing ground in endgames", title: "Use your king in the endgame", ask: "Can my king or a passed pawn do more?", how: "With few pieces left, the king is a strong piece and every pawn near the end counts.", quiet: true },
};

/* ---------- which habit is behind a mistake ---------- */
const known = new WeakMap(); // mistake -> {key, piece}
export function habitOf(m) {
  if (!known.has(m)) { let h; try { h = sort(m); } catch { h = { key: "reply", piece: null }; } known.set(m, h); }
  return known.get(m);
}
function sort(m) {
  const at = (fen, sq) => load(fen)?.get(sq)?.type ?? null, to = m.uci.slice(2, 4);
  if (m.kind === "Missed checkmate") return { key: "mate", piece: null };
  if (m.kind === "Walked into checkmate") return { key: "king", piece: null };
  if (m.kind === "Positional slip") {
    // "Use your king" is bad advice while queens can still chase it.
    const queens = /q/i.test(m.fen.split(" ")[0]);
    return { key: m.phase === "Opening" ? "opening" : m.phase === "Endgame" && !queens ? "ending" : "plan", piece: null };
  }
  if (m.kind === "Missed winning material") return { key: freebie(m.fen, m.best) ? "free" : "shot", piece: null };
  const r = m.refute[1]; if (!r) return { key: "reply", piece: null };
  const sq = r.uci.slice(2, 4), lost = at(m.refute[0].fen, sq);
  if (!lost) return { key: r.san.includes("+") ? "check" : "reply", piece: null };
  if (sq === to) return { key: "into", piece: lost };
  // Only your own move came between "safe" and "lost", so it gave up the protection.
  return { key: looseBefore(m.fen, m.color).has(sq) ? "threat" : "guard", piece: lost };
}

/* ---------- the picture across games ---------- */
const usable = r => !r.short && r.accuracy !== null;
let memo = null;
// reviews: newest first. Returns {games, habits: [{key, hits: [{m, r}], games, cost}]}, most costly habit first.
export function study(reviews) {
  const sig = reviews.map(r => r.url).join();
  if (memo?.sig === sig) return memo;
  const games = reviews.filter(usable), by = {};
  for (const r of games) for (const m of r.mistakes) {
    const key = habitOf(m).key, h = by[key] ??= { key, hits: [], urls: new Set(), cost: 0 };
    h.hits.push({ m, r }); h.urls.add(r.url); h.cost += m.drop;
  }
  // Quiet slips are vaguer advice than a lost piece, so they have to cost more to come first.
  const weight = h => h.cost * (HABITS[h.key].quiet ? .5 : 1) * (h.urls.size > 1 ? 1 : .3);
  const habits = Object.values(by).map(h => ({ ...h, games: h.urls.size })).sort((a, b) => weight(b) - weight(a));
  return memo = { sig, games, habits };
}
export const habit = (s, key) => s.habits.find(h => h.key === key) || { key, hits: [], urls: new Set(), games: 0, cost: 0 };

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
  // Call it only with a fair number of games on both sides.
  const verdict = now.n < 8 || was.n < 8 ? "early" : a <= b * .6 ? "better" : a >= b * 1.4 ? "worse" : "same";
  return { now, was, verdict };
}
// Habits that changed between your last 10 games and the ones before.
export function trends(s) {
  if (s.games.length < 20) return [];
  const late = s.games.slice(0, 10), early = s.games.slice(10);
  return s.habits.map(h => { const now = share(late, h), was = share(early, h); return { key: h.key, now, was, change: now.hit / now.n - was.hit / was.n }; })
    .filter(t => t.now.hit + t.was.hit >= 5 && Math.abs(t.change) >= .25 && (t.now.hit / t.now.n <= t.was.hit / t.was.n * .6 || t.now.hit / t.now.n >= t.was.hit / t.was.n * 1.4)).sort((a, b) => a.change - b.change);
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
  const piece = top(x => habitOf(x.m).piece), phase = HABITS[h.key].quiet ? null : top(x => x.m.phase), fast = h.hits.filter(x => x.m.rushed).length, low = h.hits.filter(x => x.m.lowTime).length;
  if (piece && piece[1] >= n / 2) out.push(`It was your ${NAME[piece[0]]} ${piece[1]} of ${n} times.`);
  if (fast >= 3 && fast >= n * .4) out.push(`You moved almost instantly ${fast} of ${n} times, so slowing down may fix a lot of it.`);
  else if (low >= 3 && low >= n * .4) out.push(`You were low on time ${low} of ${n} times.`);
  else if (phase && phase[1] >= n * .6) out.push(`${phase[1]} of ${n} came in the ${phase[0].toLowerCase()}.`);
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
    let prev = null;
    r.moves.forEach((m, i) => {
      if (m.color !== r.color) return;
      const took = prev !== null && m.clock !== null ? prev - m.clock : null; prev = m.clock;
      if (took === null || i < r.bookEnd || r.grades[i] === "forced") return;
      const t = took <= 3 ? quick : took >= 8 ? slow : null;
      if (t) { t.n++; if (dropAt(r, i) >= 10) t.bad++; }
    });
  }
  if (quick.n >= 40 && slow.n >= 40) {
    const q = quick.bad / quick.n, w = slow.bad / slow.n, say = `Moves you made within 3 seconds: ${oneIn(quick.bad, quick.n)} was a mistake. Moves you thought about for 8 seconds or more: ${oneIn(slow.bad, slow.n)}.`;
    if (q >= w * 1.4 && quick.bad >= 5) add(false, q / (w || q / 3), "You rush", say + " Try one slow breath before you let go of a piece.");
    else if (w >= q * 1.4 && slow.bad >= 5) add(true, 1.2, "Your instincts are good", say + " Your first idea is often fine, so spend the time checking it's safe.");
  }

  // Parts of the game
  const NAMES = { Opening: "first ten moves", Middlegame: "middle of the game", Endgame: "endgame" };
  const ph = Object.keys(NAMES).map(p => ({ p, n: games.reduce((t, g) => t + (g.phases[p] || 0), 0), bad: games.reduce((t, g) => t + g.mistakes.filter(m => m.phase === p).length, 0) }))
    .filter(x => x.n >= 50).map(x => ({ ...x, rate: x.bad / x.n })).sort((a, b) => a.rate - b.rate);
  if (ph.length > 1) {
    const a = ph[0], z = ph.at(-1);
    if (z.bad >= 5 && z.rate >= a.rate * 1.5) {
      add(true, 1.3, `You're steadiest in the ${NAMES[a.p]}`, `Only ${oneIn(a.bad, a.n)} of your moves there is a real mistake.`.replace("Only none of your moves there is a real mistake", "Not one real mistake there"));
      add(false, z.rate / (a.rate || z.rate / 3), `The ${NAMES[z.p]} is where games turn on you`, `${oneIn(z.bad, z.n)} of your moves there is a mistake.`);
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
      if (gs.length < 4 || o === "Unknown opening") continue;
      const r = points(gs), [w, l] = ["win", "loss"].map(x => gs.filter(g => g.result === x).length), d = gs.length - w - l, say = `As ${name}: ${w} won, ${l} lost${d ? `, ${d} drawn` : ""}.`;
      if (r >= .7) add(true, 1 + r, `The ${o} suits you`, say); else if (r <= .3) add(false, 1.9 - r, `The ${o} isn't working yet`, say);
    }
  }

  // Playing again right after a loss
  const again = [], rest = [];
  games.forEach((g, i) => { const b = games[i + 1]; if (b) (b.result === "loss" && g.end - b.end < 2700 ? again : rest).push(g); });
  if (again.length >= 6 && rest.length >= 6 && points(rest) - points(again) >= .2)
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
  const l = r.lesson, f = focus && HABITS[focus.key], low = x => x[0].toLowerCase() + x.slice(1);
  if (!usable(r) || !r.mistakes.length && !f || !l.kind && r.mistakes.length) return l;
  if (f) {
    const hits = r.mistakes.filter(m => habitOf(m).key === focus.key);
    if (hits.length) return { title: f.title, body: `Your usual slip showed up on ${moves(hits)}: ${low(f.name)}. Next time, stop and ask: “${f.ask}”` };
    const run = streak(s, r, focus.key), good = run > 1 ? `That's ${run} games in a row without your usual slip (${low(f.name)}).` : `No sign of your usual slip here (${low(f.name)}).`;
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
  if (focus.key === "free") return !back && freebie(fen, mv.uci) ? "You saw you could win a piece, and you took it. That's exactly what you're working on." : "";
  if (focus.key === "mate") return mv.san.endsWith("#") ? "You found the checkmate. That's exactly what you're working on." : "";
  return "";
}

// A question for Claude about you, not about one position.
export function askClaude(s, focus) {
  const list = s.habits.slice(0, 5).map(h => `${HABITS[h.key].name}: ${h.hits.length} times in ${h.games} of ${s.games.length} games`).join("; ");
  const me = portrait(s).map(x => `${x.title}: ${x.text}`).join(" "), h = habit(s, focus?.key ?? s.habits[0]?.key), eg = h.hits.slice(0, 4).map(({ m }) => `FEN ${m.fen}: I played ${m.san}, better was ${m.bestSan}${m.rushed ? " (I moved almost instantly)" : ""}`).join("\n");
  return `Please act as my chess coach. I'm a casual player rated about ${s.games[0]?.rating ?? "unknown"}. These are the mistakes that keep coming back in my games: ${list}.${me ? `\n\nMore about how I play: ${me}` : ""}\n\nI want to work on "${HABITS[h.key]?.name}" first. Recent examples:\n${eg}\n\nWhat do these have in common, what am I probably not seeing, and what short routine should I follow before each move? Use plain words, not chess jargon, and please don't just list engine moves.`;
}
