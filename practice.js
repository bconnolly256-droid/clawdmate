// "Find the better move" drills built from the user's own mistakes, plus the spaced-repetition Practice screen.
import { message, setMood, act, look } from "./buddy.js";
import { play } from "./sound.js";
import { Board } from "./board.js";
import { Chess } from "./vendor/chess.js";
import { HABITS, habitOf } from "./coach.js";

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k !== null && k !== undefined));
  return n;
};
// Borderless button: for anything that isn't the main thing to do.
const plain = (textContent, onclick) => el("button", { type: "button", className: "rv-plain", textContent, onclick });
// A part that's folded away until you ask for it.
const fold = (title, ...kids) => el("details", { className: "rv-fold" }, el("summary", { className: "rv-row", textContent: title }), ...kids);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- spaced repetition ---------- */
const KEY = "chess-coach:practice", DAYS = [0, 1, 3, 7, 21], DAY = 864e5;
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage unavailable: progress lasts for this visit */ }

export function due(mistakes) {
  const now = Date.now();
  return mistakes.filter(m => !store[m.id] || store[m.id].due <= now);
}
export function record(mistake, ok) {
  // Re-read first, so another open tab's progress isn't overwritten.
  try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* keep what we have */ }
  const box = ok ? Math.min(DAYS.length - 1, (store[mistake.id]?.box ?? 0) + 1) : 0;
  store[mistake.id] = { box, due: Date.now() + DAYS[box] * DAY };
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* as above */ }
}
export function progress(mistakes) {
  return { total: mistakes.length, due: due(mistakes).length, solved: mistakes.filter(m => store[m.id]?.box > 0).length };
}

// A small daily set feels doable; the full pile doesn't.
export const SET = 6;
const TODAY = "chess-coach:today", day = () => new Date().toDateString();
export const doneToday = () => { try { const t = JSON.parse(localStorage.getItem(TODAY)); return t?.day === day() ? t.n : 0; } catch { return 0; } };
const countToday = () => { try { localStorage.setItem(TODAY, JSON.stringify({ day: day(), n: doneToday() + 1 })); } catch { /* as above */ } };

/* ---------- the little guy ---------- */
// Turns his eyes toward something on the page.
export function lookAt(bud, e) {
  const a = bud.getBoundingClientRect(), b = e.getBoundingClientRect(), x = b.x + b.width / 2 - a.x - a.width / 2, y = b.y + b.height / 2 - a.y - a.height / 2, d = Math.max(Math.abs(x), Math.abs(y)) || 1;
  look(bud, x / d, y / d);
}
// Nods off when nothing has been touched for a while and wakes with a hop. Only counts while he's on screen. Returns a function that stops it.
function doze(bud, wake, ms = 40000) {
  let timer, mood = null, seen = false;
  const rest = () => { clearTimeout(timer); if (seen && !mood) timer = setTimeout(() => { mood = bud.dataset.mood; setMood(bud, "sleepy"); look(bud); }, ms); };
  const touch = () => { if (mood) { if (bud.dataset.mood === "sleepy") setMood(bud, mood); mood = null; wake(); act(bud, "hop"); } rest(); };
  const io = new IntersectionObserver(es => { const was = seen; seen = es.at(-1).isIntersecting; if (seen && !was && !mood) wake(); rest(); });
  io.observe(bud);
  for (const t of ["pointerdown", "keydown"]) document.addEventListener(t, touch, true);
  return () => { clearTimeout(timer); io.disconnect(); for (const t of ["pointerdown", "keydown"]) document.removeEventListener(t, touch, true); };
}

/* ---------- one drill ---------- */
function question(m) {
  return `I'm a casual chess player reviewing a finished game. In this position (FEN: ${m.fen}) I was ${m.color === "w" ? "White" : "Black"} and played ${m.san}. ` +
    `A stronger move was ${m.bestSan}${m.line.length > 1 ? ` (the main line: ${m.line.map(x => x.san).join(" ")})` : ""}. ` +
    (m.refute.length > 1 ? `After my move it expects ${m.refute.slice(1).map(x => x.san).join(" ")}. ` : "") +
    `My winning chances went from about ${m.before}% to ${m.after}%. Can you explain in plain language why ${m.bestSan} is better, and what I should have noticed? This kind of mistake keeps coming up for me: ${HABITS[habitOf(m).key].name.toLowerCase()}. What should I check before each move to catch it?`;
}

let unfolded = false; // the fold stays the way you left it from one position to the next
export class Drill {
  constructor(board, panelHost, { onSolved, onNext, nextLabel = "Next", onPlay } = {}) {
    Object.assign(this, { board, host: panelHost, onSolved, onNext, nextLabel, onPlay, m: null });
    this.keys = e => {
      if (!this.m || !this.done || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (!this.host.getClientRects().length || e.target.closest?.("input,select,textarea,[role=slider]")) return;
      e.preventDefault();
      this.step(this.which, this.at + (e.key === "ArrowRight" ? 1 : -1));
    };
  }

  open(m, { context = "", habit = HABITS[habitOf(m).key] } = {}) {
    this.close();
    Object.assign(this, { m, habit, nudged: false, done: false, failed: false, hint: null });
    document.addEventListener("keydown", this.keys);
    this.fb = el("p", { className: "drill-fb" });
    this.fb.setAttribute("role", "status");
    this.hintBtn = el("button", { type: "button", textContent: "Hint", onclick: () => this.giveHint() });
    this.showBtn = plain("Show me", () => { this.miss(); this.say(""); this.reveal(); });
    const pace = m.lowTime ? " You were low on time." : m.rushed ? " You moved very quickly." : "";
    this.msg = message("think",
      context ? el("p", { className: "sub", textContent: context }) : null,
      this.head = el("h2", { className: "drill-ask", textContent: "Find a better move" }),
      this.facts = el("p", { textContent: `You're ${m.color === "w" ? "White" : "Black"}. In the game you played ${m.san}.${pace}` }), this.fb);
    this.root = el("div", { className: "drill stack" }, this.msg,
      this.tools = el("div", { className: "row" }, this.hintBtn, this.showBtn,
        this.onNext ? plain("Skip", () => this.onNext()) : null));
    this.host.replaceChildren(this.root);
    this.ask();
    this.bud = this.msg.firstElementChild;
    this.stop = doze(this.bud, () => this.face());
  }

  close() {
    this.stop?.(); this.stop = null;
    document.removeEventListener("keydown", this.keys);
    this.root?.remove();
    this.m = this.root = null;
  }

  ask() {
    const m = this.m;
    this.board.set({ fen: m.fen, flip: m.color === "b", last: m.last, win: m.before, arrows: [], movable: true, hint: this.hint, onMove: u => this.attempt(u) });
  }
  say(text, cls = "") {
    this.fb.textContent = text; this.fb.className = "drill-fb " + cls;
    setMood(this.bud, cls === "good" ? "wow" : cls === "bad" ? "oops" : "think"); this.face();
    if (cls) play(cls === "good" ? "right" : "wrong");
  }
  // Eyes on the board while there's something to find, on you once it's solved.
  face() { if (this.done) look(this.bud); else lookAt(this.bud, this.board.root); }
  miss() { if (!this.failed) { this.failed = true; record(this.m, false); } }

  // The first hint is the question to ask, which is the skill being trained, so it doesn't count against you.
  giveHint() {
    if (!this.nudged) { this.nudged = true; this.hintBtn.textContent = "Another hint"; return this.say(`Ask yourself: ${this.habit.ask}`); }
    this.miss();
    this.hint = this.m.best.slice(0, 2);
    this.hintBtn.disabled = true;
    this.say("Try the outlined piece.");
    this.ask();
  }
  attempt(uci) {
    const m = this.m;
    if (!m || this.done) return;
    if (m.good.includes(uci)) {
      if (!this.failed) record(m, true);
      this.say(uci === m.best ? `Yes, ${m.bestSan} is the best move.` : `Good move. It's about as strong as ${m.bestSan}.`, "good");
      return this.reveal(this.failed ? "nod" : "cheer");
    }
    this.miss();
    this.say(uci === m.uci ? "That's the move from the game. Look for something stronger." : "There's something stronger. Try again.", "bad");
    act(this.bud, uci === m.uci ? "wince" : "shake");
    this.ask();
  }

  // Solved: the verdict takes the question's place, with the lesson and Next right below. The rest waits in the fold.
  reveal(name) {
    const m = this.m;
    this.done = true; this.face();
    this.tools.remove();
    if (!this.fb.textContent) this.say(`The best move is ${m.bestSan}.`);
    this.head.remove(); this.facts.remove();
    this.fb.after(el("p", { textContent: m.why }), el("p", { className: "sub", textContent: "Ask yourself next time" }), el("p", { className: "ask", textContent: this.habit.ask }));
    this.chips = { line: [], refute: [] };
    const link = el("a", { className: "btn rv-plain", target: "_blank", rel: "noopener", textContent: "Ask Claude", href: "https://claude.ai/new?q=" + encodeURIComponent(question(m)) });
    const copy = plain("Copy question", () => this.copy(copy));
    const next = this.onNext ? el("button", { type: "button", className: "primary", textContent: this.nextLabel, onclick: () => this.onNext() }) : null;
    this.root.append(
      el("div", { className: "drill-result" }, next,
        el("div", {}, this.more = fold("Lines and winning chances", el("div", { className: "stack" }, this.facts, el("dl", { className: "drill-odds" },
          el("div", {}, el("dt", { textContent: `With ${m.bestSan}` }), el("dd", { className: "num best", textContent: `${m.before}%` })),
          el("div", {}, el("dt", { textContent: `After ${m.san}` }), el("dd", { className: "num bad", textContent: `${m.after}%` })),
          el("p", { className: "sub", textContent: "Your winning chances" })),
        this.chipRow("line", "The better line"),
        this.chipRow("refute", `What ${m.san} allowed`),
        this.onPlay ? el("div", {}, el("button", { type: "button", textContent: "Play on from here", onclick: () => this.onPlay(this.playFen()) })) : null)),
        el("div", { className: "drill-more" }, link, copy))));
    this.more.open = unfolded; this.more.ontoggle = () => { unfolded = this.more.open; };
    this.step("line", 0);
    next?.focus({ preventScroll: true });
    name = this.onSolved?.(m, !this.failed) || name;
    if (name === "dance") setMood(this.bud, "happy");
    if (name) act(this.bud, name);
  }

  chipRow(which, title) {
    const m = this.m, row = el("div", { className: "chips" });
    let no = m.no, white = m.color === "w";
    m[which].forEach((x, i) => {
      const label = white ? `${no}. ${x.san}` : i === 0 ? `${no}... ${x.san}` : x.san;
      if (!white) no++;
      white = !white;
      const b = el("button", { type: "button", className: "chip num", textContent: label, onclick: () => this.step(which, i) });
      this.chips[which].push(b); row.append(b);
    });
    row.setAttribute("role", "group"); row.setAttribute("aria-label", title);
    return el("div", {}, el("h3", { className: "sub", textContent: title }), row);
  }

  // at = -1 is the position before the move.
  step(which, at) {
    const m = this.m, line = m[which];
    at = Math.max(-1, Math.min(line.length - 1, at));
    Object.assign(this, { which, at });
    for (const k of ["line", "refute"]) this.chips[k].forEach((b, i) => b.setAttribute("aria-pressed", k === which && i === at));
    const x = line[at], good = which === "line";
    this.board.set({
      fen: x ? x.fen : m.fen, flip: m.color === "b", last: x ? x.uci : m.last, win: good || at < 0 ? m.before : m.after, movable: false,
      arrows: at < 0 ? [{ uci: m.uci, kind: "bad" }, { uci: m.best, kind: "best" }] : at === 0 ? [{ uci: x.uci, kind: good ? "best" : "bad" }] : [],
    });
  }

  // The user always takes the side to move in PlayOn, so hand over the nearest position where it's their turn.
  playFen() {
    const m = this.m, line = m[this.which], ok = f => f && f.split(" ")[1] === m.color && !new Chess(f).isGameOver();
    return [line[this.at]?.fen, line[this.at + 1]?.fen].find(ok) ?? m.fen;
  }

  async copy(btn) {
    const text = question(this.m);
    let ok = true;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = el("textarea", { value: text }); document.body.append(t); t.select();
      ok = document.execCommand("copy"); t.remove(); btn.focus();
    }
    btn.textContent = ok ? "Copied" : "Couldn't copy";
    setTimeout(() => { btn.textContent = "Copy question"; }, 2000);
  }
}

/* ---------- the Practice screen ---------- */
export function mountPractice(host, { getReviews, getFocus = () => null, playFrom }) {
  const boardHost = el("div", { className: "practice-board" }), panel = el("div");
  const filter = el("select", { id: "practice-kind", ariaLabel: "Which mistakes to practice" });
  const status = el("p", { className: "sub" }), ready = el("p", { className: "sub" }), choose = fold("", filter, ready), empty = el("div", { className: "card stack", hidden: true });
  const wrap = el("div", { className: "practice" }, boardHost, el("div", { className: "stack" }, panel, el("div", {}, status, choose)));
  host.replaceChildren(empty, wrap);

  const board = new Board(boardHost);
  let kind = "all", current = null, clock = 0;
  const shown = new Map(); // id -> order last shown, so skipped and missed ones go to the back
  const drill = new Drill(board, panel, { onSolved: () => { countToday(); update(); return doneToday() === SET && "dance"; }, onNext: next, nextLabel: "Next position", onPlay: fen => playFrom(fen) });
  filter.onchange = () => setKind(filter.value);

  const all = () => getReviews().flatMap(r => r.mistakes.map(m => ({ m, r })));
  const pool = list => list.filter(x => kind === "all" || habitOf(x.m).key === kind);

  function update() {
    const list = all(), counts = {};
    for (const { m } of list) { const k = habitOf(m).key; counts[k] = (counts[k] || 0) + 1; }
    if (kind !== "all" && !counts[kind]) counts[kind] = 0;
    const opts = [["all", `All mistakes (${list.length})`], ...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, `${HABITS[k].name} (${n})`])];
    filter.replaceChildren(...opts.map(([value, textContent]) => el("option", { value, textContent })));
    filter.value = kind;
    choose.firstElementChild.textContent = `Practicing: ${kind === "all" ? "all mistakes" : HABITS[kind].name.toLowerCase()}`;
    const p = progress(pool(list).map(x => x.m));
    const did = doneToday();
    status.textContent = (did < SET ? `${did} of ${SET} done today.` : did === SET ? "That's today's set done. Stop here, or keep going if it's fun." : `${did} done today. Nice extra work.`);
    ready.textContent = `${plural(p.due, "position")} ready in all. The ones you miss come back sooner.`;
  }

  function next() {
    const mine = getFocus()?.key, first = x => habitOf(x.m).key === mine ? 1 : 0;
    const list = all(), ready = new Set(due(pool(list).map(x => x.m)).map(m => m.id));
    const pick = pool(list).filter(x => ready.has(x.m.id))
      .sort((a, b) => (shown.get(a.m.id) || 0) - (shown.get(b.m.id) || 0) || first(b) - first(a) || b.m.drop - a.m.drop)[0];
    current = pick?.m ?? null;
    update();
    empty.hidden = !!pick; wrap.hidden = !pick;
    if (pick) {
      shown.set(pick.m.id, ++clock);
      const day = new Date(pick.r.end * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
      drill.open(pick.m, { context: `Move ${pick.m.no} against ${pick.r.opponent}, ${day}` });
      return;
    }
    drill.close();
    const some = pool(list).length;
    empty.replaceChildren(
      el("h2", { textContent: some ? "All done for today" : "No mistakes to practice yet" }),
      el("p", { textContent: some ? "The positions you solved will come back over the next few weeks. New games add new ones." : "Positions appear here as your games are reviewed." }),
      ...(kind !== "all" ? [el("div", { className: "row" }, el("button", { type: "button", textContent: "Practice all mistakes", onclick: () => setKind("all") }))] : []));
  }

  function setKind(k) { kind = k; next(); }
  // Safe to call as reviews arrive: never interrupts the position on screen.
  function refresh() { if (current) update(); else next(); }

  next();
  return { refresh, setKind };
}
