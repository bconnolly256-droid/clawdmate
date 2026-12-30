// A small pool of Stockfish workers. Each job is one position; lower priority numbers run first.
const URL_ = new URL("vendor/stockfish-19-lite-single.js", import.meta.url);

export class Engine {
  constructor(options = {}) {
    this.w = new Worker(URL_);
    this.lines = [];
    this.ready = new Promise((ok, bad) => {
      this.w.onerror = e => bad(new Error(e.message || "The chess engine could not start."));
      this.w.onmessage = e => {
        const s = String(e.data);
        if (s.startsWith("uciok")) {
          for (const [k, v] of Object.entries(options)) this.send(`setoption name ${k} value ${v}`);
          this.send("isready");
        } else if (s.startsWith("readyok")) ok();
        else if (this.job) this.read(s);
      };
    });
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
      const done = this.job; this.job = null;
      done({ best: s.split(" ")[1], lines: this.lines.filter(Boolean) });
    }
  }
  async go(fen, limit, multipv = 1) {
    await this.ready;
    this.lines = [];
    return new Promise(ok => {
      this.job = ok;
      if (this.mpv !== multipv) this.send(`setoption name MultiPV value ${this.mpv = multipv}`);
      this.send("position fen " + fen);
      this.send("go " + limit);
    });
  }
}

export class Pool {
  constructor(n) { this.n = n; this.idle = []; this.made = 0; this.q = []; this.seq = 0; }
  run(fen, limit, multipv, prio) {
    return new Promise((ok, bad) => { this.q.push({ fen, limit, multipv, prio, ok, bad, seq: this.seq++ }); this.pump(); });
  }
  pump() {
    while (this.q.length && (this.broken || this.idle.length || this.made < this.n)) {
      if (this.broken) { this.q.splice(0).forEach(j => j.bad(this.broken)); return; }
      const e = this.idle.pop() || (this.made++, new Engine({ Hash: 16 }));
      this.q.sort((a, b) => a.prio() - b.prio() || a.seq - b.seq);
      const j = this.q.shift();
      e.go(j.fen, j.limit, j.multipv).then(j.ok, err => { e.dead = true; this.broken = err; j.bad(err); })
        .finally(() => { if (!e.dead) this.idle.push(e); this.pump(); });
    }
  }
}
