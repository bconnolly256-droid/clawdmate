// Loads public games from chess.com and keeps finished reviews in this browser.
const API = "https://api.chess.com/pub/player/";
export class Friendly extends Error {}

async function json(url, cache = "no-cache") {
  let r;
  try { r = await fetch(url, { cache, signal: AbortSignal.timeout(20000) }); } catch { throw new Friendly("Can't reach chess.com. Check your connection and try again."); }
  if (r.status === 404) throw new Friendly("chess.com has no player with that username.");
  if (!r.ok) throw new Friendly(`chess.com answered with an error (${r.status}). Try again in a minute.`);
  return r.json();
}
// A month that's over never changes: once it has been fetched after it ended, use the browser's copy instead of asking again.
async function month(url) {
  const [, y, m] = url.match(/(\d{4})\/(\d\d)$/) || [], over = Date.now() > Date.UTC(y, m, 3); // the 3rd of the next month, as Date counts months from 0
  const r = await json(url, over && local.get("m|" + url) ? "force-cache" : "no-cache");
  if (over) local.set("m|" + url, "1");
  return r;
}
export async function fetchGames(user, want = 30) {
  const { archives } = await json(API + encodeURIComponent(user.toLowerCase()) + "/games/archives");
  const out = [];
  for (const url of archives.reverse().slice(0, 24)) {
    const { games } = await month(url);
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
// Reads, changes and saves in one step, so two open tabs or a slow start can't overwrite what was there. Nothing is saved if fn returns what it got.
export const change = (k, fn) => tx("readwrite", s => { const q = s.get(k); q.onsuccess = () => { const v = fn(q.result); if (v !== q.result) s.put(v, k); }; return q; });
export const get = k => tx("readonly", s => s.get(k));
export const reviewsOf = user => tx("readonly", s => s.getAll(IDBKeyRange.bound(`r|${user}|`, `r|${user}|\uffff`)));
export const local = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
