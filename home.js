// The home screen: Clawdmate tells you what changed, your main mistakes, and what he has learned about how you play.
import { gameInfo } from "./review.js";
import { message, setMood, act } from "./buddy.js";
import { HABITS, study, habit, progressOn, often, common, takeaway } from "./coach.js";
import { due } from "./practice.js";
import { ago } from "./stats.js";
import { local } from "./store.js";
import { style, latest, journal, mistakes } from "./memory.js";

export const TOLD = "chess-coach:told"; // the game he last reacted to
const LAST = 12, FEW = 5, MIN = 8; // most and fewest games in the row of squares; games it takes before a mistake counts as a pattern
const n = (x, one, many = one + "s") => `${x} ${x === 1 ? one : many}`;
const CHANGE = { better: ["Getting better", "good"], worse: ["Getting worse", "bad"], new: ["New", "note"] };
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false && k !== ""));
  return e;
}
// key tells buttons apart when a part is redrawn, so the keyboard stays where it was.
function button(key, cls, press, ...kids) {
  const b = el("button", cls, ...kids); b.type = "button"; b.dataset.k = key; b.onclick = press;
  return b;
}
const tag = change => CHANGE[change] && el("span", "h-tag " + CHANGE[change][1], CHANGE[change][0]);
const arrow = () => { const a = el("span", "", "›"); a.setAttribute("aria-hidden", "true"); return a; };
const when = end => { const t = ago(end); return /^(Just|Yest)/.test(t) ? t.toLowerCase() : t; };
const went = g => `${{ win: "You beat", loss: "You lost to", draw: "You drew with" }[g.result]} ${g.opponent}`;

export function mountHome(host, { onReview, onSee, onPractice, onProgress }) {
  const bubble = message("calm"), guy = bubble.firstElementChild, say = bubble.lastElementChild;
  const mainBox = el("section", "h-main"), gameBox = el("section", "h-game"), styleBox = el("section", "h-style"), pastBox = el("section", "h-past");
  const root = el("div", "home", el("div", "h-now", bubble, mainBox),
    el("div", "h-you", gameBox, styleBox, pastBox, button("all", "h-all", () => onProgress(), "See all the details")));
  const shown = new Map(), open = new Set(); // part -> what it shows now; mistakes that are folded open
  let state = null, told = null, held = false, down = false, timer = 0, waiting = false;
  host.append(root);

  // Each part is redrawn on its own, and only when it would look different.
  function fill(box, ...kids) {
    const next = el("div", "", ...kids), html = next.innerHTML;
    if (shown.get(box) === html) return;
    shown.set(box, html);
    const key = box.contains(document.activeElement) && document.activeElement.dataset.k;
    box.hidden = !html; box.replaceChildren(...next.childNodes);
    if (key) [...box.querySelectorAll("[data-k]")].find(b => b.dataset.k === key)?.focus({ preventScroll: true });
  }
  // Nothing moves while a finger is down, or in the moment after it lifts.
  root.addEventListener("pointerdown", () => { held = down = true; clearTimeout(timer); });
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { if (down) { down = false; clearTimeout(timer); timer = setTimeout(() => { held = false; if (waiting) draw(); }, 400); } });

  // One reaction per piece of news, once he's really on screen. On later visits he just waves hello.
  let cue = "";
  const seen = new IntersectionObserver(es => { if (es.at(-1).isIntersecting) { seen.disconnect(); act(guy, cue); } }, { threshold: .9 });
  function react(id, mood, name) { setMood(guy, mood); if (told === id) return; told = id; cue = local.get(TOLD) === id ? "wave" : name; if (id.includes("/")) local.set(TOLD, id); seen.disconnect(); seen.observe(guy); }

  /* ---------- what he has to say ---------- */
  function talk({ user, games, reviews, memory, focus, working }, st) {
    const r = reviews[0], news = memory && latest(memory, focus);
    if (!r && !news && working) {
      const bar = el("div", "bar", el("i")), { done, total } = working;
      bar.firstElementChild.style.width = `${100 * done / (total || 1)}%`;
      for (const [k, v] of [["role", "progressbar"], ["aria-label", "Games reviewed"], ["aria-valuenow", done], ["aria-valuemax", total]]) bar.setAttribute(k, v);
      react("hello", "think", "wave");
      return fill(say, el("h1", "", "Let me get to know your chess"), el("p", "", "I'm going through your latest games to see how you play. I'll tell you what I notice after the first one."), bar, el("p", "sub num", `${done} of ${n(total, "game")} done`));
    }
    if (!r && !news) {
      react("none", games.length ? "oops" : "happy", games.length ? "shake" : "wave");
      return games.length ? fill(say, el("h1", "", "I couldn't go over your games"), el("p", "", "That's on me, not on you. Open your latest game below and I'll try again."))
        : fill(say, el("h1", "", "Play a game and I'll watch"), el("p", "", "Once you've finished one on chess.com, come back and I'll tell you what I saw."));
    }
    const t = news || (l => ({ url: r.url, title: l.title, text: l.body, changes: [] }))(takeaway(st, r, focus));
    const count = tone => t.changes.filter(c => c.tone === tone).length, up = count("good"), game = games.find(g => g.url === t.url), g = game && gameInfo(game, user), won = g?.result === "win", good = up > count("bad") || up === count("bad") && won;
    react(t.url, good ? "happy" : "calm", up && won ? "cheer" : good ? "hop" : "nod");
    fill(say, el("h1", "", t.title), g && game !== games[0] && el("p", "sub", `About your game against ${g.opponent}`), el("p", "", t.text),
      t.changes.length > 0 && el("ul", "h-news", ...t.changes.slice(0, 3).map(c => el("li", c.tone, c.text))),
      // Always one line, so nothing below jumps when the last review is in.
      el("p", "sub num", working ? `Going over your games: ${working.done} of ${working.total}` : `I've studied ${n(memory?.games?.length || st.games.length || 1, "game")} of yours`));
  }

  /* ---------- your main mistakes: the one you're working on in full, two more folded up ---------- */
  // The same shape as mistakes(memory), read off the reviews: for a focus that no longer ranks, or before there's a memory.
  const fromReviews = (st, h) => ({ key: h.key, games: h.games, of: st.games.length, trend: null, pattern: common(h).join(" "), examples: h.hits.slice(0, 3).map(({ m, r }) => ({ url: r.url, end: r.end, ply: m.ply, no: m.no, san: m.san, opponent: r.opponent })) });
  // Returns true when practicing is the next thing to do.
  function main({ games, reviews, memory, focus, today, working }, st) {
    const N = st.games.length;
    let list = memory ? mistakes(memory) : [];
    if (!list.length && !focus && working && N && N < MIN) {
      fill(mainBox, el("h2", "", "Your main mistakes"), el("p", "sub", `I need to see ${MIN} games before I can tell a habit from a one-off. I'll list what keeps costing you here.`));
      return false;
    }
    if (!list.length) list = st.habits.filter(h => N < MIN || h.games > 1).map(h => fromReviews(st, h));
    const key = focus?.key ?? list[0]?.key; if (!key || !N && !list.length) { fill(mainBox); return false; }
    const ranked = list.find(m => m.key === key), top = ranked || fromReviews(st, habit(st, key)), rest = list.filter(m => m !== top).slice(0, 2);
    const can = new Set(reviews.map(r => r.url).filter(u => games.some(g => g.url === u))); // only these can be opened
    // Two real moves, from different games when there are any.
    const moves = m => { const all = [m.last, ...m.examples].filter(x => x && can.has(x.url)), again = x => all.find(y => y.url === x.url) !== x, xs = all.sort((a, b) => again(a) - again(b)).slice(0, 2); return xs.length > 0 && el("div", "h-egs", ...xs.map(x => button(`${m.key} ${x.url} ${x.ply}`, "", () => onSee(x.url, x.ply + 1),
      el("strong", "", `Move ${x.no}: ${x.san}`), el("span", "sub", `against ${x.opponent}`)))); };
    const H = HABITS[key], h = habit(st, key), p = progressOn(st, focus || { key, since: Infinity }), row = st.games.slice(0, LAST).reverse(), hit = row.filter(g => h.urls.has(g.url)).length;
    const squares = el("div", "dots", ...row.map(g => el("i", h.urls.has(g.url) ? "hit" : ""))); squares.setAttribute("aria-hidden", "true");
    const lately = N < FEW ? "" : hit ? `It came up in ${hit} of your last ${row.length} games, newest on the right. ` : `It didn't come up in your last ${row.length} games. `;
    const going = N < MIN ? `I've only seen ${n(N, "game")}, so treat this as a first look.` : !focus || !h.hits.length ? ""
      : !p.now.n ? "Your next games will show whether it's working."
      : `${{ better: "It's working. ", worse: "It's happening more. " }[p.verdict] || ""}Since you started on this: ${often(p.now)}.${p.was.n ? ` Before: ${often(p.was)}.` : ""}${p.verdict === "early" ? " Too early to call." : ""}`;
    const ready = due(h.hits.map(x => x.m)).length, { done, goal } = today, finished = done >= goal, next = ready > 0 && !finished;
    const status = finished ? "Today's set is done" : ready ? `${done} of ${goal} done today` : h.hits.length ? "You've solved these for now. They'll come back in a few days." : working ? "Ready to practice once I've gone over these games." : "Nothing to practice here. That's a good sign.";
    fill(mainBox, el("h2", "", !ranked ? "Your focus" : !focus && N < MIN ? "What cost you most so far" : "Your main mistakes"),
      el("div", "h-top", el("div", "h-trait", el("h3", "", H.name), focus ? ranked && el("span", "h-tag note", "Your focus") : tag(top.trend)), top.pattern && el("p", "", top.pattern),
        el("div", "", el("p", "sub", "Before every move, ask yourself"), el("p", "ask", H.ask)),
        el("div", "h-go", ready > 0 && button("practice", next ? "primary" : "", () => onPractice(key), finished ? "Keep practicing" : "Practice this"), el("p", "sub num", status)),
        N > 0 && el("div", "", N >= FEW && squares, el("p", "sub", lately + going)),
        moves(top)),
      rest.length > 0 && el("h2", "", ranked ? "Also costing you" : "Your main mistakes"), ...rest.map(m => {
        const O = HABITS[m.key], sum = el("summary", "", el("span", "", O.name, el("span", "sub num", `In ${m.games} of ${n(m.of, "game")}`, " ", tag(m.trend) || ""))), d = el("details", "", sum,
          el("div", "stack", m.pattern && el("p", "", m.pattern), el("p", "ask", O.ask), moves(m), habit(st, m.key).hits.length > 0 && el("div", "row", button("practice " + m.key, "", () => onPractice(m.key), "Practice this"))));
        sum.dataset.k = m.key; d.ontoggle = () => { open[d.open ? "add" : "delete"](m.key); }; d.open = open.has(m.key);
        return d;
      }));
    return next;
  }

  /* ---------- the latest game ---------- */
  function last({ user, games, reviews, working }, busy) {
    if (!games.length) return fill(gameBox);
    const g = gameInfo(games[0], user), r = reviews.find(x => x.url === g.url), failed = !r && !working;
    const note = r ? (r.short ? "Too short to learn much from." : r.mistakes.length ? `${n(r.mistakes.length, "moment")} to learn from.` : "No big mistakes.") : failed ? "I couldn't go over this one." : "I haven't finished this one yet.";
    fill(gameBox, el("div", "", el("h2", "", went(g)), el("p", "sub", `${g.how ? `By ${g.how}, ${when(g.end)}` : ago(g.end)}. ${note}`)),
      button(g.url, r && !busy ? "primary" : "", () => onReview(g.url), r ? "Go through it" : failed ? "Try again" : "Open it"));
  }

  /* ---------- how you play, and what he remembers ---------- */
  function you({ memory }) {
    // Main mistakes are traits too, but they have their own place above.
    const s = memory?.games?.length >= 5 ? style(memory) : null, traits = s ? [s.traits.find(t => t.good), s.traits.find(t => !t.good && !HABITS[t.id])].filter(Boolean) : [];
    if (!s?.line && !traits.length) return fill(styleBox);
    fill(styleBox, el("h2", "", "How you play"), s.line && el("p", "", s.line), ...traits.map(t => el("div", "", el("p", "h-trait", el("strong", "", t.title), tag(t.change)), el("p", "sub", t.text))));
  }
  function past({ games, memory, focus }) {
    const all = memory ? journal(memory, focus).slice(0, 3) : [], known = new Set(games.map(g => g.url)); if (!all.length) return fill(pastBox);
    fill(pastBox, el("h2", "", "What I remember"), el("ul", "", ...all.map(x => {
      const kids = [el("span", "h-mark " + x.tone), el("span", "", x.text, el("span", "sub", ago(x.end)))];
      // A game too old to be loaded can't be opened, but what he learned from it still counts.
      return el("li", "", known.has(x.url) ? button(x.url + x.text, "", () => onReview(x.url), ...kids, arrow()) : el("div", "", ...kids));
    })));
  }

  function draw() {
    waiting = false;
    const st = study(state.reviews);
    talk(state, st); last(state, main(state, st)); you(state); past(state);
  }
  return {
    set(next) {
      state = { games: [], reviews: [], memory: null, focus: null, working: null, ...next, today: next.today || { done: 0, goal: 6 } };
      if (held) waiting = true; else draw();
    },
  };
}
