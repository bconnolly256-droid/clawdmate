// The home screen: Clawdmate tells you what changed, your main mistakes, and what he has learned about how you play.
import { gameInfo } from "./review.js";
import { message, setMood, act } from "./buddy.js";
import { HABITS, study, habit, progressOn, often, common, takeaway } from "./coach.js";
import { due } from "./practice.js";
import { ago, tuck } from "./stats.js";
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
  const mainBox = el("section", "h-main"), gameBox = el("section", "h-game"), knowBox = el("section"), goingBox = el("section"), restBox = el("section"), styleBox = el("section"), pastBox = el("section");
  const root = el("div", "home", el("div", "h-now", bubble, mainBox),
    el("div", "h-you", gameBox, el("div", "h-know", knowBox, goingBox, restBox, styleBox, pastBox, button("all", "h-all", () => onProgress(), "See all the details"))));
  const shown = new Map(), open = new Set(); // part -> what it shows now; rows that are folded open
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
  // Opening a row changes the page itself, so it's no reason to redraw that part later.
  root.addEventListener("toggle", e => { const box = e.target.closest("section"); if (shown.has(box)) shown.set(box, box.innerHTML); }, true);
  // Nothing moves while a finger is down, or in the moment after it lifts.
  root.addEventListener("pointerdown", () => { held = down = true; clearTimeout(timer); });
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => { if (down) { down = false; clearTimeout(timer); timer = setTimeout(() => { held = false; if (waiting) draw(); }, 400); } });

  // One reaction per piece of news, once he's really on screen. On later visits he just waves hello.
  let cue = "";
  const seen = new IntersectionObserver(es => { if (es.at(-1).isIntersecting) { seen.disconnect(); act(guy, cue); } }, { threshold: .9 });
  function react(id, mood, name) { setMood(guy, mood); if (told === id) return; told = id; cue = local.get(TOLD) === id ? "wave" : name; if (id.includes("/")) local.set(TOLD, id); seen.disconnect(); seen.observe(guy); }

  /* ---------- what he has to say ---------- */
  // Returns what's left to say about the latest game.
  function talk({ user, games, reviews, memory, focus, working }, st) {
    const r = reviews[0], news = memory && latest(memory, focus);
    if (!r && !news && working) {
      const bar = el("div", "bar", el("i")), { done, total } = working;
      bar.firstElementChild.style.width = `${100 * done / (total || 1)}%`;
      for (const [k, v] of [["role", "progressbar"], ["aria-label", "Games reviewed"], ["aria-valuenow", done], ["aria-valuemax", total]]) bar.setAttribute(k, v);
      react("hello", "think", "wave");
      fill(knowBox); return fill(say, el("h1", "", "Let me get to know your chess"), el("p", "", "I'm going through your latest games to see how you play. I'll tell you what I notice after the first one."), bar, el("p", "sub num", `${done} of ${n(total, "game")} done`));
    }
    if (!r && !news) {
      react("none", games.length ? "oops" : "happy", games.length ? "shake" : "wave");
      fill(knowBox);
      return games.length ? fill(say, el("h1", "", "I couldn't go over your games"), el("p", "", "That's on me, not on you. Open your latest game below and I'll try again."))
        : fill(say, el("h1", "", "Play a game and I'll watch"), el("p", "", "Once you've finished one on chess.com, come back and I'll tell you what I saw."));
    }
    const t = news || (l => ({ url: r.url, title: l.title, text: l.body, changes: [] }))(takeaway(st, r, focus));
    const count = tone => t.changes.filter(c => c.tone === tone).length, up = count("good"), game = games.find(g => g.url === t.url), g = game && gameInfo(game, user), won = g?.result === "win", good = up > count("bad") || up === count("bad") && won;
    react(t.url, good ? "happy" : "calm", up && won ? "cheer" : good ? "hop" : "nod");
    // What he noticed comes first. How the game went is said once: with the latest game below, when that's the one he means.
    const below = t.changes.length > 0 && game && game === games[0];
    fill(say, el("h1", "", t.title), g && game !== games[0] && el("p", "sub", `About your game against ${g.opponent}`), !below && el("p", "", t.text),
      t.changes.length > 0 && el("ul", "h-news", ...t.changes.slice(0, 3).map(c => el("li", c.tone, c.text))));
    // Always one line, so nothing below jumps when the last review is in.
    fill(knowBox, el("h2", "", "What I know about you"), el("p", "sub num", working ? `Going over your games: ${working.done} of ${working.total}` : `I've studied ${n(memory?.games?.length || st.games.length || 1, "game")} of yours`));
    return below ? t.text : "";
  }

  /* ---------- your main mistakes: the one you're working on, with the details and two more folded up ---------- */
  // The same shape as mistakes(memory), read off the reviews: for a focus that no longer ranks, or before there's a memory.
  const fromReviews = (st, h) => ({ key: h.key, games: h.games, of: st.games.length, trend: null, pattern: common(h).join(" "), examples: h.hits.slice(0, 3).map(({ m, r }) => ({ url: r.url, end: r.end, ply: m.ply, no: m.no, san: m.san, opponent: r.opponent })) });
  // Returns true when practicing is the next thing to do.
  function main({ games, reviews, memory, focus, today, working }, st) {
    const none = () => { fill(goingBox); fill(restBox); return false; };
    const N = st.games.length;
    let list = memory ? mistakes(memory) : [];
    if (!list.length && !focus && working && N && N < MIN) {
      fill(mainBox, el("h2", "", "Your main mistakes"), el("p", "sub", `I need to see ${MIN} games before I can tell a habit from a one-off. I'll list what keeps costing you here.`));
      return none();
    }
    if (!list.length) list = st.habits.filter(h => N < MIN || h.games > 1).map(h => fromReviews(st, h));
    const key = focus?.key ?? list[0]?.key; if (!key || !N && !list.length) { fill(mainBox); return none(); }
    const ranked = list.find(m => m.key === key), top = ranked || fromReviews(st, habit(st, key)), rest = list.filter(m => m !== top).slice(0, 2);
    const can = new Set(reviews.map(r => r.url).filter(u => games.some(g => g.url === u))); // only these can be opened
    // Two real moves, from different games when there are any.
    const moves = m => { const all = [m.last, ...m.examples].filter(x => x && can.has(x.url)), again = x => all.find(y => y.url === x.url) !== x, xs = all.sort((a, b) => again(a) - again(b)).slice(0, 2); return xs.length > 0 && el("div", "h-egs", ...xs.map(x => button(`${m.key} ${x.url} ${x.ply}`, "", () => onSee(x.url, x.ply + 1),
      el("strong", "", `Move ${x.no}: ${x.san}`), el("span", "sub", `against ${x.opponent}`)))); };
    const H = HABITS[key], h = habit(st, key), p = progressOn(st, focus || { key, since: Infinity }), row = st.games.slice(0, LAST).reverse(), hit = row.filter(g => h.urls.has(g.url)).length;
    const squares = el("div", "dots", ...row.map(g => el("i", h.urls.has(g.url) ? "hit" : ""))); squares.setAttribute("aria-hidden", "true");
    const lately = N < FEW ? "" : hit ? `In ${hit} of your last ${row.length} games` : `Not in your last ${row.length} games`;
    const going = N < MIN ? `I've only seen ${n(N, "game")}, so treat this as a first look.` : !focus || !h.hits.length ? ""
      : !p.now.n ? "Your next games will show whether it's working."
      : `Since you started on this: ${often(p.now)}.${p.was.n ? ` Before: ${often(p.was)}.` : ""}${p.verdict === "early" ? " Too early to call." : ""}`;
    const ready = due(h.hits.map(x => x.m)).length, { done, goal } = today, finished = done >= goal, next = ready > 0 && !finished;
    const status = finished ? "Today's set is done" : ready ? `${done} of ${goal} done today` : h.hits.length ? "You've solved these for now. They'll come back in a few days." : working ? "Ready to practice once I've gone over these games." : "Nothing to practice here. That's a good sign.";
    const verdict = focus && N >= MIN && h.hits.length && p.now.n && { better: "It's working.", worse: "It's happening more." }[p.verdict], first = top === list[0];
    fill(mainBox, el("h2", "", focus ? "Your focus" + (first ? " and main mistake" : ranked ? ", one of your main mistakes" : "") : N < MIN ? "What cost you most so far" : "Your main mistake"),
      el("div", "h-trait", el("h3", "", H.name), !focus && tag(top.trend)),
      el("p", "sub", "Before every move, ask yourself"), el("p", "ask", H.ask),
      el("div", "h-go", ready > 0 && button("practice", next ? "primary" : "", () => onPractice(key), finished ? "Keep practicing" : "Practice this"), el("p", "sub num", status)));
    const more = [N >= FEW && el("div", "", squares, el("p", "sub", "Newest on the right")), going && el("p", "", going), top.pattern && el("p", "", top.pattern), moves(top)].filter(Boolean);
    fill(goingBox, more.length > 0 && tuck(open, "going", focus ? "How your focus is going" : `More about ${H.name.toLowerCase()}`, lately ? lately + (verdict ? `. ${verdict}` : "") : N ? `A first look, from ${n(N, "game")}` : "", ...more));
    // The names show while it's closed.
    fill(restBox, rest.length > 0 && tuck(open, "rest", ranked ? "Your other main mistakes" : "Your main mistakes", rest.map((m, i) => i ? HABITS[m.key].name.toLowerCase() : HABITS[m.key].name).join(", "), ...rest.map(m => {
      const O = HABITS[m.key];
      return el("div", "h-other", el("div", "", el("h4", "", O.name), el("p", "sub num", `In ${m.games} of ${n(m.of, "game")} `, tag(m.trend))), m.pattern && el("p", "", m.pattern), el("p", "ask", O.ask), moves(m),
        habit(st, m.key).hits.length > 0 && el("div", "row", button("practice " + m.key, "", () => onPractice(m.key), "Practice this")));
    })));
    return next;
  }

  /* ---------- the latest game ---------- */
  function last({ user, games, reviews, working }, busy, story) {
    if (!games.length) return fill(gameBox);
    const g = gameInfo(games[0], user), r = reviews.find(x => x.url === g.url), failed = !r && !working;
    const how = text => g.how ? `By ${g.how}${text}, ${when(g.end)}.` : `${ago(g.end)}${text}.`, go = button(g.url, r && !busy ? "primary" : "", () => onReview(g.url), r ? "Go through it" : failed ? "Try again" : "Open it");
    // His story starts with the result and the color, which are said here already. What's left is how the number of mistakes compares.
    if (story && r) return fill(gameBox, el("div", "", el("h2", "", went(g)), el("p", "sub", how(` with ${g.color === "w" ? "White" : "Black"}`))), go,
      el("p", "sub", `${r.mistakes.length ? n(r.mistakes.length, "real mistake") + " to learn from" : "No real mistakes"}. ${story.replace(/^[^.]*\.\s*/, "")}`));
    const note = r ? (r.short ? "Too short to learn much from." : r.mistakes.length ? `${n(r.mistakes.length, "moment")} to learn from.` : "No big mistakes.") : failed ? "I couldn't go over this one." : "I haven't finished this one yet.";
    fill(gameBox, el("div", "", el("h2", "", went(g)), el("p", "sub", `${how("")} ${note}`)), go);
  }

  /* ---------- how you play, and what he remembers ---------- */
  function you({ memory }) {
    // Main mistakes are traits too, but they have their own place above.
    const s = memory?.games?.length >= 5 ? style(memory) : null, traits = s ? [s.traits.find(t => t.good), s.traits.find(t => !t.good && !HABITS[t.id])].filter(Boolean) : [];
    if (!s?.line && !traits.length) return fill(styleBox);
    fill(styleBox, tuck(open, "style", "How you play", traits.map(t => t.title + ".").join(" "), s.line && el("p", "", s.line), ...traits.map(t => el("div", "", el("p", "h-trait", el("strong", "", t.title), tag(t.change)), el("p", "", t.text)))));
  }
  function past({ games, memory, focus }) {
    const all = memory ? journal(memory, focus).slice(0, 3) : [], known = new Set(games.map(g => g.url)); if (!all.length) return fill(pastBox);
    fill(pastBox, tuck(open, "past", "What I remember", all[0].text.split(/(?<=\.) /)[0], el("ul", "h-past", ...all.map(x => {
      const kids = [el("span", "h-mark " + x.tone), el("span", "", x.text, el("span", "sub", ago(x.end)))];
      // A game too old to be loaded can't be opened, but what he learned from it still counts.
      return el("li", "", known.has(x.url) ? button(x.url + x.text, "", () => onReview(x.url), ...kids, arrow()) : el("div", "", ...kids));
    }))));
  }

  function draw() {
    waiting = false;
    const st = study(state.reviews);
    const story = talk(state, st) || ""; last(state, main(state, st), story); you(state); past(state);
  }
  return {
    set(next) {
      state = { games: [], reviews: [], memory: null, focus: null, working: null, ...next, today: next.today || { done: 0, goal: 6 } };
      if (held) waiting = true; else draw();
    },
  };
}
