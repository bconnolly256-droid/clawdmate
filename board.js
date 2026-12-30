// The chess board (click, drag, touch, keyboard) and the win-chance graph.
import { Chess } from "./vendor/chess.js";
import PIECES from "./pieces.js";
import { play } from "./sound.js";

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const FILES = "abcdefgh";
const art = p => `<svg class="bd-pc" viewBox="0 0 45 45" aria-hidden="true">${PIECES[p]}</svg>`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (cls, tag = "div") => { const e = document.createElement(tag); e.className = cls; return e; };

function place(fen) {
  const o = {};
  fen.split(" ")[0].split("/").forEach((row, i) => {
    let c = 0;
    for (const ch of row) if (+ch) c += +ch; else o[FILES[c++] + (8 - i)] = ch;
  });
  return o;
}

export class Board {
  constructor(host) {
    this.s = { fen: "8/8/8/8/8/8/8/8 w - - 0 1", flip: false, last: null, win: null, arrows: [], movable: false, onMove: null, hint: null };
    this.pos = {}; this.legal = []; this.sel = null; this.cursor = null; this.sq = {};
    this.root = el("bd nobar");
    this.bar = el("bd-bar"); this.fill = document.createElement("i"); this.bar.append(this.fill);
    this.bar.setAttribute("role", "img");
    this.main = el("bd-main"); this.grid = el("bd-grid");
    this.grid.setAttribute("role", "group"); this.grid.setAttribute("aria-label", "Chess board. Use the arrow keys to move between squares and Enter to pick up or place a piece.");
    this.arrows = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.arrows.setAttribute("class", "bd-arrows"); this.arrows.setAttribute("viewBox", "0 0 8 8"); this.arrows.setAttribute("aria-hidden", "true");
    this.main.append(this.grid, this.arrows); this.root.append(this.bar, this.main); host.append(this.root);
    this.layout();
    const g = this.grid;
    g.addEventListener("pointerdown", e => this.down(e));
    g.addEventListener("pointermove", e => this.move(e));
    g.addEventListener("pointerup", e => this.up(e));
    g.addEventListener("pointercancel", () => { this.tap = null; this.dropGhost(); });
    g.addEventListener("lostpointercapture", () => this.dropGhost());
    // Pointer presses are handled above; this catches Enter, Space and assistive tech.
    g.addEventListener("click", e => { if (e.detail === 0) { const s = e.target.closest(".bd-sq")?.dataset.s; if (s) this.press(s, true); } });
    g.addEventListener("keydown", e => this.key(e));
    g.addEventListener("contextmenu", e => { if (this.drag) e.preventDefault(); });
  }

  set(next) {
    const old = this.s, oldPos = this.pos;
    const s = this.s = { last: null, win: null, arrows: [], movable: false, onMove: null, hint: null, badge: null, flip: false, ...next };
    const moved = s.fen !== old.fen;
    // A refresh of the same position must not interrupt a drag or an open promotion picker.
    if (moved || s.movable !== old.movable || s.flip !== old.flip) { this.dropGhost(); this.closePromo(false); this.sel = null; }
    this.pos = place(s.fen);
    this.legal = [];
    if (s.movable) try { this.legal = new Chess(s.fen).moves({ verbose: true }); } catch { /* not a playable position */ }
    if (s.flip !== old.flip) this.layout();
    this.paint(oldPos);
    if (moved && s.flip === old.flip) { this.slide(old, oldPos); this.knock(old, oldPos); }
    this.dropped = null;
    this.drawBar(); this.drawArrows(); this.drawBadge();
  }

  // Sound for a single move; jumping to another position stays quiet.
  knock(old, oldPos) {
    const changed = Object.keys(this.sq).filter(q => oldPos[q] !== this.pos[q]).length, n = this.s.last;
    if (changed < 2 || changed > 4) return;
    const from = n?.slice(0, 2), to = n?.slice(2, 4);
    if (!n || !oldPos[from] || this.pos[from] || !this.pos[to]) return play("move");
    let c = null; try { c = new Chess(this.s.fen); } catch { /* not playable */ }
    const p = oldPos[from].toLowerCase();
    play(c?.isCheckmate() ? "mate" : c?.inCheck() ? "check" : n[4] ? "promote" : p === "k" && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2 ? "castle"
      : oldPos[to] || p === "p" && from[0] !== to[0] ? "capture" : "move");
  }

  layout() {
    const focused = this.grid.contains(document.activeElement) ? document.activeElement.dataset.s : null;
    const fs = [...FILES], rs = [8, 7, 6, 5, 4, 3, 2, 1];
    if (this.s.flip) { fs.reverse(); rs.reverse(); }
    rs.forEach((r, y) => fs.forEach((f, x) => {
      const s = f + r;
      let q = this.sq[s];
      if (!q) { q = this.sq[s] = el("bd-sq", "button"); q.type = "button"; q.dataset.s = s; }
      q.querySelectorAll("b").forEach(b => b.remove());
      if (y === 7) { const b = el("f", "b"); b.textContent = f; q.append(b); }
      if (x === 0) { const b = el("r", "b"); b.textContent = r; q.append(b); }
      this.grid.append(q);
    }));
    if (focused) this.sq[focused].focus({ preventScroll: true });
  }

  // Squares are kept and patched, so focus and pointer capture survive every update.
  paint(oldPos) {
    const { last, hint } = this.s, tos = new Map();
    if (this.sel) for (const m of this.legal) if (m.from === this.sel) tos.set(m.to, m.captured);
    const from = new Set(this.legal.map(m => m.from));
    if (!this.cursor) this.cursor = this.s.flip ? "e7" : "e2";
    for (const s in this.sq) {
      const q = this.sq[s], p = this.pos[s];
      if (oldPos && (oldPos[s] !== p || !!p !== !!q.querySelector(".bd-pc"))) {
        q.querySelector(".bd-pc")?.remove();
        if (p) q.insertAdjacentHTML("beforeend", art(p));
      }
      const c = ["bd-sq"];
      if ((FILES.indexOf(s[0]) + +s[1]) % 2) c.push("dark");
      const isLast = last && (last.slice(0, 2) === s || last.slice(2, 4) === s);
      if (isLast) c.push("last");
      if (from.has(s)) c.push("mine");
      if (s === this.sel) c.push("sel");
      if (tos.has(s)) c.push("to");
      if (tos.get(s)) c.push("cap");
      if (s === hint) c.push("hint");
      q.className = c.join(" ");
      q.tabIndex = s === this.cursor ? 0 : -1;
      let label = s + (p ? `, ${p === p.toUpperCase() ? "White" : "Black"} ${NAMES[p.toLowerCase()]}` : ", empty");
      if (s === this.sel) label += ", picked up";
      if (tos.has(s)) label += tos.get(s) ? ", can capture here" : ", can move here";
      if (isLast) label += ", last move";
      if (s === hint) label += ", hint";
      q.setAttribute("aria-label", label);
    }
  }

  // Slide the piece that made the last move (and the rook when castling), forwards or backwards.
  slide(old, oldPos) {
    if (calm() || !this.grid.offsetWidth) return;
    const go = (from, to) => {
      if (!this.pos[to] || !oldPos[from] || oldPos[from] === oldPos[to]) return;
      const a = this.sq[from], b = this.sq[to], pc = b.querySelector(".bd-pc");
      if (!pc) return;
      b.style.zIndex = 2;
      const an = pc.animate([{ transform: `translate(${a.offsetLeft - b.offsetLeft}px,${a.offsetTop - b.offsetTop}px)` }, { transform: "none" }], { duration: 150, easing: "ease-out" });
      an.onfinish = an.oncancel = () => { b.style.zIndex = ""; };
    };
    const run = (u, back) => {
      const f = u.slice(0, 2), t = u.slice(2, 4), king = back ? this.pos[f] : oldPos[f];
      if (this.dropped !== u) back ? go(t, f) : go(f, t);
      if (king?.toLowerCase() === "k" && Math.abs(FILES.indexOf(f[0]) - FILES.indexOf(t[0])) === 2) {
        const r = f[1], short = t[0] === "g", h = (short ? "h" : "a") + r, d = (short ? "f" : "d") + r;
        back ? go(d, h) : go(h, d);
      }
    };
    const n = this.s.last, o = old.last;
    if (n && oldPos[n.slice(0, 2)] && !this.pos[n.slice(0, 2)]) run(n, false);
    else if (o && this.pos[o.slice(0, 2)] && !oldPos[o.slice(0, 2)]) run(o, true);
  }

  drawBar() {
    const { win, flip } = this.s, on = win !== null && win !== undefined;
    this.root.classList.toggle("nobar", !on);
    if (!on) return;
    // win is the user's; the user sits at the bottom, so White's share is win when White is at the bottom.
    const w = Math.max(0, Math.min(100, win)), white = flip ? 100 - w : w;
    this.bar.classList.toggle("flip", !!flip);
    this.fill.style.height = white + "%";
    this.bar.setAttribute("aria-label", `Your winning chances: ${Math.round(w)}%`);
  }

  // A small grade marker on the corner of a square: {sq, grade, sym}.
  drawBadge() {
    const b = this.s.badge;
    this.badge?.remove(); this.badge = null;
    if (!b) return;
    const x = FILES.indexOf(b.sq[0]), y = 8 - +b.sq[1], [l, t] = this.s.flip ? [7 - x, 7 - y] : [x, y];
    const e = this.badge = el(`bd-badge g-${b.grade}`);
    e.textContent = b.sym; e.setAttribute("aria-hidden", "true");
    e.style.left = Math.min(97.5, (l + 1) * 12.5 - 1.5) + "%"; e.style.top = Math.max(2.5, t * 12.5 + 1.5) + "%";
    this.main.append(e);
  }

  drawArrows() {
    const at = s => { const x = FILES.indexOf(s[0]), y = 8 - +s[1]; return this.s.flip ? [7.5 - x, 7.5 - y] : [x + .5, y + .5]; };
    this.arrows.innerHTML = (this.s.arrows || []).filter(a => /^[a-h][1-8][a-h][1-8]/.test(a.uci)).map(a => {
      const [x1, y1] = at(a.uci.slice(0, 2)), [x2, y2] = at(a.uci.slice(2, 4));
      const L = Math.hypot(x2 - x1, y2 - y1), s = .3, e = L - .12, n = e - .38, w = .085, h = .24;
      const deg = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
      return `<g class="${a.kind === "bad" ? "bad" : "best"}" transform="translate(${x1} ${y1}) rotate(${deg})"><path d="M${s} ${-w}H${n}V${-h}L${e} 0L${n} ${h}V${w}H${s}Z"/></g>`;
    }).join("");
  }

  /* ---- input ---- */
  at(e) {
    const r = this.grid.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.s.flip ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
  }
  can(s) { return this.legal.some(m => m.from === s); }
  pick(s) { this.sel = s; this.paint(); }

  down(e) {
    this.tap = null;
    if (e.button || !e.isPrimary || !this.s.movable) return;
    const s = this.at(e);
    if (!s) return;
    this.cursor = s;
    if (this.sel && this.sel !== s && this.legal.some(m => m.from === this.sel && m.to === s)) {
      // A finger may be starting a scroll here, so a touch only counts once it lifts in place.
      if (e.pointerType === "mouse") this.attempt(this.sel, s); else this.tap = { s, x: e.clientX, y: e.clientY };
      return;
    }
    if (!this.can(s)) { if (this.sel) this.pick(null); return; }
    this.drag = { s, id: e.pointerId, x: e.clientX, y: e.clientY, again: this.sel === s };
    this.grid.setPointerCapture(e.pointerId);
    this.pick(s);
  }
  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      const size = this.sq[d.s].offsetWidth * (e.pointerType === "touch" ? 1.5 : 1.08);
      const g = d.ghost = el("bd-ghost"); g.style.width = g.style.height = size + "px"; d.size = size;
      g.innerHTML = art(this.pos[d.s]);
      document.body.append(g);
      this.sq[d.s].querySelector(".bd-pc")?.classList.add("drag");
      this.root.classList.add("bd-dragging");
    }
    const lift = e.pointerType === "touch" ? .8 : .5; // keep the piece visible above a finger
    d.ghost.style.transform = `translate(${e.clientX - d.size / 2}px,${e.clientY - d.size * lift}px)`;
    const o = this.at(e), ok = o && this.legal.some(m => m.from === d.s && m.to === o) ? o : null;
    if (ok !== d.over) { this.sq[d.over]?.classList.remove("over"); this.sq[ok]?.classList.add("over"); d.over = ok; }
  }
  up(e) {
    const t = this.tap; this.tap = null;
    if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12 && this.sel) return this.attempt(this.sel, t.s);
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    const s = this.at(e), dragged = !!d.ghost;
    this.dropGhost();
    if (dragged) { if (s && s !== d.s && this.legal.some(m => m.from === d.s && m.to === s)) this.attempt(d.s, s, true); }
    else if (d.again) this.pick(null);
  }
  dropGhost() {
    const d = this.drag; this.drag = null;
    if (!d?.ghost) return;
    d.ghost.remove(); this.sq[d.over]?.classList.remove("over");
    this.sq[d.s].querySelector(".bd-pc")?.classList.remove("drag");
    this.root.classList.remove("bd-dragging");
  }
  press(s, byKey) {
    if (!this.s.movable) return;
    this.cursor = s;
    if (this.sel === s) this.pick(null);
    else if (this.sel && this.legal.some(m => m.from === this.sel && m.to === s)) this.attempt(this.sel, s, false, byKey);
    else this.pick(this.can(s) ? s : null);
  }
  key(e) {
    if (e.key === "Escape" && this.sel) { this.pick(null); e.stopPropagation(); return; }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    const s = e.target.dataset?.s;
    if (!step || !s) return;
    e.preventDefault(); e.stopPropagation();
    const k = this.s.flip ? -1 : 1, f = FILES.indexOf(s[0]) + step[0] * k, r = +s[1] + step[1] * k;
    if (f < 0 || f > 7 || r < 1 || r > 8) return;
    this.sq[s].tabIndex = -1; this.cursor = FILES[f] + r;
    this.sq[this.cursor].tabIndex = 0; this.sq[this.cursor].focus();
  }
  attempt(from, to, dropped, byKey) {
    const ms = this.legal.filter(m => m.from === from && m.to === to);
    if (ms.length > 1) return this.askPromo(ms, dropped, byKey);
    this.send(ms[0].lan, dropped);
  }
  send(uci, dropped) {
    this.dropped = dropped ? uci : null; // already carried there by hand, so don't slide it again
    this.sel = null; this.paint();
    const f = this.s.onMove;
    f?.(uci);
    this.dropped = null;
  }

  askPromo(ms, dropped, byKey) {
    this.closePromo(false);
    const { from, to, color } = ms[0], veil = el("bd-veil"), box = el("bd-promo");
    const col = FILES.indexOf(to[0]), top = (to[1] === "8") !== !!this.s.flip;
    box.style.left = (this.s.flip ? 7 - col : col) * 12.5 + "%"; box.style[top ? "top" : "bottom"] = 0;
    if (!top) box.classList.add("up");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Promote the pawn to");
    for (const p of "qrbn") {
      const m = ms.find(x => x.promotion === p), b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-label", NAMES[p]);
      b.innerHTML = art(color === "w" ? p.toUpperCase() : p).replace("bd-pc", "");
      // The tap that opened the picker can also land on it, so only count presses that began here.
      b.onpointerdown = () => { b.armed = true; };
      b.onclick = e => { if (e.detail && !b.armed) return; this.closePromo(byKey); this.send(m.lan, dropped); };
      box.append(b);
    }
    box.onkeydown = e => {
      const bs = [...box.children], i = bs.indexOf(document.activeElement), up = box.classList.contains("up");
      if (e.key === "Escape") this.closePromo(true);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") bs[(i + ((e.key === "ArrowDown") !== up ? 1 : 3)) % 4].focus();
      else if (e.key === "Tab") bs[(i + (e.shiftKey ? 3 : 1)) % 4].focus();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    veil.onpointerdown = e => { e.preventDefault(); this.closePromo(false); };
    this.promo = { veil, box, to }; this.main.append(veil, box);
    box.firstChild.focus({ preventScroll: true });
  }
  closePromo(refocus) {
    const p = this.promo; if (!p) return;
    this.promo = null; p.veil.remove(); p.box.remove();
    this.sel = null; this.paint();
    if (refocus) { this.cursor = p.to; this.sq[p.to].tabIndex = 0; this.sq[p.to].focus({ preventScroll: true }); }
  }
}

/* ---- win-chance graph ---- */
const PAD = { l: 34, r: 12, t: 10, b: 10 };

export class Graph {
  constructor(host, onSeek) {
    this.onSeek = onSeek; this.s = { win: [], marks: [], at: 0, color: "w" };
    const r = this.root = el("gr");
    r.tabIndex = 0; r.setAttribute("role", "slider"); r.setAttribute("aria-label", "Your winning chances through the game");
    r.setAttribute("aria-valuemin", 0);
    host.append(r);
    r.addEventListener("pointerdown", e => { if (e.button || !e.isPrimary) return; r.setPointerCapture(e.pointerId); this.on = e.pointerId; this.seek(e); });
    r.addEventListener("pointermove", e => { if (this.on === e.pointerId) this.seek(e); });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) r.addEventListener(t, () => { this.on = null; });
    r.addEventListener("keydown", e => {
      const n = this.s.win.length - 1, a = this.s.at;
      const to = { ArrowLeft: a - 1, ArrowDown: a - 1, ArrowRight: a + 1, ArrowUp: a + 1, PageUp: a + 10, PageDown: a - 10, Home: 0, End: n }[e.key];
      if (to === undefined) return;
      e.preventDefault(); e.stopPropagation(); this.goTo(to);
    });
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(r);
  }
  goTo(i) { i = Math.max(0, Math.min(this.s.win.length - 1, i)); if (i !== this.s.at) this.onSeek?.(i); }
  seek(e) {
    const b = this.root.getBoundingClientRect(), n = this.s.win.length - 1;
    if (n > 0) this.goTo(Math.round((e.clientX - b.left - PAD.l) / (b.width - PAD.l - PAD.r) * n));
  }
  set(next) { this.s = { marks: [], at: 0, ...next }; this.draw(); }
  draw() {
    const { win, marks, at } = this.s, W = this.root.clientWidth, H = this.root.clientHeight, n = win.length - 1;
    const r = this.root, v = win[at];
    const who = at ? `${Math.ceil(at / 2)}, ${at % 2 ? "White" : "Black"}` : "";
    const mark = marks.find(m => m.i === at);
    r.setAttribute("aria-valuemax", Math.max(0, n)); r.setAttribute("aria-valuenow", at);
    r.setAttribute("aria-valuetext", `${at ? "After move " + who : "Start"}: ${v == null ? "not worked out yet" : Math.round(v) + "%"}${mark ? ", " + mark.severity : ""}`);
    if (!W || n < 1) { r.innerHTML = ""; return; }
    const x = i => PAD.l + (W - PAD.l - PAD.r) * i / n, y = p => PAD.t + (H - PAD.t - PAD.b) * (1 - p / 100), f = k => k.toFixed(1);
    // Unfinished stretches stay as gaps.
    const runs = []; let run = null;
    win.forEach((p, i) => { if (p == null) run = null; else { if (!run) runs.push(run = []); run.push([x(i), y(p)]); } });
    const path = k => k.map((p, i) => (i ? "L" : "M") + f(p[0]) + " " + f(p[1])).join("");
    const shapes = marks.filter(m => win[m.i] != null).map(m => {
      const X = x(m.i), Y = y(win[m.i]);
      return m.severity === "blunder" ? `<path class="blunder" d="M${f(X)} ${f(Y - 7)}l7 7l-7 7l-7 -7z"/>` : `<circle class="mistake" cx="${f(X)}" cy="${f(Y)}" r="4.5"/>`;
    }).join("");
    const cursor = `<line class="now" x1="${f(x(at))}" x2="${f(x(at))}" y1="${PAD.t - 4}" y2="${H - PAD.b + 4}"/>`;
    let value = "";
    if (v != null) {
      const right = x(at) < W - 60, up = y(v) > H / 2;
      value = (mark ? "" : `<circle class="dot" cx="${f(x(at))}" cy="${f(y(v))}" r="5"/>`) +
        `<text class="val" x="${f(x(at) + (right ? 11 : -11))}" y="${f(up ? y(v) - 9 : y(v) + 19)}" text-anchor="${right ? "start" : "end"}">${Math.round(v)}%</text>`;
    }
    r.innerHTML = `<svg aria-hidden="true"><rect class="bg" x="${PAD.l}" y="${PAD.t}" width="${W - PAD.l - PAD.r}" height="${H - PAD.t - PAD.b}"/>` +
      runs.map(k => `<path class="area" d="${path(k)}L${f(k.at(-1)[0])} ${f(y(0))}L${f(k[0][0])} ${f(y(0))}Z"/>`).join("") +
      `<line class="mid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(50)}" y2="${y(50)}"/><text x="${PAD.l - 6}" y="${y(50) + 4}" text-anchor="end">50%</text>` +
      runs.map(k => `<path class="line" d="${path(k)}"/>`).join("") + cursor + shapes + value + `</svg>`;
  }
}
