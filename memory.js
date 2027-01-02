// What Clawdmate remembers about you: one small entry per reviewed game, kept after the review itself is gone, with its costliest mistakes at the core.
// Everything he says here is counted from those entries. When there are too few, he says nothing.
// Opponents' names come from chess.com and end up in some of these texts: show them with textContent.
import { HABITS, habitOf, punished } from "./coach.js";
import { NAME } from "./commentary.js";

const V = 1, CAP = 1000, KEYS = Object.keys(HABITS), PHASES = ["Opening", "Middlegame", "Endgame"], PLACE = ["first ten moves", "middle of the game", "endgame"], COLOR = { w: "White", b: "Black" };
// Bump when habitOf() in coach.js sorts mistakes differently: remembered games that still have a review are then read again.
const READ = 1;
const sum = a => a.reduce((x, y) => x + y, 0), low = s => s[0].toLowerCase() + s.slice(1), many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`, of = x => `${x[0]} of ${x[1]}`;
const times = n => n === 0 ? "never" : n === 1 ? "once" : n === 2 ? "twice" : n + " times", oneIn = (a, n) => a ? `1 in ${Math.max(1, Math.round(n / a))}` : "none";
const named = k => k === "reply" ? "surprise replies" : low(HABITS[k].name), Named = k => named(k)[0].toUpperCase() + named(k).slice(1), none = n => n ? times(n) : "none";

/* ---------- one entry per game ---------- */
// v: version of the review, t: end time, h: your local hour, a: accuracy, n: mistakes, mv: your moves, ph: moves and mistakes per phase,
// bad: up to 8 costliest mistakes as [habit, move number, ply, move, better move, piece lost, cost, phase, 1 = rushed + 2 = low on time],
// pace: quick moves, mistakes in them, considered moves, mistakes in them, left: % of the clock unused (-1 = unknown),
// top/low/last: best, worst and final winning chances, pun: their big mistakes, and how many you used.
const SHAPE = { url: "", v: 0, read: 0, t: 0, h: 0, tc: "", c: "", r: "", how: "", vs: "", me: 0, op: 0, o: "", a: 0, n: 0, mv: 0, ph: Array(6).fill(0), pace: Array(4).fill(0), left: 0, top: 0, low: 0, last: 0, pun: [0, 0] };
const nums = (x, n) => Array.isArray(x) && x.length === n && x.every(Number.isFinite), texts = x => x.every(s => typeof s === "string");
const sound = g => !!g && Object.entries(SHAPE).every(([f, s]) => Array.isArray(s) ? nums(g[f], s.length) : typeof s === "number" ? Number.isFinite(g[f]) : typeof g[f] === "string") && g.url !== ""
  && ["win", "loss", "draw"].includes(g.r) && Array.isArray(g.bad) && g.bad.every(b => Array.isArray(b) && texts([b[0], b[3], b[4], b[5]]) && nums([b[1], b[2], b[6], b[7], b[8]], 5));
// A review that is due to be redone counts as a little older, so its replacement is read again.
const age = r => (r?.v || 0) - (r?.stale ? .5 : 0);
function entry(r) {
  const win = r.win.map(Math.round), mine = r.moves.filter(m => m.color === r.color), p = punished([r]), pace = [0, 0, 0, 0];
  const bad = [...r.mistakes].sort((a, b) => b.drop - a.drop).slice(0, 8).map(m => { const h = habitOf(m); return [h.key, m.no, m.ply, m.san, m.bestSan, h.piece || "", Math.round(m.drop), PHASES.indexOf(m.phase), !!m.rushed + 2 * !!m.lowTime]; });
  const clocks = mine.map(m => m.clock), timed = r.tc !== "daily" && clocks.length > 0 && clocks.every(Number.isFinite);
  // A clock that goes up has an increment we don't know, so the time spent per move can't be read off it.
  if (timed && clocks.every((c, j) => !j || c <= clocks[j - 1])) {
    let prev = null;
    r.moves.forEach((m, i) => {
      if (m.color !== r.color) return;
      const took = prev === null ? null : prev - m.clock; prev = m.clock;
      const q = took === null || i < r.bookEnd || r.grades[i] === "forced" ? -1 : took <= 3 ? 0 : took >= 8 ? 2 : -1;
      if (q >= 0) { pace[q]++; if (r.lines[i]?.[0] !== m.uci && r.win[i] - r.win[i + 1] >= 10) pace[q + 1]++; }
    });
  }
  return { url: r.url, v: age(r), read: READ, t: r.end, h: new Date(r.end * 1000).getHours(), tc: r.tc || "other", c: r.color, r: r.result, how: r.how || "", vs: r.opponent || "", me: r.rating || 0, op: r.oppRating || 0, o: r.opening || "Unknown opening",
    a: r.accuracy, n: r.mistakes.length, mv: mine.length, bad, ph: PHASES.flatMap(p => [r.phases?.[p] || 0, r.mistakes.filter(m => m.phase === p).length]), pace,
    left: timed ? Math.round(100 * clocks.at(-1) / Math.max(...clocks)) : -1, top: Math.max(...win), low: Math.min(...win), last: win.at(-1), pun: [p.n, p.took] };
}
const gamesOf = m => m?.v === V && Array.isArray(m.games) ? m.games : [];
export function remember(saved, reviews) {
  const have = gamesOf(saved), by = new Map(), dropped = have.length && saved.dropped > 0 ? saved.dropped : 0; let changed = saved?.v !== V || !Array.isArray(saved.games);
  for (const g of have) if (sound(g) && !by.has(g.url)) by.set(g.url, g); else changed = true;
  const first = have[0]?.t;
  for (const r of Array.isArray(reviews) ? reviews : []) {
    const old = by.get(r?.url), v = age(r);
    // Games older than a full memory were let go on purpose.
    if (!r?.url || r.short || r.accuracy == null || (old ? v < old.v || v === old.v && old.read >= READ : dropped && r.end <= first)) continue;
    try { const e = entry(r); if (sound(e)) { by.set(e.url, e); changed = true; } } catch { /* one damaged review is no reason to lose the rest */ }
  }
  if (!changed) return saved;
  const all = [...by.values()].sort((a, b) => a.t - b.t), over = Math.max(0, all.length - CAP);
  return { v: V, dropped: dropped + over, games: all.slice(over) };
}
// The entries, oldest first, with what's easier to work out than to store. k: habit -> [times, cost].
const view = m => gamesOf(m).filter(sound).map((g, i, all) => {
  const k = {}; for (const b of g.bad) if (HABITS[b[0]]) { const x = k[b[0]] ??= [0, 0]; x[0]++; x[1] += b[6]; }
  return { ...g, k, again: i > 0 && all[i - 1].r === "loss" && g.t - all[i - 1].t < 2700 };
});

/* ---------- now against before ---------- */
const tally = (G, f) => G.reduce((t, g) => { const x = f(g); return x ? [t[0] + x[0], t[1] + x[1]] : t; }, [0, 0]);
// 1 = clearly more often in the games of A than of B, -1 = clearly less, 0 = could be chance. f(game) -> [hits, tries].
// Mistakes come in clusters, so this measures how much whole games differ, not single moves.
function shift(A, B, f, f2 = f) {
  const [a, n] = tally(A, f), [b, m] = tally(B, f2), p = (a + b) / (n + m); if (n < 6 || m < 6 || a + b < 5) return 0;
  const spread = (G, h, t) => sum(G.map(g => { const x = h(g); return x ? (x[0] - p * x[1]) ** 2 : 0; })) / t ** 2, z = (a / n - b / m) / Math.sqrt(spread(A, f, n) + spread(B, f2, m) || Infinity);
  return z >= SURE ? 1 : z <= -SURE ? -1 : 0;
}
const mainTc = G => { const c = {}; for (const g of G) c[g.tc] = (c[g.tc] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
// Your last games and as many before them, or null when there are too few, or when a switch from say rapid to bullet would explain any change.
function halves(G, span) {
  const n = Math.min(span, G.length >> 1); if (n < 8) return null;
  const now = G.slice(-n), was = G.slice(-2 * n, -n), tc = mainTc(now), part = x => x.filter(g => g.tc === tc).length / n;
  return Math.abs(part(now) - part(was)) > .25 ? null : { n, now, was };
}
const SPAN = 20, SURE = 2.5;
const habitIn = k => g => [g.k[k]?.[0] || 0, g.mv];
function habitTurn(G, k) {
  const h = halves(G, SPAN); if (!h) return null;
  return { n: h.n, now: tally(h.now, habitIn(k))[0], was: tally(h.was, habitIn(k))[0], d: shift(h.now, h.was, habitIn(k)) };
}

/* ---------- your main mistakes ---------- */
const fact = (g, b) => ({ url: g.url, end: g.t, ply: b[2], no: b[1], san: b[3], opponent: g.vs, best: b[4], piece: b[5] || null, cost: b[6] });
const against = g => g.opponent ? ` against ${g.opponent}` : " in an earlier game";
// What the repeats have in common, when it's most of them and more than your games in general would explain.
function patternOf(k, hits, S) {
  const n = hits.length; if (n < 5) return "";
  const top = f => { const c = {}; for (const x of hits) { const v = f(x); if (v) c[v] = (c[v] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0] || ["", 0]; };
  const fast = hits.filter(x => x.b[8] & 1).length, late = hits.filter(x => x.b[8] & 2).length, [pc, np] = top(x => x.b[5]), [o, no] = top(x => x.g.o), [ph, nph] = top(x => String(x.b[7]));
  if (fast >= 5 && fast >= n * .5) return `You moved almost instantly ${fast} of ${n} times.`;
  if (late >= 5 && late >= n * .5) return `You were low on time ${late} of ${n} times.`;
  if (np >= 5 && np >= n * .6) return `It was your ${NAME[pc]} ${np} of ${n} times.`;
  const inIt = S.filter(g => g.o === o).length / S.length, all = sum(S.map(g => g.bad.length)), here = sum(S.map(g => g.bad.filter(b => b[7] === +ph).length)) / all;
  if (no >= 5 && no >= n * .6 && no / n >= inIt * 1.5 && o !== "Unknown opening") return `${no} of ${n} came in the ${o}.`;
  return !HABITS[k].quiet && PLACE[ph] && nph >= 5 && nph >= n * .65 && nph / n >= here * 1.25 ? `${nph} of ${n} came in the ${PLACE[ph]}.` : "";
}
// A mistake counts as one of your main ones once it has shown up in 3 different games. A single game can only add so much, and every 8 games its weight halves.
function mains(G) {
  const S = G.slice(-SPAN), N = S.length, out = [];
  for (const key of KEYS) {
    const on = S.filter(g => g.k[key]); if (on.length < 3) continue;
    const score = sum(S.map((g, i) => g.k[key] ? Math.min(40, g.k[key][1]) * .5 ** ((N - 1 - i) / 8) : 0)) * Math.sqrt(on.length / N) * (HABITS[key].quiet ? .5 : 1);
    const hits = on.flatMap(g => g.bad.filter(b => b[0] === key).map(b => ({ g, b }))), worst = on.map(g => fact(g, g.bad.find(b => b[0] === key))).reverse(), turn = habitTurn(G, key), count = hits.length;
    out.push({ score, key, games: on.length, of: N, count, perGame: Math.round(10 * count / N) / 10, trend: turn && (turn.d > 0 ? "worse" : turn.d < 0 ? "better" : "steady"), pattern: patternOf(key, hits, S), last: worst[0], examples: worst.slice(1).sort((a, b) => b.cost - a.cost).slice(0, 3) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5).map(({ score, key, ...x }, i) => ({ key, rank: i + 1, ...x }));
}
export const mistakes = memory => mains(view(memory));

/* ---------- how you play ---------- */
const won = g => [+(g.r === "win"), 1];
const PARTS = { morning: ["Mornings", "in the morning", h => h >= 5 && h < 12], afternoon: ["Afternoons", "in the afternoon", h => h >= 12 && h < 17], evening: ["Evenings", "in the evening", h => h >= 17 && h < 22], night: ["Late nights", "late at night", h => h >= 22 || h < 5] };
// Each trait: of(game) -> [hits, tries], judge([hits, tries], games) -> [good, size, title, text] or null, up: more is better.
function kinds(G) {
  const out = [], add = (id, span, up, f, judge, as = of) => out.push({ id, span, up, of: f, judge, as });
  PHASES.forEach((p, i) => add("phase-" + p.toLowerCase(), SPAN, false, g => [g.ph[2 * i + 1], g.ph[2 * i]], (x, S) => {
    const r = [0, 1, 2].map(j => tally(S, g => [g.ph[2 * j + 1], g.ph[2 * j]])).filter(y => y[1] >= 50).map(y => y[0] / y[1]), me = x[0] / x[1], lo = Math.min(...r), hi = Math.max(...r);
    if (S.length < 8 || x[1] < 50 || r.length < 2 || hi < lo * 1.5 || sum(S.map(g => g.n)) < 8) return null;
    return me === hi ? [false, Math.min(1.6, 1 + me * 4), `The ${PLACE[i]} is where games turn on you`, `${oneIn(...x)} of your moves there is a mistake.`]
      : me === lo ? [true, 1.2, `You're steadiest in the ${PLACE[i]}`, x[0] ? `Only ${oneIn(...x)} of your moves there is a mistake.` : "Not one real mistake there lately."] : null;
  }, x => oneIn(...x)));
  add("ahead", SPAN, true, g => g.top >= 85 ? won(g) : null, x => {
    const r = x[0] / x[1], say = `You were clearly winning in ${x[1]} of your recent games and won ${x[0]} of them.`;
    return x[1] < 6 ? null : r >= .85 ? [true, 1.5, "You finish the job", say] : r < .65 ? [false, 2.2 - r, "Winning games slip away", say + " When you're ahead, trade pieces and keep your king safe."] : null;
  });
  add("behind", SPAN, true, g => g.low <= 15 ? [+(g.r !== "loss"), 1] : null, x => x[1] >= 6 && x[0] >= x[1] * .3 ? [true, 1 + x[0] / x[1], "You don't give up", `You were losing badly in ${x[1]} of your recent games and still saved ${x[0]} of them.`] : null);
  add("punish", SPAN, true, g => [g.pun[1], g.pun[0]], x => {
    const r = x[0] / x[1], say = `Lately your opponents made ${x[1]} big mistakes, and you made the most of ${x[0]}.`;
    return x[1] < 10 ? null : r >= .7 ? [true, 1 + r, "You pounce on mistakes", say] : r < .5 ? [false, 2 - r, "You let them off the hook", say + " When they make a strange move, ask what it gives you."] : null;
  });
  // Three seconds is quick in rapid and slow in bullet, so pace is only ever read from one kind of game.
  const tc = mainTc(G.slice(-SPAN).filter(g => g.tc === "rapid" || g.tc === "blitz")), at = j => g => g.tc === tc ? [g.pace[j + 1], g.pace[j]] : null;
  add("pace", SPAN, false, at(0), (x, S) => {
    const y = tally(S, at(2)), d = x[1] >= 40 && y[1] >= 40 ? shift(S, S, at(0), at(2)) : 0, say = `In ${tc} games, ${of(x)} moves you made within 3 seconds were mistakes. When you took 8 seconds or more, it was ${of(y)}.`;
    return d > 0 ? [false, 1.8, "You rush", say + " Take one slow breath before you let go of a piece."] : d < 0 ? [true, 1.3, "Your first idea is often good", say] : null;
  });
  add("clock", 30, false, g => g.r === "loss" && g.tc !== "daily" ? [+(g.how === "timeout"), 1] : null, (x, S) => {
    const fine = S.filter(g => g.r === "loss" && g.tc !== "daily" && g.how === "timeout" && g.last >= 45).length;
    return x[0] >= 3 && x[0] >= x[1] * .25 ? [false, 1.2 + x[0] / x[1], "The clock beats you", `${x[0]} of your last ${x[1]} losses came on time${fine ? `, ${fine === x[0] ? "all" : fine} of them in a position that was still fine` : ""}. Play the easy moves faster.`] : null;
  });
  add("spare", 30, false, g => g.r === "loss" && g.left >= 0 && (g.tc === "rapid" || g.tc === "blitz") ? [+(g.left >= 50), 1] : null, x => x[1] >= 6 && x[0] >= x[1] * .6 ? [false, .9 + x[0] / x[1], "You have more time than you use", `In ${x[0]} of your last ${x[1]} losses you still had half your clock or more. Spend it on the moves that feel tricky.`] : null);
  const versus = (id, size, f, titles, say) => add(id, 60, true, g => f(g) ? won(g) : null, (x, S) => {
    const rest = g => f(g) ? null : won(g), y = tally(S, rest), d = x[1] >= 8 && y[1] >= 8 ? shift(S, S, g => f(g) ? won(g) : null, rest) : 0, t = titles[d > 0 ? 0 : 1];
    return d && t ? [d > 0, size, t, say(x, y)] : null;
  });
  versus("color", 1.3, g => g.c === "w", ["You do better with White", "You do better with Black"], (x, y) => `You won ${of(x)} games with White and ${of(y)} with Black.`);
  for (const [id, [name, when, f]] of Object.entries(PARTS)) versus(id, 1.4, g => g.tc !== "daily" && f(g.h), [`${name} suit you`, `${name} are harder for you`], (x, y) => `You won ${of(x)} games ${when}, and ${of(y)} the rest of the time.`);
  versus("again", 1.6, g => g.again, [null, "Losses come in streaks"], (x, y) => `Right after a loss you won ${of(x)} games. The rest of the time it's ${of(y)}. Take a short break after a loss.`);
  for (const id of new Set(G.slice(-60).map(g => g.c + "|" + g.o))) {
    const [c, o] = id.split("|"), f = g => g.c === c && g.o === o; if (o === "Unknown opening") continue;
    add(id, 60, true, g => f(g) ? won(g) : null, (x, S) => {
      const lost = S.filter(g => f(g) && g.r === "loss").length, say = `You won ${x[0]} and lost ${lost} of your last ${x[1]} games in it.`;
      return x[1] < 6 ? null : x[0] >= x[1] * .7 ? [true, 1 + x[0] / x[1], `The ${o} suits you as ${COLOR[c]}`, say] : lost >= x[1] * .7 ? [false, 1 + lost / x[1], `The ${o} isn't working yet as ${COLOR[c]}`, say] : null;
    });
  }
  return out;
}
function traitsOf(G) {
  const out = [], found = (k, S) => S.length >= 5 ? k.judge(tally(S, k.of), S) : null, main = mains(G).slice(0, 2);
  for (const k of kinds(G)) {
    const h = halves(G, k.span), was = h && tally(h.was, k.of), d = h ? shift(h.now, h.was, k.of) * (k.up ? 1 : -1) : 0, j = found(k, d ? h.now : G.slice(-k.span));
    // The color trait counts White's wins, so for a player who does better with Black a rise isn't an improvement.
    if (j) out.push({ id: k.id, good: j[0], size: j[1], title: j[2], text: j[3] + (d && k.id !== "color" ? ` In the ${h.n} games before that it was ${k.as(was)}.` : ""), change: !d || k.id === "color" ? null : j[0] === d > 0 && found(k, h.was)?.[0] !== j[0] ? "new" : d > 0 ? "better" : "worse" });
  }
  for (const k of KEYS) {
    const m = main.find(x => x.key === k), t = habitTurn(G, k), before = t?.d ? ` In the ${t.n} games before that it was ${none(t.was)}.` : "", say = t?.d ? `It happened ${times(t.now)} in your last ${t.n} games.${before}` : "";
    if (m) out.push({ id: k, good: false, size: 2.6 - .6 * m.rank, title: HABITS[k].name, text: `${say || `It happened in ${m.games} of your last ${m.of} games.`} Ask yourself: “${HABITS[k].ask}”`, change: !t?.d ? null : t.d < 0 ? "better" : t.was < 3 ? "new" : "worse" });
    else if (t?.d < 0) out.push({ id: k, good: true, size: 1.9, title: `${t.now ? "Fading" : "Gone for now"}: ${named(k)}`, text: t.now ? say : `Not once in your last ${t.n} games.${before}`, change: "better" });
  }
  let openings = 0;
  return out.sort((a, b) => b.size - a.size).filter(t => !t.id.includes("|") || ++openings <= 2).slice(0, 8);
}
export function style(memory) {
  const G = view(memory), N = G.length, S = G.slice(-SPAN), n = S.length;
  if (!N) return { line: "I haven't seen any of your games yet. Play one and I'll start getting to know you.", traits: [] };
  if (N < 5) return { line: `I've seen ${many(N, "game")} of yours so far, so I'm still getting to know you.`, traits: [] };
  const per = x => Math.round(2 * sum(x.map(g => g.n)) / x.length) / 2, both = S.filter(g => g.top >= 85 && g.low <= 15).length, h = halves(G, SPAN), d = h ? shift(h.now, h.was, g => [g.n, g.mv]) : 0;
  const nature = both >= n / 2 ? `Your games swing a lot: in ${both} of your last ${n} you were clearly winning at one point and clearly losing at another.`
    : per(S) <= 1.5 ? `You play steady games: ${sum(S.map(g => g.n)) ? many(sum(S.map(g => g.n)), "real mistake") : "no real mistakes"} in your last ${n}.` : `You won ${S.filter(g => g.r === "win").length} of your last ${n} games, with about ${Math.round(per(S))} real mistakes in each.`;
  const now = d && per(h.now), was = d && per(h.was);
  return { line: nature + (d && (now - was) * d > 0 ? ` You make ${d < 0 ? "fewer" : "more"} mistakes than you used to: about ${now} a game lately, ${was} before.` : ""), traits: traitsOf(G).map(({ size, ...t }) => t) };
}

/* ---------- what one game changed ---------- */
// Games in a row, going back from game i, for which f holds.
const run = (G, i, f) => { let n = 0; while (i - n >= 0 && f(G[i - n])) n++; return n; };
const turned = (G, i, k) => { const at = j => habitTurn(G.slice(Math.max(0, j - 2 * SPAN + 1), j + 1), k), t = at(i); return t?.d && ![1, 2, 3, 4, 5].some(b => at(i - b)?.d === t.d) ? t : null; }; // only the game where it first shows
// Everything about game i worth saying. group: only one of each is said at a time. log: how the journal puts it, or nothing when it isn't a milestone. whole: no games were dropped, so "first" can be said.
function events(G, i, whole) {
  const g = G[i], P = G.slice(0, i), same = P.filter(x => x.tc === g.tc), out = [], tc = g.tc === "other" ? "" : g.tc + " ";
  const add = (id, group, w, tone, title, text, log) => out.push({ id, group, w, tone, title, text, log });
  if (!g.n && i >= 4) {
    const since = run(G, i - 1, x => x.n > 0);
    if (since === i && whole) add("clean", "quality", 9, "good", "Your first clean game", `Not one real mistake. That's a first in the ${i + 1} games I've seen.`, "Your first game without a real mistake.");
    else if (since >= 5) add("clean", "quality", 6, "good", "A clean game", `Not one real mistake, for the first time in ${since + 1} games.`);
  }
  const less = run(same, same.length - 1, x => x.a < g.a), all = less === same.length;
  if (less >= 10) add("accurate", "quality", all ? 7 : 5, "good", `Your most accurate ${tc}game in a while`, `At ${g.a}%, it's your most accurate ${tc}game ${all ? `of the ${same.length + 1} I've seen` : `in your last ${less + 1}`}.`, all ? `Your most accurate ${tc}game up to then: ${g.a}%.` : "");
  const gap = g.op - g.me, upset = x => x.r === "win" && x.me && x.op - x.me >= 100;
  if (upset(g) && i >= 4) { const since = run(G, i - 1, x => !upset(x)); if (since === i && whole || since >= 10) add("upset", "upset", 8, "good", "You beat a much stronger player", `Your opponent was rated ${gap} points above you. ${since === i ? `It's your first win like that in the ${i + 1} games I've seen.` : `Your last win like that was ${since + 1} games ago.`}`, `You beat ${g.vs || "a player"}, rated ${gap} points above you.`); }
  const ahead = P.filter(x => x.top >= 85), lost = P.filter(x => x.low <= 10);
  if (g.top >= 85) {
    const f = x => x.r === "win", n = run(ahead, ahead.length - 1, x => f(x) !== f(g));
    if (f(g) && n >= 3) add("held", "result", 5, "good", "You held on to the win", `The last ${n} times you were clearly winning, the win got away. This time it didn't.`);
    else if (!f(g) && n >= 5) add("slipped", "result", 5, "bad", "This one got away", `You were clearly winning. You had won the last ${n} games where that happened.`);
  }
  if (g.r === "win" && g.low <= 10) { const n = run(lost, lost.length - 1, x => x.r !== "win"); if (n >= 5) add("comeback", "result", 6, "good", "You turned it around", `You were almost lost and still won. The last ${n} times you were that far behind, you didn't win.`, n >= 8 ? `You won a game you had almost lost, after ${n} that you couldn't turn around.` : ""); }
  const wins = run(G, i, x => x.r === "win"), losses = run(G, i, x => x.r === "loss"), slump = run(G, i - 1, x => x.r === "loss");
  if (wins === 3 || wins > 0 && wins % 5 === 0) add("streak", "result", 5, "good", `${wins} wins in a row`, `That's ${wins} wins in a row.`);
  if (g.r === "win" && slump >= 3) add("slump", "result", 5.5, "good", "Back to winning", `This win ends a run of ${slump} losses.`, slump >= 5 ? `You ended a run of ${slump} losses with a win.` : "");
  if (losses === 3 || losses > 0 && losses % 5 === 0) add("losses", "result", 4, "note", `${losses} losses in a row`, `That's ${losses} losses in a row. A short break is a good idea.`);
  const peak = Math.max(0, ...same.map(x => x.me)), lately = same.slice(-5).some(x => x.me === peak);
  if (g.me > peak && same.length >= 10 && !lately) add("rating", "rating", 4.5, "good", "A new high", `${g.me} is the highest ${tc}rating I've seen you reach.`);
  const hundred = Math.floor(g.me / 100) * 100;
  if (same.length >= 10 && peak < hundred) out.push({ id: "hundred", tone: "good", w: 0, log: `You passed ${hundred} in ${g.tc} for the first time in the games I've seen.` });
  for (const k of KEYS) {
    const t = turned(G, i, k); if (!t) continue;
    if (t.d < 0) add("turn-" + k, "turn", 5, "good", "A weak spot is fading", `Clearly rarer now: ${named(k)}.`, `${Named(k)} got rarer: ${none(t.now)} in ${t.n} games, after ${none(t.was)} in the ${t.n} before.`);
    else add("turn-" + k, "turn", 5, "bad", "A weak spot is growing", `Clearly more common now: ${named(k)}.`, `${Named(k)} got more common: ${none(t.now)} in ${t.n} games, after ${none(t.was)} in the ${t.n} before.`);
  }
  return out;
}
// Did a main mistake, as known before this game, come back or stay away?
function returned(G, key, label) {
  const g = G.at(-1), i = G.length - 1, hits = g.bad.filter(b => b[0] === key), away = run(G, i - 1, x => !x.k[key]), prev = G[i - 1 - away], own = label === "focus"; if (!prev) return null;
  const out = (n, tone, title, text) => ({ id: key, group: key, n, tone, w: 6, title, text });
  if (!hits.length) {
    const n = away + 1, b = prev.bad.find(b => b[0] === key);
    return out(n, "good", own ? n > 2 ? `Your focus has held for ${n} games` : "You kept your focus" : n > 2 ? `${n} games without ${named(key)}` : `${label} stayed away`,
      `${n > 1 ? `That's ${n} games in a row without ${named(key)}` : `No ${named(key)} this time`}. The last time was move ${b[1]}${against(fact(prev, b))}.`);
  }
  // The earlier time most like this one: the same piece if there is one, and recent.
  const b = hits[0], past = G.slice(Math.max(0, i - SPAN), i).reverse().flatMap(x => x.bad.filter(y => y[0] === key).map(y => ({ x, y }))), twin = b[5] && past.find(p => p.y[5] === b[5]), p = twin || past[0] || { x: prev, y: prev.bad.find(y => y[0] === key) };
  const when = away > 1 ? ` came back after a ${away}-game break` : " showed up again", then = `move ${p.y[1]}${against(fact(p.x, p.y))}`, row = run(G, i, x => x.k[key]);
  return out(-away, "bad", own ? "Your focus slipped" : `${label} ${away ? "came back" : "showed up again"}`, `${Named(key)}${when}${hits.length > 1 ? `, ${times(hits.length)} this game. The worst was ${b[3]} on move ${b[1]}` : `: ${b[3]} on move ${b[1]}`}${b[5] ? `${hits.length > 1 ? ", which" : ""} left your ${NAME[b[5]]} at risk` : ""}, ${twin ? "the same as" : "like"} ${then}.${row >= 3 ? ` That's ${row} games in a row.` : ""}`);
}
export function latest(memory, focus) {
  const G = view(memory), i = G.length - 1, g = G[i]; if (!g) return null;
  const main = mains(G.slice(0, -1)).slice(0, 3).map(m => m.key), fk = HABITS[focus?.key] && G.slice(0, -1).some(x => x.k[focus.key]) ? focus.key : null;
  const said = [...new Set([fk, ...main].filter(Boolean))].map(k => returned(G, k, k === fk ? "focus" : k === main[0] ? "Your main mistake" : "A usual mistake")).filter(Boolean), first = said.shift();
  // The other main mistakes only get a word when one returns after a while or a streak reaches 5, 10, 15 games. Otherwise he'd say the same thing every game.
  const rest = [...said.filter(x => x.n <= -3 || x.n > 0 && x.n % 5 === 0), ...events(G, i, !memory.dropped).filter(e => e.text)].sort((a, b) => b.w - a.w);
  const picks = first ? [first] : [];
  for (const e of rest) if (picks.length < 3 && !picks.some(p => p.group === e.group || e.id === "turn-" + p.group)) picks.push(e);
  const usual = G.slice(0, -1).filter(x => x.tc === g.tc).slice(-SPAN), avg = sum(usual.map(x => x.n)) / usual.length, u = Math.round(avg);
  const count = g.n ? many(g.n, "real mistake") : "no real mistakes", norm = usual.length < 5 ? "" : g.n <= avg * .6 && avg - g.n >= 1 ? ` That's fewer than usual: you make about ${u} in most ${g.tc} games.` : g.n >= avg * 1.5 && g.n - avg >= 2 ? ` That's more than usual: you make about ${u} in most ${g.tc} games.` : picks.length ? "" : " That's about normal for you.";
  const top = picks.find(p => p.w >= 7) ?? picks[0];
  return { url: g.url, title: top?.title ?? (i < 4 ? "Getting to know you" : "Much like your other games"), text: `A ${g.r} with ${COLOR[g.c]}, with ${count}.${norm}`, changes: picks.map(({ tone, text }) => ({ tone, text })) };
}

/* ---------- what a coach would remember ---------- */
export function journal(memory, focus) {
  const G = view(memory), N = G.length, whole = !memory?.dropped, out = [], add = (g, id, tone, text) => out.push({ id, end: g.t, url: g.url, tone, text });
  G.forEach((g, i) => { for (const e of events(G, i, whole)) if (e.log) add(g, e.id, e.tone, e.log); if ([50, 100, 250, 500, 1000].includes(i + 1) && whole) add(g, "count", "note", `I've now seen ${i + 1} of your games.`); });
  let best = 3;
  G.forEach((g, i) => { const n = run(G, i, x => x.r === "win"); if (n > best && G[i + 1]?.r !== "win") { best = n; add(g, "streak", "good", `You won ${n} games in a row.`); } });
  for (const k of KEYS) {
    let top = 7, pick = null;
    G.forEach((g, i) => {
      if (g.k[k] || i < N - 1 && !G[i + 1].k[k]) return;
      const n = run(G, i, x => !x.k[k]), B = G.slice(Math.max(0, i - n - SPAN + 1), i - n + 1), on = B.filter(x => x.k[k]).length;
      // Only worth remembering when it was common enough that staying away this long isn't luck.
      if (n > top && B.length >= 5 && on >= 3 && on >= B.length * .35 && (1 - Math.min(.95, on / B.length)) ** n < .02) { top = n; pick = [g, n, on, B.length]; }
    });
    if (pick) add(pick[0], "away-" + k, "good", `${pick[1]} games in a row without ${named(k)}. Before that it was in ${pick[2]} of ${pick[3]}.`);
  }
  const f = HABITS[focus?.key] && focus, before = f ? G.filter(g => g.t <= f.since) : [], after = f ? G.filter(g => g.t > f.since) : [];
  if (before.length) add(before.at(-1), "focus", "note", `After this game we started working on ${named(f.key)}.`);
  if (before.length >= 10 && after.length >= 10) {
    const A = after.slice(0, 10), B = before.slice(-10), h = habitIn(f.key), a = tally(A, h)[0], b = tally(B, h)[0], d = shift(A, B, h);
    if (a + b) add(after[9], "focus", d < 0 ? "good" : d > 0 ? "bad" : "note", `10 games of working on ${named(f.key)}: it ${a ? `happened ${times(a)}` : "never happened"}, against ${none(b)} in the 10 games before.`);
  }
  const gone = new Set(out.filter(e => e.id.startsWith("away-")).map(e => e.id.slice(5))), seen = {}; // the newest two of each kind, so no one kind crowds out the rest
  return out.sort((a, b) => b.end - a.end).filter(e => !(e.tone === "good" && e.id.startsWith("turn-") && gone.has(e.id.slice(5))) && (seen[e.id] = (seen[e.id] || 0) + 1) <= 2).slice(0, 12).map(({ id, ...e }) => e);
}
export function profile(memory) {
  const G = view(memory), S = G.slice(-SPAN), n = S.length; if (!n) return "No reviewed games yet.";
  const ratings = [...new Set(S.map(g => g.tc))].map(tc => S.findLast(g => g.tc === tc)).filter(g => g.me).map(g => `${g.me} in ${g.tc}`).join(", "), r = x => S.filter(g => g.r === x).length;
  const bits = [`Casual player${ratings ? `, rated ${ratings}` : ""}. Last ${n === 1 ? "game" : n + " games"}: ${r("win")} won, ${r("loss")} lost, ${r("draw")} drawn, ${(sum(S.map(g => g.n)) / n).toFixed(1)} big mistakes a game.`];
  const main = mains(G); if (main.length) bits.push("Main mistakes: " + main.slice(0, 4).map(m => `${low(HABITS[m.key].name)} (${m.games} of ${m.of} games${m.trend === "better" || m.trend === "worse" ? `, getting ${m.trend}` : ""}${m.pattern ? `; ${low(m.pattern).replace(/\.$/, "")}` : ""})`).join("; ") + ".");
  if (n >= 5) for (const t of traitsOf(G)) if (!HABITS[t.id] || t.good) bits.push(`${t.title}: ${low(t.text.split(/(?<=\.) /)[0])}`);
  return bits.reduce((s, b) => s.length + b.length + 1 < 900 ? s + (s && " ") + b : s, "");
}
