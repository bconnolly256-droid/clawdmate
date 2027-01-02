// Clawdmate: the little chess critter who talks you through your games.
import { soundOn, setSound } from "./sound.js";
export const BUDDY = "Clawdmate";

const EYES = {
  happy: "M4 7h1v1H4zM5 6h1v1H5zM6 7h1v1H6zM9 7h1v1H9zM10 6h1v1h-1zM11 7h1v1h-1z",
  calm: "M5 6h1v2H5zM10 6h1v2h-1z",
  wow: "M4 5h2v3H4zM10 5h2v3h-2zM7 9h2v1H7z",
  sly: "M4 6h3v1H4zM5 7h1v1H5zM9 6h3v1H9zM10 7h1v1h-1z",
  oops: "M4 5h1v1H4zM5 6h1v1H5zM4 7h1v1H4zM11 5h1v1h-1zM10 6h1v1h-1zM11 7h1v1h-1zM7 9h2v1H7z",
  think: "M5 5h1v2H5zM10 5h1v2h-1z",
};
const EXTRA = {
  wow: '<path fill="#f0c33c" d="M1 1h1v3H1zM0 2h3v1H0zM14 0h1v3h-1zM13 1h3v1h-3z"/>',
  oops: '<path fill="#6db7e8" d="M14 3h1v1h-1zM13 4h2v2h-2z"/>',
  think: '<path fill="#8a8f96" d="M12 2h1v1h-1zM14 1h1v1h-1z"/>',
};
const svg = mood => `<svg viewBox="0 0 16 13" shape-rendering="crispEdges" role="img" aria-label="${BUDDY}">
<path fill="#d97757" d="M2 4h12v7H2zM0 7h2v2H0zM14 7h2v2h-2zM3 11h1v2H3zM5 11h1v2H5zM10 11h1v2h-1zM12 11h1v2h-1z"/>
<path fill="#f0c33c" d="M5 3h6v1H5zM5 1h1v2H5zM10 1h1v2h-1zM7 1h2v2H7zM7 0h2v1H7zM6 2h4v1H6z"/>
<path fill="#1a1b1d" d="${EYES[mood] || EYES.calm}"/>${EXTRA[mood] || ""}</svg>`;

export function avatar(mood = "calm") {
  const e = document.createElement("span");
  e.className = "bud"; e.dataset.mood = mood; e.innerHTML = svg(mood);
  return e;
}
export function setMood(e, mood) { if (e.dataset.mood !== mood) { e.dataset.mood = mood; e.innerHTML = svg(mood); } }
// A chat message from the buddy. Kids go inside the bubble.
export function message(mood, ...kids) {
  const row = document.createElement("div"), b = document.createElement("div");
  row.className = "msg"; b.className = "say"; b.append(...kids.filter(k => k != null));
  row.append(avatar(mood), b);
  return row;
}

// Plays one short action: "cheer", "dance", "hop", "wave", "nod", "shake", "wince". Unknown names do nothing.
export function act(e, name) {}
// Points the eyes: x and y from -1 to 1 (0, 1 looks down at the board). No arguments looks straight ahead again.
export function look(e, x = 0, y = 0) {}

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
