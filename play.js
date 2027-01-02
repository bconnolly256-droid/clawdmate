// Play a position out against Stockfish, set near the user's level.
import { Chess } from "./vendor/chess.js";
import { Engine } from "./engine.js";
import { message, setMood, act, look } from "./buddy.js";
import { lookAt } from "./practice.js";

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

let shared; // one engine, started the first time it's needed
function engine() {
  return shared ??= (async () => {
    const e = new Engine({ Hash: 16 });
    let range = null;
    e.w.addEventListener("message", ev => {
      const m = String(ev.data).match(/option name UCI_Elo .*?min (\d+) max (\d+)/);
      if (m) range = { min: +m[1], max: +m[2] };
    });
    await e.ready;
    if (range) e.send("setoption name UCI_LimitStrength value true");
    return { e, range, tail: Promise.resolve() };
  })().catch(err => { shared = null; throw err; });
}

export class PlayOn {
  constructor(board, panelHost, { rating, onExit } = {}) {
    Object.assign(this, { board, host: panelHost, rating, onExit, turn: 0 });
  }

  async open(fen) {
    this.close();
    this.game = new Chess(fen); this.me = this.game.turn(); this.last = null; this.thinking = false;
    const token = this.turn;
    this.status = el("p", { className: "drill-fb" }); this.status.setAttribute("role", "status");
    this.level = el("p", { className: "sub", textContent: "Starting the engine…" });
    this.backBtn = el("button", { type: "button", textContent: "Take back", onclick: () => this.takeBack() });
    this.root = el("div", { className: "stack" },
      message("calm", el("h2", { textContent: "Play it out" }), el("p", { textContent: `You're ${this.me === "w" ? "White" : "Black"} against Stockfish.` }), this.level),
      this.status,
      el("div", { className: "row" }, this.backBtn, el("button", { type: "button", textContent: "Start over", onclick: () => this.open(fen) }),
        el("button", { type: "button", className: "primary", textContent: "Done", onclick: () => { this.close(); this.onExit?.(); } })));
    this.bud = this.root.querySelector(".bud");
    this.host.replaceChildren(this.root);
    this.draw();
    try {
      const { range } = await engine();
      if (this.turn !== token && !this.root) return;
      const want = Math.round(this.rating || 0);
      this.elo = range && Math.max(range.min, Math.min(range.max, want || range.min));
      if (this.root) this.level.textContent = !range ? "Playing at full strength."
        : want && want < range.min ? `Its easiest setting is about ${range.min}, which is above your ${want} rating. Expect a tough game.`
        : want > range.max ? `It's set to its strongest limited level, about ${range.max}.`
        : `It's set to play at about ${this.elo}.`;
    } catch { this.fail(token); }
  }

  close() {
    this.turn++; // anything the engine is still working out is now ignored
    this.root?.remove();
    this.root = this.game = null; this.thinking = false;
  }

  draw() {
    const g = this.game, over = g.isGameOver(), mine = g.turn() === this.me;
    this.board.set({ fen: g.fen(), flip: this.me === "b", last: this.last, win: null, arrows: [], movable: !over && mine, onMove: u => this.move(u) });
    this.backBtn.disabled = !g.history().some((_, i) => i % 2 === 0);
    this.status.textContent = g.isCheckmate() ? (mine ? "Checkmate. Stockfish wins this one." : "Checkmate. You win!")
      : g.isStalemate() ? "Stalemate. It's a draw."
      : g.isInsufficientMaterial() ? "Draw. Neither side has enough pieces to checkmate."
      : g.isThreefoldRepetition() ? "Draw by repetition."
      : over ? "Draw by the 50-move rule."
      : mine ? (g.inCheck() ? "You're in check. Your move." : "Your move.") : "Stockfish is thinking…";
    setMood(this.bud, g.isCheckmate() ? (mine ? "oops" : "wow") : over || mine ? "calm" : "think");
    if (over) look(this.bud); else lookAt(this.bud, this.board.root);
  }

  push(uci) {
    const mv = this.game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.last = uci;
    this.draw();
    const mine = mv.color === this.me, lost = !mine && mv.captured && mv.captured !== "p";
    if (this.game.isGameOver()) act(this.bud, this.game.isCheckmate() && mine ? "dance" : "nod");
    else if (mine && mv.captured) act(this.bud, "hop");
    else if (lost) { setMood(this.bud, "oops"); act(this.bud, "wince"); }
  }

  async move(uci) {
    if (!this.game || this.thinking || this.game.turn() !== this.me) return;
    this.push(uci);
    if (this.game.isGameOver()) return;
    const token = ++this.turn, fen = this.game.fen();
    this.thinking = true;
    try {
      const s = await engine();
      // One search at a time: wait for an abandoned one to finish before starting ours.
      const job = s.tail.then(() => {
        if (token !== this.turn) return null;
        if (s.range) s.e.send(`setoption name UCI_Elo value ${this.elo ?? s.range.min}`);
        return s.e.go(fen, "movetime 500");
      });
      s.tail = job.catch(() => {});
      const r = await job;
      if (!r || token !== this.turn) return;
      this.thinking = false;
      this.push(r.best);
    } catch { this.fail(token); }
  }

  takeBack() {
    if (!this.game) return;
    this.turn++; this.thinking = false;
    // Undo until it's the user's turn again, with at least one of their moves removed.
    do { this.game.undo(); } while (this.game.turn() !== this.me);
    this.last = this.game.history({ verbose: true }).at(-1)?.lan ?? null;
    this.draw();
  }

  fail(token) {
    shared?.then(x => x.e.w.terminate(), () => {}); shared = null; // the next try starts a new engine
    if (token !== this.turn || !this.root) return;
    this.thinking = false;
    setMood(this.bud, "oops");
    this.status.textContent = "The engine couldn't start. Reload the page to try again.";
  }
}
