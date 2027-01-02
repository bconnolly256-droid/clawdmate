// A small pool of Stockfish workers. Each job is one position; lower priority numbers run first.
const URL_ = new URL("vendor/stockfish-19-lite-single.js", import.meta.url);
const PATIENCE = 90000; // ms. A failed download inside the worker is never reported, so give up after this long.

export class Engine {
  constructor(options = {}) {
    this.w = new Worker(URL_);
    this.lines = [];
    this.ready = new Promise((ok, bad) => {
      const fail = e => { this.dead = new Error(e?.message || "The chess engine could not start."); this.w.terminate(); bad(this.dead); this.job?.bad(this.dead); this.job = null; };
      const slow = setTimeout(fail, PATIENCE);
      this.w.onerror = e => { clearTimeout(slow); fail(e); };
      this.w.onmessage = e => {
        const s = String(e.data);
        if (s.startsWith("uciok")) {
          for (const [k, v] of Object.entries(options)) this.send(`setoption name ${k} value ${v}`);
          this.send("isready");
        } else if (s.startsWith("readyok")) { clearTimeout(slow); ok(); }
        else if (this.job) this.read(s);
      };
    });
    this.ready.catch(() => {}); // go() reports it
    this.send("uci");
  }
  send(s) { this.w.postMessage(s); }
  read(s) {
    if (s.startsWith("info") && s.includes(" pv ") && !/ (lower|upper)bound/.test(s)) {
      const m = s.match(/ score (cp|mate) (-?\d+)/);
      if (!m) return;
      const i = +(s.match(/ multipv (\d+)/)?.[1] ?? 1) - 1;
      this.lines[i] = { [m[1]]: +m[2], pv: s.split(" pv ")[1].trim().split(/\s+/) };
    } else if (s.startsWith("bestmove")) {
      const { ok } = this.job; this.job = null;
      ok({ best: s.split(" ")[1], lines: this.lines.filter(Boolean) });
    }
  }
  // fresh: forget earlier positions first, so that the same search always gives the same answer.
  async go(fen, limit, multipv = 1, fresh = false) {
    await this.ready;
    if (this.dead) throw this.dead;
    this.lines = [];
    return new Promise((ok, bad) => {
      this.job = { ok, bad };
      if (this.mpv !== multipv) this.send(`setoption name MultiPV value ${this.mpv = multipv}`);
      if (fresh) this.send("ucinewgame");
      this.send("position fen " + fen);
      this.send("go " + limit);
    });
  }
}

export class Pool {
  // Two engines start loading right away, so they're ready by the time the games have arrived.
  constructor(n) { this.n = n; this.idle = []; this.made = 0; this.q = []; this.seq = 0; while (this.made < Math.min(n, 2)) this.idle.push(this.make()); }
  make() { this.made++; return new Engine({ Hash: 16 }); }
  run(fen, limit, multipv, prio) {
    return new Promise((ok, bad) => { this.q.push({ fen, limit, multipv, prio, ok, bad, seq: this.seq++ }); this.pump(); });
  }
  pump() {
    const alive = this.idle.filter(e => !e.dead); this.made -= this.idle.length - alive.length; this.idle = alive;
    while (this.q.length && (this.idle.length || this.made < this.n)) {
      const e = this.idle.pop() || this.make();
      this.q.sort((a, b) => a.prio() - b.prio() || a.seq - b.seq);
      const j = this.q.shift();
      e.go(j.fen, j.limit, j.multipv, true).then(r => { this.idle.push(e); j.ok(r); }, err => {
        // Replace a crashed engine and try its position once more. If that fails too, drop everything waiting; the next review starts fresh.
        this.made--;
        if (j.again) [j, ...this.q.splice(0)].forEach(x => x.bad(err)); else { j.again = true; this.q.push(j); }
      }).finally(() => this.pump());
    }
  }
}
