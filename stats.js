// The Games list and the Progress screen.
import { gameInfo, BLUNDER } from "./review.js";
import { message, act } from "./buddy.js";
import { HABITS, study, habit, progressOn, trends, portrait, common, often, askClaude } from "./coach.js";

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

        const v = reviews.get(raw.url), site = gameInfo(raw, user).siteAccuracy; // chess.com's own number when there is one
        const t = v ? (v.short || v.accuracy === null ? "Too short" : `${site ? Math.round(site.me) : v.accuracy}%`) : raw.url === busyUrl ? "Reviewing" : "";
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

export function mountProgress(host, { onPractice, onSee, onFocus }) {
  const root = el("div", "pg");
  host.append(root);
  let sig = "", opened = false, waved = false;
  // He waves the first time his bubble comes into view, clear of the tabs at the bottom.
  const hi = new IntersectionObserver(es => { if (!es.at(-1).isIntersecting) return; waved = true; hi.disconnect(); act(es.at(-1).target, "wave"); }, { threshold: .9, rootMargin: "0px 0px -72px" });

  function draw(reviews, total, focus) {
    const games = reviews.filter(g => !g.short && g.accuracy !== null);
    if (!games.length) {
      return [el("section", "card focus", el("h1", "", "Nothing to show yet"),
        el("p", "", total ? "This fills in as your games are reviewed." : "Play a game on chess.com, then come back."))];
    }
    const ms = games.flatMap(g => g.mistakes), N = games.length, st = study(reviews), out = [];
    const active = focus || (st.habits[0] && { key: st.habits[0].key, since: Infinity });
    const button = (text, cls, act) => { const b = el("button", cls, text); b.type = "button"; b.onclick = act; return b; };
    const examples = h => el("div", "egs", ...h.hits.slice(0, 3).map(({ m, r }) => {
      const b = button("", "", () => onSee(r.url, m.ply + 1));
      b.append(el("span", "", el("strong", "", `Move ${m.no}: ${m.san}`), el("span", "sub", `against ${r.opponent}, ${/^(Just|Yest)/.test(ago(r.end)) ? ago(r.end).toLowerCase() : ago(r.end)}`)), el("span", "sub num", `cost ${Math.round(m.drop)}%`), el("span", "", "›"));
      return b;
    }));

    // 1. The one habit to work on, and whether it's getting better
    if (active) {
      const h = habit(st, active.key), H = HABITS[active.key], p = progressOn(st, active), top = st.habits[0]?.key === active.key;
      const row = games.slice(0, 20).reverse(), dots = el("div", "dots", ...row.map(g => { const i = el("i", h.urls.has(g.url) ? "hit" : ""); if (g.end > active.since) i.classList.add("new"); return i; }));
      const hits = row.filter(g => h.urls.has(g.url)).length;
      dots.setAttribute("role", "img"); dots.setAttribute("aria-label", `It happened in ${hits} of your last ${row.length} games.`);
      const next = st.habits.find(x => x.key !== active.key && x.games > 1);
      const verdict = !p.now.n ? "Your next games will show whether it's working."
        : p.verdict === "better" ? `It's working. Since you started on this: ${often(p.now)}. Before: ${often(p.was)}.`
        : p.verdict === "worse" ? `It's happening more. Since you started on this: ${often(p.now)}. Before: ${often(p.was)}. Slow down and ask the question every move.`
        : `Since you started on this: ${often(p.now)}. Before: ${often(p.was)}.${p.verdict === "early" ? " Too early to call." : " About the same so far."}`;
      const go = button("Practice these", "primary", () => onPractice(active.key)); go.id = "practice-kind"; go.disabled = !h.hits.length;
      out.push(el("section", "card focus", el("span", "sub", "Your focus"), el("h1", "", H.title),
        el("p", "", `${H.name} came up in ${h.games} of your last ${n(N, "game")}${top && N > 1 && h.games > 1 ? " and has cost you more than any other habit" : ""}. ${common(h).join(" ")}`),
        el("div", "", el("p", "sub", "Ask yourself before every move"), el("p", "ask", H.ask)), el("p", "", H.how),
        el("div", "", dots, el("p", "sub", `Your last games, newest on the right. Filled means it happened.${p.now.n ? " Underlined games came after you started on this." : ""}`)),
        focus && el("p", "", verdict), N < 10 && el("p", "sub", `That's only ${n(N, "game")}, so treat this as a first look.`),
        el("div", "row", go, p.verdict === "better" && next && button(`Next up: ${HABITS[next.key].name.toLowerCase()}`, "", () => onFocus(next.key)))));
      if (h.hits.length) out.push(card("", "From your games", examples(h)));
    } else out.push(el("section", "card focus", el("h1", "", "No big mistakes found"), el("p", "sub", `From ${n(N, "reviewed game")}.`)));

    // What kind of player you are, in Clawdmate's words
    const facts = portrait(st), side = (good, title) => { const fs = facts.filter(f => f.good === good).slice(0, 3); return fs.length && el("div", "facts " + (good ? "up" : "down"), el("h3", "", title), ...fs.map(f => el("div", "", el("strong", "", f.title), el("p", "", f.text)))); };
    if (facts.length) out.push(message("happy", el("h2", "", "What I know about how you play"), side(true, "What you do well") || null, side(false, "What's holding you back") || null, el("p", "sub", `From your last ${n(N, "game")}. I update this after every game.`)));

    // 2. Three numbers
    const [w, d, l] = record(games), blunders = ms.filter(m => m.drop >= BLUNDER).length;
    out.push(el("section", "card tiles",
      tile(`${w} of ${N}`, "Games won"),
      tile(`${Math.round(avg(games.map(g => g.accuracy)))}%`, "Accuracy", "Our estimate"),
      tile((blunders / N).toFixed(1), "Blunders a game")));

    // 3. What's changing, and what already goes well
    const moved = trends(st), said = [];
    for (const t of [...moved.filter(t => t.change < 0).slice(0, 2), ...moved.filter(t => t.change > 0).slice(-2).reverse()])
      said.push([t.change < 0 ? "Getting better" : "Slipping", `${HABITS[t.key].name}: ${often(t.now)} lately, ${often(t.was)} before that.`, t.change < 0]);
    if (said.length) out.push(card("", "What's changing", el("ul", "said", ...said.map(([tag, text, good]) => el("li", good ? "up" : "down", el("strong", "", tag), el("span", "", text))))));

    // 4. Every habit, with its own examples
    if (st.habits.length) out.push(card("habits", "All your habits", ...st.habits.map(h => {
      const H = HABITS[h.key], bar = el("i"), d = el("details", "", el("summary", "", el("span", "", H.name), el("span", "num sub", `${h.games} of ${n(N, "game")}`), bar));
      bar.style.setProperty("--w", `${100 * h.games / N}%`); bar.setAttribute("aria-hidden", "true");
      d.ontoggle = () => { if (!d.open || d.children.length > 1) return; d.append(el("div", "stack", el("p", "ask", H.ask), el("p", "", H.how), examples(h),
        el("div", "row", button("Practice these", "", () => onPractice(h.key)), h.key !== active.key && button("Make this my focus", "", () => onFocus(h.key))))); };
      return d;
    })));
    if (st.habits.length) {
      const a = el("a", "btn", "Ask Claude to coach me on this"); a.target = "_blank"; a.rel = "noopener"; a.href = "https://claude.ai/new?q=" + encodeURIComponent(askClaude(st, active));
      out.push(el("div", "row", a));
    }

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
    set({ reviews = [], total = reviews.length, focus = null }) {
      const s = total + "|" + focus?.key + focus?.since + "|" + reviews.map(r => r.url).join();
      if (s === sig) return;
      sig = s;
      const focused = root.contains(document.activeElement) && document.activeElement.id;
      hi.disconnect(); root.replaceChildren(...draw(reviews, total, focus));
      const bud = !waved && root.querySelector(".bud"); if (bud) hi.observe(bud);
      if (focused) document.getElementById(focused)?.focus();
    },
  };
}
