// Clawdmate: the little chess critter who talks you through your games.
import { soundOn, setSound } from "./sound.js";
export const BUDDY = "Clawdmate";

// He moves like a sprite sheet: every part of him steps by whole pixels of his 16x13 grid, one token per frame.
// "2" is 2 down, "1,-2" is 1 right and 2 up, "." is hidden. A part holds its last token.
const SHUT = "M4 7h2v1H4zM10 7h2v1h-2z", CARET = "M4 7h1v1H4zM5 6h1v1H5zM6 7h1v1H6zM9 7h1v1H9zM10 6h1v1h-1zM11 7h1v1h-1z";
const EYES = {
  happy: CARET,
  calm: "M5 6h1v2H5zM10 6h1v2h-1z",
  wow: "M4 5h2v3H4zM10 5h2v3h-2zM7 9h2v1H7z",
  sly: "M4 6h3v1H4zM6 7h1v1H6zM9 6h3v1H9zM11 7h1v1h-1z",
  oops: "M4 5h1v1H4zM5 6h1v1H5zM4 7h1v1H4zM11 5h1v1h-1zM10 6h1v1h-1zM11 7h1v1h-1zM7 9h2v1H7z",
  think: "M5 5h1v2H5zM10 5h1v2h-1z",
  sleepy: "M3 6h1v1H3zM4 7h2v1H4zM6 6h1v1H6zM9 6h1v1H9zM10 7h2v1h-2zM12 6h1v1h-1z",
};
const GRIN = "M4 6h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM9 6h1v1H9zM10 5h1v1h-1zM11 6h1v1h-1zM7 8h2v2H7z", PEEK = "M3 6h1v1H3zM4 7h2v1H4zM6 6h1v1H6zM10 6h1v2h-1z";
// What each mood does while idle, one frame per beat. The first frame is also the pose he holds still in.
const BREATH = "0 0 0 1 1 1";
const IDLE = {
  happy: { up: "0 0 1 1", al: "-1 -1 0 0", ar: "-1 -1 0 0" },
  calm: { up: BREATH },
  wow: { up: BREATH, crown: "0 -1 0 0 0 0", s1: "0 0 . 0", s2: "0 . 0 0" },
  sly: { up: BREATH, ar: "-3", hr: "-1 -1 1,-1 -1 -1 -1" },
  oops: { up: BREATH, crown: "1,0", c3: "1", sw: "0 0 1 2 . ." },
  think: { up: BREATH, d2: "0 0 . 0", d3: "0 0 . ." },
  sleepy: { up: "1 1 1 0 0 0", crown: "0,1", z1: "0 0 0,-1 . . 0", z2: "0 0,-1 . . . ." },
};
// [ms per frame, the face he makes, parts]. Crouch first, then the move, and the crown always arrives a little late.
const ACTS = {
  hop: [65, "", { up: "1 1 -1 0 0 0 1 1 0", rig: "0 0 -2 -3 -3 -2 0", crown: "0 0 0 0 -1 -2 -2 0 0", al: "0 1 1 -1 -2 -2 -1 1 0", ar: "0 1 1 -1 -2 -2 -1 1 0" }],
  cheer: [70, GRIN, { up: "1 1 -1 0 0 0 1 1 0 0 0 0 1 1 0 0 0", rig: "0 0 -2 -3 -3 -2 0", crown: "0 0 0 -1 -3 -4 -6 -6 -6 -5 -4 -2 0 0 -1 0",
    al: "1 1 -2 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -2 0", ar: "1 1 -2 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -2 0",
    hl: "0 0 0 -1 -1 -1 0 0 -1 -1 0 0 -1 -1 -1 0", hr: "0 0 0 -1 -1 -1 0 0 -1 -1 0 0 -1 -1 -1 0",
    s1: ". . . . -2,0 -2,-1 -3,-1 . . -2,1 -3,0 . .", s2: ". . . . . 2,0 2,-1 3,-1 . . 2,1 3,0 ." }],
  dance: [85, CARET, { rig: "0 -1,0 -1,0 0,-1 1,0 1,0 0,-1 -1,0 -1,0 0,-1 1,0 1,0 0,-1 -1,0 -1,0 0,-1 1,0 1,0 0", up: "1 1 0 0 1 0 0 1 0 0 1 0 0 1 0 0 1 0 1 0",
    al: "0 -2 -3 -1 1 1 -1 -2 -3 -1 1 1 -1 -2 -3 -1 1 1 0", ar: "0 1 1 -1 -2 -3 -1 1 1 -1 -2 -3 -1 1 1 -1 -2 -3 0", crown: "0 1,0 0 0 -1,0 0 0 1,0 0 0 -1,0 0 0 1,0 0 0 -1,0 0 0",
    l4: "0 -1 -1 0 0 0 0 -1 -1 0 0 0 0 -1 -1 0", l1: "0 0 0 0 -1 -1 0 0 0 0 -1 -1 0 0 0 0 -1 -1 0" }],
  wave: [75, CARET, { up: "1 1 0 0 0 0 0 0 0 0 0 0 0 0 1 0", ar: "1 1 -2 -3 -3 -3 -3 -3 -3 -3 -3 -3 -3 -2 0", hr: "0 0 0 -1 -1 1,-1 1,0 1,-1 -1 1,-1 1,0 1,-1 -1 0", crown: "0 0 0 -1 0" }],
  nod: [75, "", { up: "0 -1 1 1 0 0 1 1 0", eyes: "0 -1 1 1 0 0 1 1 0", crown: "0 0 -1 0 0 1 -1 0 0" }],
  shake: [65, "", { eyes: "-1,0 -1,0 -1,0 1,0 1,0 1,0 -1,0 -1,0 1,0 1,0 0", up: "0 -1,0 -1,0 0 1,0 1,0 0 -1,0 0 1,0 0", crown: "0 1,0 0 -1,0 -1,0 0 1,0 1,0 -1,0 -1,0 0" }],
  wince: [70, EYES.oops, { up: "-1 1 1 1 1 1 1 1 1 1 0 0", rig: "0 -1,0 -1,0 0 -1,0 0 -1,0 0 0", al: "0 -2 -2 -2 -2 -2 -2 -2 -2 -1 0", ar: "0 -2 -2 -2 -2 -2 -2 -2 -2 -1 0",
    crown: "0 0,-2 1,-1 1,0 1,0 1,0 1,0 1,0 1,0 1,-1 0", c3: "0 0 0 1 1 1 1 1 1 0", sw: ". . 0,-1 1,-1 1,0 1,1 1,2 ." }],
};
// Small things he does when nobody asks.
const BLINK = [65, SHUT, { open: ". ." }], BLINKS = [65, SHUT, { alt: "0 0 . . 0 0", open: ". . 0 0 . ." }];
const FIDGETS = [
  [110, "", { eyes: "-1,0 -1,0 -1,0 -1,0 -1,0 0 1,0 1,0 1,0 1,0 1,0 0" }],
  [90, "", { l4: "-1 0 -1 0 0 0 0 -1 0 -1 0" }],
  [90, "", { ar: "-1 -3 -3 -3 -3 -3 -3 -2 0", hr: "0 0 -1 -1,-1 -1,-1 -1,-1 -1 0", crown: "0 0 0 1,0 0 1,0 0,-1 0", eyes: "0 0 -1 -1 -1 -1 -1 0" }],
];
const DOZE = [1000, PEEK, {}];

const P = (name, fill, d) => `<path data-p="${name}" fill="${fill}" d="${d}"/>`, G = (name, ...kids) => `<g data-p="${name}">${kids.join("")}</g>`;
const SKIN = "#d97757", GOLD = "#f0c33c", INK = "#1a1b1d", SWEAT = "#6db7e8", GREY = "#8a8f96";
const Z = (x, y) => `M${x} ${y}h4v1h-1v1h-1v1h2v1h-4v-1h1v-1h1v-1h-2z`;
// Neighbours overlap by a pixel, so he can stretch and no gap shows between parts while they move. Arms go up 3 at most, hands 1 more.
const SVG = `<svg viewBox="0 0 16 13" shape-rendering="crispEdges" role="img" aria-label="${BUDDY}">` + G("rig",
  ...[3, 5, 10, 12].map((x, i) => P("l" + (i + 1), SKIN, `M${x} 9h1v4h-1z`)),
  G("up", G("al", `<path fill="${SKIN}" d="M1 7h2v2H1z"/>`, P("hl", SKIN, "M0 7h2v1h1v1H0z")), G("ar", `<path fill="${SKIN}" d="M13 7h3v1h-1v1h-2z"/>`, P("hr", SKIN, "M14 7h2v2h-3v-1h1z")), `<path fill="${SKIN}" d="M2 4h12v7H2z"/>`,
    G("crown", P("c1", GOLD, "M5 1h1v1h1v2H5z"), P("c2", GOLD, "M7 0h2v3h1v1H7z"), P("c3", GOLD, "M10 1h1v3H9V2h1z")),
    G("look", G("eyes", P("open", INK, ""), P("alt", INK, ""))))) +
  P("s1", GOLD, "M1 1h1v3H1zM0 2h3v1H0z") + P("s2", GOLD, "M14 0h1v3h-1zM13 1h3v1h-3z") + P("sw", SWEAT, "M14 3h1v1h-1zM13 4h2v2h-2z") +
  P("d1", GREY, "M12 2h1v1h-1z") + P("d2", GREY, "M14 1h1v1h-1z") + P("d3", GREY, "M16 0h1v1h-1z") +
  P("z1", "#62666c", Z(12, 0)) + P("z2", GREY, Z(15, -5)) + "</svg>";
const HIDDEN = new Set(["alt", "s1", "s2", "sw", "d1", "d2", "d3", "z1", "z2"]), POP = { wow: ["s1", "s2"], oops: ["sw"], think: ["d1", "d2", "d3"], sleepy: ["z1", "z2"] };

const frame = t => { const p = t.split(","), y = p.pop(); return t === "." ? { opacity: 0, transform: "none" } : { opacity: 1, transform: `translate(${p[0] || 0}px,${y}px)` }; };
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
const guys = new WeakMap(), awake = new Map(); // awake: the ones on screen, and their timers
const busy = s => s.anims.some(a => a.playState === "running");

function pose(s) {
  const idle = IDLE[s.mood] || IDLE.calm, pop = POP[s.mood] || [];
  for (const [name, el] of Object.entries(s.parts)) {
    if (name === "look") continue;
    const l = (idle[name] || (HIDDEN.has(name) && !pop.includes(name) ? "." : "0")).split(" ");
    Object.assign(el.style, frame(l[s.beat % l.length]));
  }
}
function play(s, [ms, face, tracks]) {
  s.anims.forEach(a => a.cancel());
  const all = { ...(face && { open: ".", alt: "0" }), ...tracks }, n = Math.max(...Object.values(all).map(t => t.split(" ").length));
  if (face) s.parts.alt.setAttribute("d", face);
  s.anims = Object.entries(all).map(([name, t]) => {
    const f = t.split(" ").map((x, i) => ({ ...frame(x), offset: i / n, easing: "step-end" }));
    return s.parts[name].animate([...f, { ...f.at(-1), offset: 1 }], ms * n);
  });
}
function beat(e) {
  const s = guys.get(e), dice = Math.random();
  if (still()) { s.beat = 0; pose(s); }
  else if (!busy(s)) {
    s.beat++; pose(s);
    if (dice < .03) play(s, s.mood === "sleepy" ? DOZE : FIDGETS[Math.floor(dice * 100)]);
    else if (dice < .18 && s.mood !== "sleepy") play(s, dice < .06 ? BLINKS : BLINK);
  }
  wake(e);
}
function wake(e) {
  clearTimeout(awake.get(e));
  awake.set(e, document.hidden ? 0 : setTimeout(beat, (guys.get(e).mood === "sleepy" ? 800 : 480) + Math.random() * 120, e));
}
// Off screen, hidden or removed from the page: no timer, and nothing here keeps him in memory.
const eye = globalThis.IntersectionObserver && new IntersectionObserver(seen => seen.forEach(({ target: e, isIntersecting: on }) => {
  if (on) wake(e); else { clearTimeout(awake.get(e)); awake.delete(e); }
}));
globalThis.document?.addEventListener("visibilitychange", () => [...awake.keys()].forEach(wake));

export function avatar(mood = "calm") {
  const e = document.createElement("span"), s = { mood, beat: 0, anims: [], parts: {} };
  e.className = "bud"; e.dataset.mood = mood; e.innerHTML = SVG;
  e.querySelectorAll("[data-p]").forEach(p => s.parts[p.dataset.p] = p);
  s.parts.open.setAttribute("d", EYES[mood] || EYES.calm);
  guys.set(e, s); pose(s); eye?.observe(e);
  // A tap is just for fun: it takes no focus and adds nothing for the keyboard.
  e.onmousedown = ev => ev.preventDefault();
  e.onclick = () => act(e, s.last = ["hop", "wave", "nod", "shake"].filter(x => x !== s.last)[Math.floor(Math.random() * 3)]);
  return e;
}
export function setMood(e, mood) {
  const s = guys.get(e); if (!s || s.mood === mood) return;
  e.dataset.mood = s.mood = mood; s.beat = 0; s.parts.open.setAttribute("d", EYES[mood] || EYES.calm); pose(s);
  if (!busy(s) && !still()) play(s, BLINK); // the new face appears as the eyes open
}
// A chat message from the buddy. Kids go inside the bubble.
export function message(mood, ...kids) {
  const row = document.createElement("div"), b = document.createElement("div");
  row.className = "msg"; b.className = "say"; b.append(...kids.filter(k => k != null));
  row.append(avatar(mood), b);
  return row;
}

// Plays one short action: "cheer", "dance", "hop", "wave", "nod", "shake", "wince". Unknown names do nothing.
export function act(e, name) {
  const s = guys.get(e); if (!s || !Object.hasOwn(ACTS, name) || still()) return;
  const [ms, face, tracks] = ACTS[name];
  play(s, [ms, face, { rig: "0", ...(tracks.ar && { hl: "0", hr: "0" }), ...tracks }]); // rig always takes part, so the hop on every move can't disturb an act
}
// Points the eyes: x and y from -1 to 1 (0, 1 looks down at the board). No arguments looks straight ahead again.
export function look(e, x = 0, y = 0) {
  const s = guys.get(e), px = v => (v > .3) - (v < -.3); // a whole pixel or nothing
  if (s) s.parts.look.style.transform = `translate(${px(x)}px,${px(y)}px)`;
}

export const MOOD = { brilliant: "wow", great: "wow", best: "happy", excellent: "happy", good: "calm", book: "happy", forced: "calm", tricky: "sly", inaccuracy: "think", mistake: "oops", miss: "oops", blunder: "oops" };
// A short reaction before the facts. Quiet moves mostly get none, so it doesn't wear thin.
const YOU = {
  brilliant: ["Whoa. I had to look twice at that one.", "Okay, that was beautiful."], great: ["Nice find!", "That's the one!"],
  tricky: ["Ooh, sneaky.", "I like the mischief."], mistake: ["Hmm, not this one.", "Let's look at this again."],
  miss: ["So close!", "You had something here."], blunder: ["Ouch.", "Okay, this one hurt."],
};
const THEM = { brilliant: ["Credit to them, wow."], blunder: ["Here's your chance!", "They slipped!"], mistake: ["An opening for you."] };
export const react = (grade, mine, n) => { const l = (mine ? YOU : THEM)[grade]; return l ? l[n % l.length] + " " : ""; };

export function soundButton(b) {
  const draw = () => {
    const on = soundOn();
    b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Sound is on" : "Sound is off"); b.title = on ? "Sound on" : "Sound off";
    b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/>${on ? '<path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>' : '<path d="M17 9.5l5 5M22 9.5l-5 5"/>'}</svg>`;
  };
  b.onclick = () => { setSound(!soundOn()); draw(); }; draw();
}
