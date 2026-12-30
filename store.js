// Loads public games from chess.com and keeps finished reviews in this browser.
const API = "https://api.chess.com/pub/player/";
export class Friendly extends Error {}

async function json(url) {
  let r;
  try { r = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(20000) }); } catch { throw new Friendly("Can't reach chess.com. Check your connection and try again."); }
  if (r.status === 404) throw new Friendly("chess.com has no player with that username.");
  if (!r.ok) throw new Friendly(`chess.com answered with an error (${r.status}). Try again in a minute.`);
  return r.json();
}
export async function fetchGames(user, want = 30) {
  const { archives } = await json(API + encodeURIComponent(user.toLowerCase()) + "/games/archives");
  const out = [];
  for (const url of archives.reverse().slice(0, 24)) {
    const { games } = await json(url);
    out.push(...games.filter(g => g.rules === "chess" && g.pgn).reverse());
    if (out.length >= want) break;
  }
  return out.sort((a, b) => b.end_time - a.end_time).slice(0, want);
}

const open = new Promise(ok => {
  try {
    const r = indexedDB.open("chess-coach", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => ok(null);
  } catch { ok(null); }
});
// Saved data is a convenience: if storage is locked or slow, carry on without it.
async function tx(mode, fn) {
  const work = open.then(db => db && new Promise(ok => {
    const t = db.transaction("kv", mode), q = fn(t.objectStore("kv"));
    t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ok(undefined);
  })).catch(() => undefined);
  return Promise.race([work, new Promise(ok => setTimeout(ok, 1500))]);
}
export const put = (k, v) => tx("readwrite", s => s.put(v, k));
export const get = k => tx("readonly", s => s.get(k));
export const reviewsOf = user => tx("readonly", s => s.getAll(IDBKeyRange.bound(`r|${user}|`, `r|${user}|\uffff`)));
export const local = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
