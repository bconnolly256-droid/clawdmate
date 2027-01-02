import { Board, Graph } from "./board.js";
import { Drill, mountPractice, lookAt, doneToday, SET } from "./practice.js";
import { PlayOn } from "./play.js";
import { mountGames, mountProgress } from "./stats.js";
import { mountHome, TOLD } from "./home.js";
import { mountMenu } from "./menu.js";
import { remember, profile } from "./memory.js";
import { Pool } from "./engine.js";
import { avatar, setMood, act, look, message, react, MOOD, BUDDY, soundButton } from "./buddy.js";
import { play } from "./sound.js";
import { reviewGame, gameInfo, lineOf, upgrade, VERSION } from "./review.js";
import { HABITS, habitOf, study, portrait, getFocus, setFocus, earlier, recurrence, takeaway, kept } from "./coach.js";
import { fetchGames, put, get, change, reviewsOf, local, Friendly } from "./store.js";

const $ = id => document.getElementById(id), KEEP = 30, MORE = 50, TABS = ["home", "review", "practice", "games", "progress"];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const phone = matchMedia("(pointer:coarse)").matches;
const pool = new Pool(phone ? 2 : Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 2)));

let user = null, session = 0, games = [], reviews = new Map(), jobs = new Map(), failed = new Map(), redone = new Set(), memory = null, openUrl = null, ply = 0, mode = "report", moment = -1, pct = 0, greet = false;

const wide = matchMedia("(min-width:860px)");
mountMenu({ button: $("menubtn"), dialog: $("menu"), links: $("nav"), account: document.querySelector(".acct"), header: document.querySelector(".top"), wide });

const bud = avatar("calm"), logo = avatar("calm"); $("cbud").append(bud);
const board = new Board($("board"));
const graph = new Graph($("graph"), i => seek(i));
const drill = new Drill(board, $("panel"), { onNext: nextMoment, nextLabel: "Next", onPlay: playFrom });
const playOn = new PlayOn(board, $("panel"), { get rating() { return games[0] ? gameInfo(games[0], user).rating : undefined; }, onExit: browse });
let want = KEEP, hasMore = true;
const list = () => games.map(g => reviews.get(g.url)).filter(Boolean);
const studied = () => study(list()), focus = () => getFocus(user);
const practice = mountPractice($("practice"), { getReviews: list, getFocus: () => user && focus(), playFrom: fen => { location.hash = "review"; tab("review"); playFrom(fen); } });
const gamesView = mountGames($("games"), { onOpen: url => { openGame(url); location.hash = "review"; }, onMore: more });
const onPractice = key => { practice.setKind(key); location.hash = "practice"; }, onSee = (url, ply) => { location.hash = "review"; tab("review"); openGame(url); go(ply); };
const homeView = mountHome($("home"), { onReview: url => { openGame(url); location.hash = "review"; }, onSee, onPractice, onProgress: () => { location.hash = "progress"; } });
const progressView = mountProgress($("progress"), {
  onPractice, onSee,
  onFocus: key => { setFocus(user, key, games[0].end_time); lists(); scrollTo(0, 0); },
});

/* ---------- navigation ---------- */
function tab(name = location.hash.slice(1)) {
  cue(); if (!user) return;
  if (!TABS.includes(name)) name = "home";
  for (const t of TABS) $(t).hidden = t !== name;
  document.querySelectorAll("nav a").forEach(a => a.hash === "#" + name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (name === "home") home();
  if (name === "practice") practice.refresh();
  if (name === "review") draw();
}
// Once more a frame later: going back, the browser scrolls to the section named in the address after this.
addEventListener("hashchange", () => { tab(); scrollTo(0, 0); requestAnimationFrame(() => scrollTo(0, 0)); });

let toastTimer;
function toast(text, label, act) {
  clearTimeout(toastTimer); if (!label) toastTimer = setTimeout(() => $("toast").hidden = true, 6000);
  const t = $("toast"); t.hidden = false; t.firstElementChild.textContent = text;
  const b = t.lastElementChild; b.textContent = label || "Dismiss"; b.onclick = () => { t.hidden = true; act?.(); };
}

/* ---------- loading ---------- */
async function start(name) {
  const me = ++session; user = name.toLowerCase();
  games = []; reviews = new Map(); jobs = new Map(); failed = new Map(); redone = new Set(); memory = null; openUrl = null;
  for (const saved of await reviewsOf(user) || []) {
    const old = saved.v !== VERSION, r = upgrade(saved); if (!r) continue;
    reviews.set(r.url, r); if (old) put(`r|${user}|${r.url}`, r);
  }
  await learn([...reviews.values()], user, me);
  // Saved games show right away; chess.com is asked for newer ones after that.
  let fresh = (await get("g|" + user))?.slice(0, want); const old = fresh?.length;
  if (me !== session) return;
  if (!old) { try { fresh = await fetchGames(user, want); put("g|" + user, fresh); } catch (e) { if (me === session) user = null; throw e; } }
  if (me !== session) return;
  if (!fresh.length) { user = null; throw new Friendly("That player has no finished standard games yet."); }
  games = fresh; hasMore = fresh.length >= want; local.set("chess-coach-user", user);
  $("welcome").hidden = true; $("nav").hidden = $("who").hidden = $("menubtn").hidden = false; $("who").textContent = `${name} (change)`;
  openGame(games[0].url); tab(); lists();
  if (old) await refresh(true);
  if (me === session) background(me);
}
// His memory outlives the reviews: every finished review is added to what's already saved.
async function learn(rs, who, me) {
  let m; await change("mem|" + who, old => m = remember(old, rs));
  if (me === session) memory = m || remember(memory, rs);
}
function home() {
  const todo = games.slice(0, KEEP), done = todo.filter(g => reviews.has(g.url) || failed.has(g.url)).length;
  homeView.set({ user, games, reviews: list(), memory, focus: focus(), today: { done: doneToday(), goal: SET }, working: done < todo.length ? { done, total: todo.length } : null });
}
function lists() {
  home();
  gamesView.set({ games, reviews, busyUrl: [...jobs.keys()][0] ?? null, user, onMore: more, hasMore });
  progressView.set({ reviews: list(), focus: focus(), total: Math.max(Math.min(games.length, KEEP), list().length) });
}
async function more() {
  const me = session, target = want + MORE;
  try {
    const fresh = await fetchGames(user, target); if (me !== session) return;
    hasMore = fresh.length >= target; want = target; games = fresh; put("g|" + user, fresh); lists();
  } catch (e) { toast(e instanceof Friendly ? e.message : "Couldn't load more games."); }
}
let checking = false;
async function refresh(first) {
  if (!user || checking || document.hidden) return;
  checking = true; const me = session;
  try {
    const fresh = await fetchGames(user, want);
    if (me !== session || !fresh.length) return;
    if (fresh[0].url === games[0]?.url) {
      // No new game, but chess.com may have added its accuracy to one since.
      const by = new Map(fresh.map(g => [g.url, g]));
      if (games.some(g => !g.accuracies && by.get(g.url)?.accuracies)) { games = games.map(g => by.get(g.url) || g); put("g|" + user, games); lists(); if (mode === "report") draw(); }
      return;
    }
    const watching = openUrl === games[0]?.url && mode === "report" && (first === true || !$("review").hidden);
    games = fresh; put("g|" + user, fresh);
    const g = gameInfo(games[0], user);
    if (watching) { openGame(g.url); if (first !== true) toast(`New game loaded: ${words(g)}.`); }
    else toast(`New game: ${words(g)}.`, "Review it", () => { openGame(g.url); location.hash = "review"; });
    lists(); background(me);
  } catch (e) { if (!(e instanceof Friendly)) console.error(e); else if (first === true && me === session) toast(e.message + " Showing your saved games.", "Try again", () => refresh(true)); }
  finally { checking = false; }
}
document.addEventListener("visibilitychange", refresh); addEventListener("focus", refresh); setInterval(refresh, 45000);

// redo: reviews a game again that was saved by an older version, while the old review stays in use.
function review(url, redo = false) {
  if (reviews.has(url) && !redo) return Promise.resolve(reviews.get(url));
  if (jobs.has(url)) return jobs.get(url);
  const raw = games.find(g => g.url === url), me = session, who = user;
  const prio = () => me !== session ? 99 : redo ? 2 : url === openUrl ? 0 : 1;
  const job = reviewGame(raw, who, pool, prio, (p, partial) => { if (url === openUrl && me === session && !redo) { pct = p; live(partial); } })
    .then(async r => { put(`r|${who}|${url}`, r); if (me === session) reviews.set(url, r); await learn([r], who, me); return r; })
    .catch(e => { console.error(e); if (me === session && !redo) failed.set(url, true); return null; })
    .finally(() => { if (me !== session) return; jobs.delete(url); lists(); if (!$("practice").hidden) practice.refresh(); if (url === openUrl && mode === "report") draw(); else if (reviews.has(url) && !redo) act(logo, "nod"); });
  jobs.set(url, job); lists();
  return job;
}
let looping = 0;
async function background(me) {
  if (looping === me) return; looping = me;
  for (;;) {
    const next = games.slice(0, KEEP).find(g => !reviews.has(g.url) && !failed.has(g.url));
    if (!next || me !== session) break;
    await review(next.url);
  }
  // Once there's enough to go on, settle on one habit, so later games can be measured against it.
  if (me === session && !focus()) { const s = studied(), top = s.habits.find(h => h.games > 1); if (top && s.games.length >= 8) { setFocus(user, top.key, games[0].end_time); lists(); if (mode === "report") draw(); } }
  // Then the saved reviews an older version made, newest first, as long as no new game is waiting.
  for (;;) {
    const old = me === session && games.slice(0, KEEP).find(g => reviews.get(g.url)?.stale && !redone.has(g.url));
    if (!old) break;
    redone.add(old.url); await review(old.url, true);
    if (me === session && games.slice(0, KEEP).some(g => !reviews.has(g.url) && !failed.has(g.url))) { looping = 0; return background(me); }
  }
  if (looping === me) looping = 0;
}

/* ---------- review screen ---------- */
const words = g => ({ win: `You beat ${g.opponent}`, loss: `You lost to ${g.opponent}`, draw: `You drew with ${g.opponent}` })[g.result] + (g.how ? ` by ${g.how}` : "");
const GRADE = {
  brilliant: ["Brilliant", "!!", "is brilliant"], tricky: ["Tricky", "!?", "is a tricky move"],
  book: ["Book", "", "is a book move"], great: ["Great", "!", "is a great move"], best: ["Best", "★", "is the best move"], excellent: ["Excellent", "✓", "is excellent"], good: ["Good", "✓", "is a good move"], forced: ["Forced", "→", "is the only legal move"],
  inaccuracy: ["Inaccuracy", "?!", "is an inaccuracy"], mistake: ["Mistake", "?", "is a mistake"], miss: ["Miss", "✕", "misses a chance"], blunder: ["Blunder", "??", "is a blunder"],
};
const badge = (g, tag = "span") => el(tag, { className: `cb g-${g}`, textContent: GRADE[g][1], ariaHidden: "true" });
let partial = null, best = false, bestAt = 0, movesFor = null;
const report = () => reviews.get(openUrl), current = () => report() || partial;
const graphData = r => ({ win: r.win, marks: r.mistakes.map(m => ({ i: m.ply + 1, severity: r.grades[m.ply] === "blunder" ? "blunder" : "mistake" })), at: ply, color: r.color });

function openGame(url) {
  leave(); openUrl = url; partial = null; pct = 0; mode = "report"; ply = 0; greet = true; failed.delete(url);
  if (!reviews.has(url)) review(url);
  draw(); if (!$("review").hidden) scrollTo(0, 0);
}
function live(p) { partial = p; if (mode === "report") { $("tip").querySelector(".trek")?.style.setProperty("--p", Math.round(pct * 100) + "%"); graph.set(graphData(p)); } }

// One place decides which parts of the screen show for each mode: report, walk, drill, play.
function show() {
  cue();
  const w = mode === "walk", rep = mode === "report", side = mode === "drill" || mode === "play";
  document.querySelector(".review").dataset.mode = mode;
  $("intro").hidden = !rep; $("coach").hidden = !w; $("steps").hidden = $("rest").hidden = !w; $("graph").hidden = side; $("sum").hidden = !rep; $("walk").hidden = !w; $("drill").hidden = !side;
  if (!w) $("line").hidden = $("habit").hidden = true;
}
function draw() {
  if (!openUrl || $("review").hidden) return;
  show();
  if (mode === "report") summary(); else if (mode === "walk") step();
}

/* the summary you land on */
// Folded parts stay the way you left them from one game to the next.
const unfolded = new Set();
function fold(key, title, ...kids) {
  const d = el("details", { className: "rv-fold", open: unfolded.has(key) }, el("summary", { className: "rv-row", textContent: title }), ...kids);
  d.ontoggle = () => unfolded[d.open ? "add" : "delete"](key);
  return d;
}
function summary() {
  const raw = games.find(g => g.url === openUrl); if (!raw) return;
  const g = gameInfo(raw, user), r = report(), s = $("sum"), tip = $("tip");
  $("title").textContent = words(g);
  $("meta").textContent = [new Date(g.end * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), g.tc[0].toUpperCase() + g.tc.slice(1), ...(r && !r.short ? [] : [r?.names.at(-1) || g.opening])].join(" · ");
  s.replaceChildren(); tip.replaceChildren();
  const end = r?.moves.at(-1);
  board.set({ fen: end ? end.fen : raw.fen, flip: g.color === "b", last: end?.uci ?? null, win: r ? r.win.at(-1) : null });
  ply = r ? r.moves.length : 0; if (current()) graph.set(graphData(current())); ply = 0;
  if (failed.has(openUrl)) { tip.append(message("oops", el("h2", { textContent: "I couldn't review this one" }), el("button", { textContent: "Try again", onclick: () => openGame(openUrl) }))); return; }
  if (!r) {
    // He walks along the bar as it fills.
    tip.append(el("div", { className: "say trek", style: `--p:${Math.round(pct * 100)}%` }, el("h2", { textContent: "Give me a few seconds" }), el("p", { textContent: "I'm going over every move in this game." }), el("div", { className: "track" }, el("div", { className: "walker" }, avatar("calm")), el("div", { className: "bar" }, el("i")))));
    look(tip.querySelector(".bud"), 1, 0); return;
  }
  const lesson = takeaway(studied(), r, focus()), won = r.result === "win", steady = !r.short && focus() && !r.mistakes.some(m => habitOf(m).key === focus().key);
  const msg = message(won || steady ? "happy" : "calm", el("h2", { textContent: lesson.title }), el("p", { textContent: lesson.body }));
  tip.append(msg);
  // Once per visit, and only when it's really on screen: it can be redrawn or left again within the same frame.
  if (greet) requestAnimationFrame(() => { if (greet && msg.isConnected && mode === "report") { greet = false; act(msg.firstElementChild, local.get(TOLD) === r.url ? "nod" : won && steady ? "dance" : won || steady ? "cheer" : "nod"); } });
  if (r.moves.length) tip.append(el("button", { className: "primary", textContent: "Start review", onclick: () => go(1) }));
  if (r.mistakes.length && !r.short) s.append(el("section", { className: "moments" }, el("h2", { textContent: "Your moments to learn from" }),
    ...ranked(r).slice(0, 5).map(m => el("button", { onclick: () => go(m.ply + 1) }, badge(r.grades[m.ply]),
      el("span", {}, el("strong", { textContent: `Move ${m.no}: ${HABITS[habitOf(m).key].name}` }), el("span", { className: "sub", textContent: recurrence(studied(), m, r) || "First time in these games" })), el("span", { textContent: "›", ariaHidden: "true" })))));
  if (r.mistakes.length) s.append(el("button", { textContent: r.mistakes.length === 1 ? "Retry my mistake" : "Retry my mistakes", onclick: () => openMoment(0) }));
  const n = (who, ...k) => k.reduce((t, x) => t + (r.counts[who][x] || 0), 0);
  const tr = (cells, cls = "") => el("tr", { className: cls }, ...cells);
  const site = g.siteAccuracy, counts = !r.short && el("table", { className: "cmp" },
    el("thead", {}, tr([el("th", { textContent: "" }), el("th", { textContent: "You" }), el("th", { textContent: g.opponent })])),
    el("tbody", {}, tr([el("th", {}, "Accuracy ", el("span", { className: "sub", textContent: site ? "from chess.com" : "our estimate" })), el("td", { textContent: site ? site.me.toFixed(1) : r.accuracy ?? "–" }), el("td", { textContent: site ? site.opp.toFixed(1) : r.oppAccuracy ?? "–" })], "big"),
      ...[["brilliant"], ["great"], ["best"], ["good", "excellent", "forced"], ["book"], ["tricky"], ["inaccuracy"], ["mistake"], ["miss"], ["blunder"]].map(k => tr([el("th", {}, badge(k[0]), GRADE[k[0]][0]), ...["me", "opp"].map(who => el("td", { className: n(who, ...k) ? "" : "nil", textContent: n(who, ...k) }))]))));
  const left = r.moves[r.bookEnd], no = i => Math.floor(i / 2) + 1;
  if (!r.short) s.append(el("div", {}, fold("counts", "Accuracy and move counts", counts),
    fold("opening", `Opening${/^Unknown/.test(r.opening) ? "" : `: ${r.opening}`}`, el("p", { textContent: r.names.at(-1) || g.opening }), ...(r.bookEnd ? [el("p", { className: "sub", textContent: `Book moves through move ${no(r.bookEnd - 1)}.` + (left ? ` ${left.color === r.color ? "You" : g.opponent} left the book first, with ${left.san}.` : "") })] : []))));
  const q = `Please coach me on this chess game. I was ${r.color === "w" ? "White" : "Black"} and I ${{ win: "won", loss: "lost", draw: "drew" }[r.result]}. Moves: ${pgnText(r)}. Stockfish says my costliest moves were: ${ranked(r).map(m => `${m.no}${m.color === "w" ? "." : "..."} ${m.san} (better was ${m.bestSan})`).join(", ") || "none"}. ${aboutMe()}Explain in plain language, without chess jargon, what I should learn from it and how it fits my usual habits.`;
  s.append(el("div", { className: "asks" }, el("a", { className: "btn", textContent: "Ask Claude about this game", target: "_blank", rel: "noopener", href: "https://claude.ai/new?q=" + encodeURIComponent(q) }),
    ...(r.url.startsWith("https://www.chess.com/") ? [el("a", { className: "btn rv-plain", textContent: "Open on chess.com", target: "_blank", rel: "noopener", href: r.url })] : [])));
}
const aboutMe = () => {
  const about = memory && profile(memory); if (about) return `For context, here is how I usually play: ${about} `;
  const s = studied(), known = [...s.habits.slice(0, 3).map(h => `${HABITS[h.key].name.toLowerCase()} (in ${h.games} of ${s.games.length} games)`)].join(", "), more = portrait(s).slice(0, 4).map(f => f.title.toLowerCase()).join("; ");
  return known ? `For context, my most common mistakes lately: ${known}.${more ? ` Also true of me: ${more}.` : ""} ` : "";
};
const pgnText = r => r.moves.map((m, i) => (m.color === "w" ? `${Math.floor(i / 2) + 1}. ` : "") + m.san).join(" ");
const ranked = r => [...r.mistakes].sort((a, b) => b.drop - a.drop).slice(0, 5).sort((a, b) => a.ply - b.ply);

/* the walkthrough: one move at a time, with feedback and the best move on request */
function go(i) {
  const r = report(); if (!r) return;
  if (i > r.moves.length) { mode = "report"; greet = true; draw(); scrollTo(0, 0); return; }
  const entering = mode !== "walk", was = ply;
  mode = "walk"; best = false; ply = Math.max(1, i);
  if (entering) { show(); scrollTo(0, 0); }
  step(true);
  if (!entering && ply === was) return;
  if (Date.now() - cued < 1300) act(bud, "hop"); // cuts a cheer for the last move short
  cued = 0;
  const k = ply - 1, mine = r.moves[k].color === r.color, grade = r.grades[k];
  if (mine) cue(r.moves[k].san.endsWith("#") || ["brilliant", "great"].includes(grade) ? "cheer" : grade === "blunder" ? "wince" : !$("habit").hidden && !r.mistakes.some(m => m.ply === k) ? "nod" : "");
}
// Acts wait for a short pause on a move, so nothing plays or piles up while tapping through quickly.
let cueTimer, cued = 0;
function cue(name) { clearTimeout(cueTimer); if (name) cueTimer = setTimeout(() => { cued = Date.now(); act(bud, name); }, 250); }
function step(fresh = false) {
  cue();
  const r = report(), i = ply - 1, mv = r.moves[i], grade = r.grades[i], mine = mv.color === r.color, from = i ? r.moves[i - 1].fen : r.start;
  const line = lineOf(from, r.lines[i] || [], 5), isBest = !line.length || line[0].uci === mv.uci, m = r.mistakes.find(x => x.ply === i);
  if (isBest) best = false;
  const flip = r.color === "b";
  if (best) {
    const at = line[bestAt];
    board.set({ fen: at.fen, flip, last: at.uci, win: r.win[i], arrows: bestAt ? [] : [{ uci: at.uci, kind: "best" }], badge: bestAt ? null : { sq: at.uci.slice(2, 4), grade: "best", sym: GRADE.best[1] } });
    say("best", ...tellBest(r, i, line[0].san), null, "happy");
  } else {
    board.set({ fen: mv.fen, flip, last: mv.uci, win: r.win[ply], badge: { sq: mv.uci.slice(2, 4), grade, sym: GRADE[grade][1] } });
    say(grade, ...tell(r, i), r.win[ply], mv.san.endsWith("#") ? (mine ? "wow" : "oops") : mine ? MOOD[grade] : ["blunder", "mistake", "miss"].includes(grade) ? "wow" : "calm");
    if (grade === "brilliant" && fresh) play("brilliant");
  }
  lookAt(bud, board.sq[(best ? line[bestAt] : mv).uci.slice(2, 4)]);
  habitBox(r, i, m);
  $("bestbtn").disabled = isBest; $("bestbtn").setAttribute("aria-pressed", best); $("bestbtn").textContent = best ? (mine ? "My move" : "Their move") : "Best";
  $("retry").hidden = !m; $("steps").className = m ? "" : "nr"; $("prev").disabled = ply <= 1; $("next").textContent = ply === r.moves.length ? "Finish" : "Next";
  $("line").hidden = !best;
  $("line").replaceChildren(...(best ? line.map((x, k) => { const b = el("button", { textContent: x.san, onclick: () => { bestAt = k; step(); $("line").children[k].focus({ preventScroll: true }); } }); b.setAttribute("aria-pressed", k === bestAt); return b; }) : []));
  $("opening").hidden = !r.names[i]; $("opening").lastElementChild.textContent = r.names[i];
  $("opening").firstElementChild.className = "cb g-book";
  $("skip").disabled = !r.mistakes.some(x => x.ply >= ply);
  graph.set(graphData(r)); moveList(r); room(r);
}
// What he says about a move, and about the best one: [headline, comment].
const tell = (r, i) => { const { san, color } = r.moves[i], mate = san.endsWith("#"), g = r.grades[i]; return [`${san} ${mate ? "is checkmate" : GRADE[g][2]}`, (mate ? "" : react(g, color === r.color, i >> 1)) + r.notes[i].text]; };
const tellBest = (r, i, san) => [`${san} ${r.grades[i] === "book" ? "is the strongest move" : "was the best move"}`, r.notes[i].better || "It keeps more of your chances than the move played."];
// The bubble gets one height for the whole game, that of its longest comment, so the board and Next never move while tapping through.
let roomFor = null;
function room(r) {
  const box = $("coach"), now = box.querySelector(".say"), width = now.offsetWidth; if (!width || roomFor?.r === r && roomFor.width === width) return;
  const all = r.moves.flatMap((_, i) => [tell(r, i), ...(r.notes[i].better ? [tellBest(r, i, "Nbxd7+")] : [])]).sort((a, b) => b.join("").length - a.join("").length).slice(0, 12);
  const tries = all.map(([head, text]) => { const t = now.cloneNode(true); t.style.cssText = `position:absolute;visibility:hidden;animation:none;width:${width}px`; t.querySelector("h2").textContent = head; t.querySelector("p").textContent = text; t.querySelector(".num").textContent = "100%"; return t; });
  box.append(...tries); box.style.minHeight = Math.ceil(Math.max(...tries.map(t => t.getBoundingClientRect().height))) + "px"; tries.forEach(t => t.remove());
  roomFor = { r, width };
}
// Below the buttons, so it never pushes Next out from under a tapping thumb.
function habitBox(r, i, m) {
  const box = $("habit"), praise = !m && r.moves[i].color === r.color && !best ? kept(r, i, focus()) : "";
  box.hidden = !(m || praise); if (box.hidden) return;
  if (!m) return box.replaceChildren(el("p", { textContent: praise }));
  const h = HABITS[habitOf(m).key], s = studied(), past = earlier(s, m, r)[0], n = recurrence(s, m, r), here = { url: openUrl, ply };
  box.replaceChildren(el("p", { className: "sub", textContent: h.name + (n ? `. ${n}.` : "") }), el("p", { className: "ask", textContent: h.ask }),
    ...(past ? [el("button", { textContent: "See last time", onclick: () => {
      openGame(past.r.url); go(past.m.ply + 1);
      toast(`Move ${past.m.no} against ${past.r.opponent}: the same habit.`, "Go back", () => { openGame(here.url); go(here.ply); });
    } })] : []));
}
function say(grade, head, text, win, mood) {
  setMood(bud, mood); $("coach").classList.remove("pop"); void $("coach").offsetWidth; $("coach").classList.add("pop");
  $("cbadge").className = `cb g-${grade}`; $("cbadge").textContent = GRADE[grade][1];
  $("chead").textContent = head; $("ctext").textContent = text; $("cpct").textContent = win == null ? "" : `${Math.round(win)}%`; $("cpct").title = "Your winning chances";
}
function moveList(r) {
  const box = $("moves");
  if (movesFor !== r) {
    movesFor = r;
    const first = r.moves[0]?.color === "b" ? 1 : 0, no = +r.start.split(" ")[5];
    box.replaceChildren(...r.moves.flatMap((m, i) => {
      const b = el("button", { onclick: () => go(i + 1) }, m.san), g = r.grades[i]; b.dataset.i = i + 1;
      if (["brilliant", "great", "book", "tricky", "inaccuracy", "mistake", "miss", "blunder"].includes(g)) { b.append(el("i", { className: `g-${g}`, textContent: GRADE[g][1], ariaHidden: "true" })); b.ariaLabel = `${m.san}, ${GRADE[g][0]}`; }
      const head = (i + first) % 2 === 0 || i === 0 ? [el("span", { className: "num", textContent: no + Math.floor((i + first) / 2) })] : [];
      return i === 0 && first ? [...head, el("span", { textContent: "…" }), b] : [...head, b];
    }));
  }
  box.querySelector("[aria-current]")?.removeAttribute("aria-current");
  const b = box.querySelector(`[data-i="${ply}"]`); if (!b) return;
  b.setAttribute("aria-current", "true");
  const a = box.getBoundingClientRect(), c = b.getBoundingClientRect();
  if (c.left < a.left || c.right > a.right) box.scrollLeft += c.left - a.left - a.width / 2 + c.width / 2;
  if (c.top < a.top || c.bottom > a.bottom) box.scrollTop += c.top - a.top - a.height / 2 + c.height / 2;
}
const toggleBest = () => { if ($("bestbtn").disabled) return; best = !best; bestAt = 0; step(); };
$("prev").onclick = () => go(ply - 1); $("next").onclick = () => go(ply + 1); $("bestbtn").onclick = toggleBest;
$("retry").onclick = () => openMoment(-1, report().mistakes.find(m => m.ply === ply - 1));
$("skip").onclick = () => { const m = report().mistakes.find(x => x.ply >= ply); if (m) go(m.ply + 1); };
$("done").onclick = () => { mode = "report"; draw(); scrollTo(0, 0); };
$("rest").onclick = () => { const on = document.querySelector(".review").classList.toggle("all"); $("rest").setAttribute("aria-expanded", on); if (on) moveList(report()); };
function seek(i) { if (report() && (mode === "walk" || mode === "report")) go(Math.max(1, Math.min(report().moves.length, i))); }
addEventListener("keydown", e => {
  if ($("review").hidden || !["walk", "report"].includes(mode) || !report() || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.target.closest?.("input,select,[role=slider],#board")) return;
  if (e.key === "ArrowLeft" && mode === "walk") { go(ply - 1); e.preventDefault(); }
  if (e.key === "ArrowRight") { mode === "report" ? go(1) : ply < report().moves.length && go(ply + 1); e.preventDefault(); }
  if (e.key === "b" && mode === "walk") toggleBest();
});

/* ---------- retrying mistakes and playing on ---------- */
let returnTo = null;
function leave() { if (mode === "drill") drill.close(); if (mode === "play") playOn.close(); }
function browse() { leave(); mode = returnTo ? "walk" : "report"; if (returnTo) { ply = returnTo; best = false; } draw(); }
// i >= 0 runs through the costliest mistakes in turn; a single mistake returns to its place in the walkthrough.
function openMoment(i, one) {
  const r = report(), all = ranked(r), m = one || all[i]; if (!m) return browse();
  if (one) returnTo = one.ply + 1; else if (i === 0) returnTo = null;
  leave(); mode = "drill"; moment = i; show();
  drill.open(m, { habit: HABITS[habitOf(m).key], context: one ? `Move ${m.no}` : `Move ${m.no}, mistake ${i + 1} of ${all.length}` });
  if (wide.matches) return; scrollTo(0, 0);
}
function nextMoment() { if (moment < 0) { browse(); if (mode === "walk") go(ply + 1); } else openMoment(moment + 1); }
function playFrom(fen) { if (mode !== "drill") returnTo = null; leave(); mode = "play"; show(); playOn.open(fen); }
$("back").onclick = browse;

/* ---------- sign in ---------- */
$("logo").append(logo); soundButton($("sound"));
$("hello").append(message("happy", el("h1", { textContent: `Hi, I'm ${BUDDY}` }), el("p", { textContent: "Give me your chess.com username and I'll go through your games with you, move by move. No password needed." })));
function welcome(msg = "") { cue(); if ($("welcome").hidden && !msg) act($("hello").querySelector(".bud"), "wave"); $("welcome").hidden = false; $("nav").hidden = $("who").hidden = $("menubtn").hidden = true; for (const t of TABS) $(t).hidden = true; $("loginmsg").textContent = msg; $("go").disabled = false; $("go").textContent = "Load my games"; }
$("login").onsubmit = async e => {
  e.preventDefault(); const name = $("user").value.trim();
  if (!/^[\w-]{2,40}$/.test(name)) return welcome("That doesn't look like a chess.com username.");
  $("go").disabled = true; $("go").textContent = "Loading"; $("loginmsg").textContent = "";
  try { await start(name); } catch (err) { welcome(err instanceof Friendly ? err.message : "Something went wrong while loading your games."); if (!(err instanceof Friendly)) console.error(err); }
};
$("who").onclick = () => { session++; leave(); mode = "report"; want = KEEP; $("user").value = user; user = null; local.set("chess-coach-user", null); welcome(); $("user").focus(); };
const saved = local.get("chess-coach-user");
if (saved) { $("user").value = saved; start(saved).catch(e => welcome(e.message)); } else welcome();
