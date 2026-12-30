// Knows which positions are standard opening theory ("book") and what the opening is called.
import data from "./openings.js";
import { MISTAKE } from "./review.js";

// Positions are matched, not move orders, so transpositions still get the right name.
function keyOf(fen) { // must match key() in tools/openings.py
  const [board, turn] = fen.split(" "), s = `${board} ${turn}`;
  let a = 0xDEADBEEF, b = 0x41C6CE57;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 2654435761); b = Math.imul(b ^ s.charCodeAt(i), 1597334677); }
  a ^= b >>> 15; b ^= a >>> 13;
  return btoa(String.fromCharCode(a >>> 24, a >>> 16 & 255, a >>> 8 & 255, a & 255, b >>> 8 & 255, b & 255));
}
let map = null;
function load() {
  map = new Map();
  for (const line of data.split("\n")) { const [name, keys] = line.split("|"); for (let i = 0; i < keys.length; i += 8) map.set(keys.slice(i, i + 8), name); }
}
// undefined: not book. "": book, but this exact position has no name of its own.
export function lookup(fen) { if (!map) load(); return map.get(keyOf(fen)); }

const SIDE = { w: "White", b: "Black" };
function words(m, mine, name, was, n) {
  const lead = mine ? "" : `${SIDE[m.color]} plays ${m.san}. `;
  if (!name) return `${lead}This is a known opening move.`;
  if (!was) return `${lead}This is the ${name}.`;
  if (name === was) return lead + [`Still the ${name.split(":")[0]}.`, `This is a well-known move in the ${name.split(":")[0]}.`][n % 2];
  if (name.startsWith(was)) return `${lead}Now it has a longer name: the ${name}.`;
  return `${lead}${name.split(":")[0] === was.split(":")[0] ? "Now it's" : "That makes it"} the ${name}.`;
}

// Marks the book moves in a finished review and follows the opening's name as it gets longer. Needs no engine.
export function addBook(r) {
  let name = "", last = -1;
  const hits = r.moves.map(m => lookup(m.fen));
  r.names = [];
  r.moves.forEach((m, i) => {
    const mine = m.color === r.color, was = name, hit = hits[i];
    // Some longer lines pass through a position with a more general name; keep the fuller one.
    if (hit && !was.startsWith(hit)) name = hit;
    r.names[i] = name;
    if (hit === undefined) return;
    last = i;
    const drop = r.lines[i]?.[0] === m.uci ? 0 : (mine ? 1 : -1) * (r.win[i] - r.win[i + 1]);
    if (drop >= MISTAKE || m.san.endsWith("#")) { if (name && name !== was) r.notes[i].text += ` It does have a name: the ${name}.`; return; }
    const c = r.counts[mine ? "me" : "opp"], old = r.grades[i];
    if (!--c[old]) delete c[old];
    c.book = (c.book || 0) + 1;
    r.grades[i] = "book"; r.notes[i].text = words(m, mine, name, was, i >> 1);
  });
  r.bookEnd = last + 1; // how many plies the opening lasted
  const out = r.moves[r.bookEnd];
  if (r.bookEnd && out) r.notes[r.bookEnd].text += " That's the first move out of book.";
  return r;
}
