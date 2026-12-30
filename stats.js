// The Games list and the Progress screen.
import { gameInfo, HABIT, BLUNDER } from "./review.js";

const RESULT = { win: "Won", loss: "Lost", draw: "Drew" };
const n = (x, one, many = one + "s") => `${x} ${x === 1 ? one : many}`;
const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return e;
}

export function ago(sec) {
  const d = new Date(sec * 1000), now = new Date(), min = Math.floor((now - d) / 6e4);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return `${Math.floor(min / 60)} hr ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

/* ---------- Games ---------- */
const FILTERS = [["all", "All"], ["win", "Wins"], ["loss", "Losses"], ["draw", "Draws"]];
const dayOf = sec => new Date(sec * 1000).setHours(0, 0, 0, 0);
function dayName(day) {
  const d = new Date(day), now = new Date(), gap = Math.round((now.setHours(0, 0, 0, 0) - day) / 864e5);
  if (gap <= 0) return "Today";
  if (gap === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { ...(gap < 7 && { weekday: "long" }), day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}
const clock = sec => new Date(sec * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function mountGames(host, { onOpen }) {
  const bar = el("div", "gf"), list = el("div", "gl"), empty = el("p", "sub"), more = el("button", "more", "Show more games");
  bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Which games to show");
  more.type = "button";
  host.append(bar, empty, list, more);
  // Rows and days are patched in place, so focus and scroll survive frequent updates.
  const rows = new Map(), days = new Map();
  let user = "", filter = "all", onMore = null, loading = false, anyGames = false;

  for (const [key, label] of FILTERS) {
    const b = el("button", "", label);
    b.type = "button"; b.setAttribute("aria-pressed", key === filter);
    b.onclick = () => { filter = key; for (const x of bar.children) x.setAttribute("aria-pressed", x === b); show(); };
    bar.append(b);
  }
  more.onclick = async () => {
    if (loading || !onMore) return;
    loading = true; more.textContent = "Loading";
    try { await onMore(); } catch (e) { console.error(e); }
    loading = false; more.textContent = "Show more games";
  };

  function make(raw) {
    const g = gameInfo(raw, user), btn = el("button", g.result), acc = el("span", "acc num"), when = el("span");
    btn.type = "button"; btn.onclick = () => onOpen(raw.url);
    btn.title = RESULT[g.result] + (g.how ? ` by ${g.how}` : "");
    btn.append(el("span", "res", RESULT[g.result]),
      el("span", "opp", el("b", "", g.opponent), el("span", "sub num", g.oppRating ? ` (${g.oppRating})` : ""), el("span", "det sub", `${g.tc[0].toUpperCase() + g.tc.slice(1)}, `, when)),
      acc, el("span", "open", el("span", "", "Review "), "›"));
    return { li: el("li", "", btn), acc, when, end: g.end, result: g.result, day: dayOf(g.end), t: "" };
  }
  function show() {
    let seen = 0;
    const used = new Set();
    for (const r of rows.values()) {
      const on = filter === "all" || r.result === filter;
      if (r.li.hidden === on) r.li.hidden = !on;
      if (on) { seen++; used.add(r.day); }
    }
    for (const [day, d] of days) if (d.sec.hidden === used.has(day)) d.sec.hidden = !used.has(day);
    empty.hidden = seen > 0; bar.hidden = !anyGames;
    empty.textContent = anyGames ? `No ${{ win: "wins", loss: "losses", draw: "draws" }[filter]} in these games.` : "No finished games to show yet.";
  }
  return {
    set({ games = [], reviews = new Map(), busyUrl = null, user: u, onMore: m = null, hasMore = false }) {
      if (u !== undefined && u !== user) { user = u; rows.clear(); days.clear(); list.replaceChildren(); }
      anyGames = games.length > 0; onMore = m; more.hidden = !(hasMore && m);
      const keep = new Set(games.map(g => g.url));
      for (const [url, r] of rows) if (!keep.has(url)) { r.li.remove(); rows.delete(url); }

      const at = new Map(); // day -> how many rows are placed so far
      let place = 0;
      for (const raw of games) {
        let r = rows.get(raw.url);
        if (!r) rows.set(raw.url, r = make(raw));
        let d = days.get(r.day);
        if (!d) { const h = el("h2"), ul = el("ul"); days.set(r.day, d = { sec: el("section", "", h, ul), h, ul }); }
        const i = at.get(r.day) || 0;
        if (i === 0) {
          if (list.children[place] !== d.sec) list.insertBefore(d.sec, list.children[place] || null);
          place++;
          const name = dayName(r.day);
          if (d.h.textContent !== name) d.h.textContent = name;
        }
        if (d.ul.children[i] !== r.li) d.ul.insertBefore(r.li, d.ul.children[i] || null);
        at.set(r.day, i + 1);

        const v = reviews.get(raw.url), t = v ? (v.short || v.accuracy === null ? "Too short" : `${v.accuracy}%`) : raw.url === busyUrl ? "Reviewing" : "";
        if (r.t !== t) {
          r.t = t; const big = t.endsWith("%");
          r.acc.replaceChildren(big ? el("b", "", t) : t, big ? el("span", "sub", " accuracy") : ""); r.acc.classList.toggle("sub", !big);
        }
        const w = Date.now() / 1000 - r.end < 43200 && dayName(r.day) === "Today" ? ago(r.end).toLowerCase() : clock(r.end);
        if (r.when.textContent !== w) r.when.textContent = w;
      }
      for (const [day, d] of days) if (!at.has(day)) { d.sec.remove(); days.delete(day); }
      show();
    },
  };
}

/* ---------- Progress ---------- */
function bars(rows) { // [label, value, text]
  const max = Math.max(...rows.map(r => r[1] || 0), 1e-9);
  return el("div", "bars", ...rows.map(([label, v, text]) => {
    const bar = el("i"); bar.style.setProperty("--w", `${100 * (v || 0) / max}%`); bar.setAttribute("aria-hidden", "true");
    const row = el("div", "", el("span", "", label), el("span", "num sub", text), bar);
    row.title = `${label}: ${text}`;
    return row;
  }));
}
const tile = (big, label, note) => el("div", "", el("b", "num", big), el("strong", "", label), note && el("span", "sub", note));
const card = (cls, title, ...kids) => el("section", "card " + cls, title && el("h2", "", title), ...kids);
const record = gs => ["win", "draw", "loss"].map(r => gs.filter(g => g.result === r).length);

export function mountProgress(host, { onPractice }) {
  const root = el("div", "pg");
  host.append(root);
  let sig = "", opened = false;

  function draw(reviews, total) {
    const games = reviews.filter(g => !g.short && g.accuracy !== null);
        if (!games.length) {
      return [el("section", "card focus", el("h1", "", "Nothing to show yet"),
        el("p", "", total ? "This fills in as your games are reviewed." : "Play a game on chess.com, then come back."))];
    }
    const ms = games.flatMap(g => g.mistakes), N = games.length;
    const kinds = {};
    for (const m of ms) { const k = kinds[m.kind] ??= { count: 0, lost: 0 }; k.count++; k.lost += m.drop; }
    const ranked = Object.entries(kinds).sort((a, b) => b[1].lost - a[1].lost);
    const out = [];

    // 1. The one thing to work on
    const trust = N < 10 ? `From ${n(N, "reviewed game")}. That's too few to be sure, so treat this as a first look.` : `From ${n(N, "reviewed game")}.`;
    if (ranked.length) {
      const [kind, k] = ranked[0], go = el("button", "primary", "Practice these");
      go.type = "button"; go.id = "practice-kind"; go.onclick = () => onPractice(kind);
      out.push(el("section", "card focus", el("span", "sub", "Work on this first"), el("h1", "", HABIT[kind][0]), el("p", "", HABIT[kind][1]), go,
        el("p", "sub", `${kind}: ${n(k.count, "time")}. ${trust}`)));
    } else out.push(el("section", "card focus", el("h1", "", "No big mistakes found"), el("p", "sub", trust)));

    // 2. Three numbers
    const [w, d, l] = record(games), blunders = ms.filter(m => m.drop >= BLUNDER).length;
    out.push(el("section", "card tiles",
      tile(`${w} of ${N}`, "Games won"),
      tile(`${Math.round(avg(games.map(g => g.accuracy)))}%`, "Accuracy", "Our estimate"),
      tile((blunders / N).toFixed(1), "Blunders a game")));

    // 3. What goes wrong
    if (ms.length) out.push(card("", "What goes wrong", bars(Object.entries(kinds).sort((a, b) => b[1].count - a[1].count).map(([k, v]) => [k, v.count, n(v.count, "time")]))));

    // Everything else stays folded away
    const cols = el("div", "cols"), sum = el("summary", "", "More detail"), det = el("details", "", sum, cols);
    sum.id = "more-detail"; det.open = opened; det.ontoggle = () => { opened = det.open; };
    out.push(det);
    const winning = games.filter(g => Math.max(...g.win.filter(x => x !== null)) >= 85), slipped = winning.filter(g => g.result !== "win").length;
    cols.append(card("", "Results", el("dl", "", el("dt", "", "Won–drew–lost"), el("dd", "num", `${w}–${d}–${l}`),
      el("dt", "", "Winning games that got away"), el("dd", "num", winning.length ? `${slipped} of ${winning.length}` : "None"))));

    if (ms.length) {
      const phases = ["Opening", "Middlegame", "Endgame"].map(p => {
        const moves = games.reduce((s, g) => s + (g.phases[p] || 0), 0), c = ms.filter(m => m.phase === p).length;
        return moves ? [p, 100 * c / moves, `${(100 * c / moves).toFixed(1)} (${c} in ${n(moves, "move")})`] : [p, 0, "No moves yet"];
      });
      cols.append(card("", "When it goes wrong", el("p", "sub", "Mistakes per 100 of your moves"), bars(phases)));
    }

    // Clock
    const clocked = games.filter(g => g.moves.some(m => m.clock !== null)), cm = clocked.flatMap(g => g.mistakes);
    if (cm.length) {
      const low = cm.filter(m => m.lowTime).length, fast = cm.filter(m => m.rushed).length, flagged = games.filter(g => g.result === "loss" && g.how === "timeout").length;
      cols.append(card("", "Clock habits", el("p", "sub", `From ${n(cm.length, "mistake")} in games with a clock`),
        el("dl", "", el("dt", "", "Made with under 10% of your time left"), el("dd", "num", String(low)), el("dt", "", "Played almost instantly"), el("dd", "num", String(fast)), el("dt", "", "Games lost on time"), el("dd", "num", String(flagged)))));
    }

    // Openings
    const op = card("", "Openings", el("p", "sub", "Won–drew–lost"));
    for (const [c, name] of [["w", "As White"], ["b", "As Black"]]) {
      const by = Map.groupBy ? Map.groupBy(games.filter(g => g.color === c), g => g.opening) : games.filter(g => g.color === c).reduce((m, g) => m.set(g.opening, [...(m.get(g.opening) || []), g]), new Map());
      if (!by.size) continue;
      const dl = el("dl");
      for (const [o, gs] of [...by].sort((a, b) => b[1].length - a[1].length).slice(0, 5)) dl.append(el("dt", "", o), el("dd", "num", record(gs).join("–")));
      op.append(el("h3", "", name), dl);
    }
    cols.append(op);

    // Lately, only with enough games on both sides
    if (N >= 20) {
      const now = games.slice(0, 10), then = games.slice(10), per = gs => gs.reduce((s, g) => s + g.mistakes.length, 0) / gs.length, acc = gs => Math.round(avg(gs.map(g => g.accuracy)));
      const row = (label, a, b) => [el("dt", "", label), el("dd", "num", `${a}, was ${b}`)];
      cols.append(card("", "Lately", el("p", "sub", `Your last 10 games against the ${then.length} before them`),
        el("dl", "", ...row("Mistakes per game", per(now).toFixed(1), per(then).toFixed(1)), ...row("Average accuracy", acc(now) + "%", acc(then) + "%"), ...row("Games won", Math.round(100 * record(now)[0] / 10) + "%", Math.round(100 * record(then)[0] / then.length) + "%"))));
    }
    return out;
  }
  return {
    set({ reviews = [], total = reviews.length }) {
      const s = total + "|" + reviews.map(r => r.url).join();
      if (s === sig) return;
      sig = s;
      const focused = root.contains(document.activeElement) && document.activeElement.id;
      root.replaceChildren(...draw(reviews, total));
      if (focused) document.getElementById(focused)?.focus();
    },
  };
}
