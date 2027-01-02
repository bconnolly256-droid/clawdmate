// Turns checked facts about one move into a sentence or two of coaching.
// Every claim comes from the board (chess.js) or from the engine's own lines; nothing is guessed.
import { Chess } from "./vendor/chess.js";

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const BAD = ["inaccuracy", "mistake", "miss", "blunder"];
const SIDE = { w: "White", b: "Black" }, other = c => c === "w" ? "b" : "w";
const pick = (list, seed) => list[seed % list.length];
const an = p => "a " + NAME[p];

/* ---------- board facts ---------- */
export const load = fen => { try { return new Chess(fen); } catch { return null; } };
// The same position with the other side to move, to ask "what would they take if it were their turn?"
function flipped(fen) { const f = fen.split(" "); f[1] = other(f[1]); f[3] = "-"; return load(f.join(" ")); }
const tryMove = (c, from, to) => { try { return c.move({ from, to, promotion: "q" }); } catch { return null; } };

// Material the side to move gains by capturing on `sq`, if both sides then keep capturing there sensibly.
function take(c, sq) {
  const target = c.get(sq), me = c.turn();
  if (!target || target.color === me || target.type === "k") return 0;
  const from = c.attackers(sq, me).sort((a, b) => (VAL[c.get(a).type] || 99) - (VAL[c.get(b).type] || 99));
  for (const f of from) {
    if (!tryMove(c, f, sq)) continue;
    const g = VAL[target.type] - take(c, sq); c.undo();
    return Math.max(0, g);
  }
  return 0;
}
function takeWith(c, from, sq) {
  const t = c.get(sq); if (!t || t.type === "k" || !tryMove(c, from, sq)) return 0;
  const g = VAL[t.type] - take(c, sq); c.undo(); return g;
}
const pieces = c => c.board().flat().filter(Boolean);
// Pieces of `color` that lose material if the other side is to move in `c`.
export const loose = (c, color) => new Set(c ? pieces(c).filter(p => p.color === color && p.type !== "k" && take(c, p.square) > 0).map(p => p.square) : []);

/* ---------- engine lines ---------- */
// What `color` ends up winning in a line, taken at the calm moment where it looks worst for them. null if nothing.
function haul(line, color, from = 0) {
  let t = 0, mine = [], theirs = [], worst = null;
  for (let i = 0; i < line.length; i++) {
    const m = line[i], v = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
    if (m.captured) (m.color === color ? mine : theirs).push(m.captured);
    t += m.color === color ? v : -v;
    const last = i === line.length - 1;
    if (i < from || (!last && line[i + 1].captured)) continue;
    let net = t;
    if (last && m.captured) { const c = load(m.fen), back = c ? take(c, m.to) : 0; net += m.color === color ? -back : back; }
    if (!worst || net <= worst.net) worst = { net, sure: net === t, mine: [...mine], theirs: [...theirs], promo: line.slice(0, i + 1).some(x => x.promotion) };
  }
  return worst && worst.net > 0 ? worst : null;
}
const netOf = (line, color, from) => haul(line, color, from)?.net ?? -(haul(line, other(color), from)?.net ?? 0);
const list = ps => [...new Set([...ps].sort((x, y) => VAL[y] - VAL[x]))].map(p => { const n = ps.filter(q => q === p).length; return n > 1 ? `two ${NAME[p]}s` : an(p); }).join(" and ");
function words(h) {
  const a = [...h.mine], b = [...h.theirs];
  for (const p of [...b]) { const i = a.findIndex(q => VAL[q] === VAL[p]); if (i >= 0) { a.splice(i, 1); b.splice(b.indexOf(p), 1); } }
  if (h.sure && !h.promo && a.length && a.length < 3 && b.length < 3) return list(a) + (b.length ? " for " + list(b) : "");
  return h.net === 1 ? "about a pawn's worth of material" : `about ${h.net} points of material`;
}
const mates = (line, color) => { const m = line.at(-1); return !!m && m.color === color && m.san.endsWith("#"); };

/* ---------- what a move does, as phrases that follow "Nf3 ..." ---------- */
function deeds({ fen, uci, reply = [], mine, seed, last }) {
  const c = load(fen); if (!c) return [];
  const from = uci.slice(0, 2), to = uci.slice(2, 4), me = c.turn(), foe = other(me);
  const o = mine ? "your" : "their", e = mine ? `${SIDE[foe]}'s` : "your";
  const before = flipped(fen), mineLoose = c.inCheck() ? new Set() : loose(before, me);
  const reach = {}; for (const p of pieces(c)) if (p.color === foe && c.attackers(p.square, me).includes(from)) reach[p.square] = takeWith(c, from, p.square) > 0;
  let m; try { m = c.move({ from, to, promotion: uci[4] }); } catch { return []; }
  const after = c.fen(), no = +fen.split(" ")[5], out = [], add = (kind, ...say) => out.push({ kind, say: pick(say, seed) });
  const big = pieces(c).filter(p => !"pk".includes(p.type)).length, risk = take(c, to), check = c.inCheck();
  const own = NAME[m.promotion || m.piece];

  if (c.isCheckmate()) { add("mate", "is checkmate"); return out; }
  if (c.isStalemate()) { add("draw", "leaves no legal moves, so the game is a draw by stalemate"); return out; }
  if (c.isInsufficientMaterial()) { add("draw", "leaves too few pieces for either side to win, so the game is a draw"); return out; }
  if (m.promotion) add("promotion", `promotes the pawn to a ${own}`, `turns the pawn into a ${own}`);
  if (m.san.startsWith("O-O")) add("castle", `tucks ${o} king away and brings a rook toward the middle`, `gets ${o} king castled`);

  const wc = check ? " with check" : "";
  if (m.captured) {
    const what = NAME[m.captured], back = reply[0]?.captured && reply[0].to === to, can = c.attackers(to, foe).some(s => { const ok = tryMove(c, s, to); if (ok) c.undo(); return ok; });
    const same = VAL[m.captured] === VAL[m.piece];
    if (last?.captured && last.to === to) add("recapture", `takes back on ${to}${wc}`, `recaptures ${e} ${what} on ${to}${wc}`);
    else if (!can) add("free", `takes ${e} ${what} on ${to}${wc}, and nothing can take back`, `captures ${e} ${what} on ${to}${wc}, with no way for ${mine ? SIDE[foe] : "you"} to take back`);
    else if (same && back) add("trade", m.piece === m.captured ? `trades ${NAME[m.piece]}s${wc}` : `trades ${o} ${NAME[m.piece]} for ${e} ${what}${wc}`, m.piece === m.captured ? `swaps ${NAME[m.piece]}s${wc}` : `swaps ${o} ${NAME[m.piece]} for ${e} ${what}${wc}`);
    else add("capture", `takes ${e} ${what} on ${to}${wc}`, `captures ${e} ${what} on ${to}${wc}`);
  }
  const offered = risk - (m.captured ? VAL[m.captured] : 0) >= 2;
  if (offered) add("offer", `offers ${o} ${own} on ${to}`, `leaves ${o} ${own} on ${to} open to capture`);

  // What the moved piece now attacks that it didn't before.
  const now = check ? null : flipped(after), hits = [];
  if (now && !risk) for (const p of pieces(now)) if (p.color === foe && p.type !== "k" && now.attackers(p.square, me).includes(to) && !reach[p.square] && takeWith(now, to, p.square) > 0) hits.push(p);
  hits.sort((a, b) => VAL[b.type] - VAL[a.type]);
  if (hits.length > 1) add("fork", `attacks ${e} ${NAME[hits[0].type]} on ${hits[0].square} and ${NAME[hits[1].type]} on ${hits[1].square} at the same time`, `hits two targets at once: ${e} ${NAME[hits[0].type]} on ${hits[0].square} and ${NAME[hits[1].type]} on ${hits[1].square}`);
  if (check && !m.captured) add("check", `puts ${e} king in check`, `gives check`);
  if (hits.length === 1) {
    const h = hits[0], bare = !c.isAttacked(h.square, foe);
    add("threat", `attacks ${e} ${bare ? "unprotected " : ""}${NAME[h.type]} on ${h.square}`, `goes after ${e} ${bare ? "unprotected " : ""}${NAME[h.type]} on ${h.square}`);
  }
  if (!risk && !m.captured && mineLoose.has(from)) add("escape", `moves ${o} ${NAME[m.piece]} out of danger`, `gets ${o} ${NAME[m.piece]} to a safer square`);
  else if (!m.captured) {
    const still = loose(c, me), saved = [...mineLoose].filter(s => s !== from && !still.has(s)).sort((a, b) => VAL[c.get(b)?.type] - VAL[c.get(a)?.type])[0];
    if (saved && c.get(saved)) add("guard", `deals with the threat to ${o} ${NAME[c.get(saved).type]} on ${saved}`, `makes sure ${o} ${NAME[c.get(saved).type]} on ${saved} is safe`);
  }
  const home = me === "w" ? "1" : "8";
  if (!m.captured && no <= 14 && from[1] === home && ((m.piece === "n" && "bg".includes(from[0])) || (m.piece === "b" && "cf".includes(from[0]))) && to[1] !== home) add("develop", `develops ${o} ${own}`, `brings ${o} ${own} into the game`, `gets ${o} ${own} off its starting square`);
  if (m.piece === "p" && !m.captured && no <= 8 && ["d4", "e4", "d5", "e5"].includes(to)) add("center", "puts a pawn in the center", "claims space in the center");
  const pawns = pieces(c).filter(p => p.type === "p");
  if (m.piece === "r" && !m.captured && from[0] !== to[0] && !pawns.some(p => p.square[0] === to[0])) add("file", `puts ${o} rook on the open ${to[0]}-file`, `claims the open ${to[0]}-file for ${o} rook`);
  if (m.piece === "p" && !m.promotion && big <= 6) {
    const ahead = r => me === "w" ? r > +to[1] : r < +to[1], left = me === "w" ? 8 - to[1] : to[1] - 1;
    if (left <= 4 && !pawns.some(p => p.color === foe && Math.abs(p.square.charCodeAt(0) - to.charCodeAt(0)) <= 1 && ahead(+p.square[1]))) add("passer", `pushes ${o} passed pawn, now ${left} ${left === 1 ? "square" : "squares"} from promoting`, `moves ${o} passed pawn closer, with ${left} ${left === 1 ? "square" : "squares"} to go`);
  }
  const mid = s => Math.max(Math.abs(s.charCodeAt(0) - 100.5), Math.abs(+s[1] - 4.5));
  if (m.piece === "k" && !m.captured && big <= 4 && mid(to) < mid(from)) add("king", `brings ${o} king toward the center`, `walks ${o} king closer to the middle`);
  return out;
}

/* ---------- sentences ---------- */
const pc = n => Math.round(n) + "%";
function chances(before, now, seed, brief) {
  if (!Number.isFinite(before) || !Number.isFinite(now)) return "";
  const a = Math.round(before), b = Math.round(now), d = b - a;
  if (Math.abs(d) < 3) return brief ? "" : pick([`Your winning chances stay around ${b}%.`, `You're still at about ${b}% to win.`, `That leaves your winning chances near ${b}%.`], seed);
  return d > 0 ? pick([`Your winning chances go up from ${a}% to ${b}%.`, `That lifts your winning chances from ${a}% to ${b}%.`], seed)
    : pick([`Your winning chances drop from ${a}% to ${b}%.`, `That takes your winning chances from ${a}% down to ${b}%.`], seed);
}
const join = (...s) => s.filter(Boolean).join(" ");

function played(x, seed) {
  const { fen, san, uci, after, mine, color, grade, before, now, best, reply, gap, mistake, chance } = x;
  const him = SIDE[color], foe = other(color), c = load(after), start = load(fen);
  if (c?.isCheckmate()) return mine ? `${san} is checkmate. You won the game.` : `${san} is checkmate, and that ends the game.`;
  if (c?.isDraw() && (c.isStalemate() || c.isInsufficientMaterial())) return c.isStalemate() ? `${san} leaves no legal moves, so the game is a draw by stalemate.` : `${san} leaves too few pieces to checkmate, so the game is a draw.`;
  if (start && start.moves().length === 1) return join(`${san} was ${mine ? "your" : him + "'s"} only legal move${start.inCheck() ? " to get out of check" : ""}.`, chances(before, now, seed, true));

  const full = [{ san, uci, fen: after, color, to: uci.slice(2, 4), ...(({ captured, promotion }) => ({ captured, promotion }))(moveOf(fen, uci)) }, ...reply];
  const r = reply[0], swing = chances(before, now, seed);
  if (BAD.includes(grade)) {
    const lost = haul(full, foe, 1), bestNet = best.length ? netOf(best, color) : 0, fair = lost && bestNet > -lost.net;
    const hadMate = mistake?.kind === "Missed checkmate" || mates(best, color), missed = best.length ? haul(best, color) : null;
    const missedReal = missed && missed.net > netOf(full, color, 1);
    const via = r && r.san !== best[0]?.san ? r.san : "";
    // The move took something and is simply taken back: judge the exchange as a whole.
    const back = !!(full[0].captured && r?.captured && r.to === full[0].to), given = lost && words(lost);
    const swap = back && !lost && VAL[full[0].captured] === VAL[r.captured] ? (full[0].captured === r.captured ? NAME[r.captured] + "s" : `${mine ? "your" : "their"} ${NAME[r.captured]} for ${mine ? SIDE[foe] + "'s" : "your"} ${NAME[full[0].captured]}`) : "";
    if (mine) {
      if (hadMate && !mates(full, color)) return join(mistake?.bestMate ? `You had a forced checkmate in ${mistake.bestMate} here, and ${san} lets it slip.` : `You had a forced checkmate here, and ${san} lets it slip.`, chances(before, now, seed, true));
      if (mistake?.kind === "Walked into checkmate" || mates(reply, foe)) return join(`After ${san}, ${SIDE[foe]} can force checkmate${via ? `, starting with ${via}` : ""}.`, pick(["Check on your king first when it's under pressure.", "Look for checks against your king before moving."], seed));
      if (fair) {
        let s;
        if (back) s = /^about /.test(given) ? `${SIDE[foe]} takes back on ${r.to}${via ? ` with ${via}` : ""}, and you come out ${given} behind.`.replace("about a pawn's worth of material behind", "about a pawn behind").replace(" of material", "")
          : `${san} gives up ${given} once ${SIDE[foe]} takes back${via ? ` with ${via}` : ""}.`;
        else if (r?.captured) {
          const guarded = replyCanBeTaken(r), sq = r.to, moved = sq === uci.slice(2, 4);
          s = lost.net === VAL[r.captured] && !guarded && !load(after)?.isAttacked(sq, color) ? `Your ${NAME[r.captured]} on ${sq} is left unprotected${moved ? " there" : ""}, and ${SIDE[foe]} can take it${via ? ` with ${via}` : ""}.`
            : `${SIDE[foe]} can take your ${NAME[r.captured]} on ${sq}${via ? ` with ${via}` : ""}${lost.net === VAL[r.captured] ? "" : ` and come out ahead by ${words(lost)}`}.`;
        } else s = pick([`${san} lets ${SIDE[foe]} win ${words(lost)}${via ? `, starting with ${via}` : ""}.`, `${via ? `After ${via}, ` : ""}${SIDE[foe]} can win ${words(lost)}.`], seed);
        return join(s, chances(before, now, seed, true));
      }
      if (missedReal) return join(pick([`You had a chance to win ${words(missed)} here, and ${san} passes it up.`, `You could have won ${words(missed)} here, but ${san} lets it go.`], seed), chances(before, now, seed, true));
      if (grade === "miss") return join(chance ? `${SIDE[foe]}'s last move gave you a real chance${best[0] ? ` with ${best[0].san}` : ""}, and ${san} lets it go.` : `There was a much bigger chance here, and ${san} passes it up.`, chances(before, now, seed, true));
      if (swap) return join(pick([`${san} trades ${swap} evenly, but the trade helps ${SIDE[foe]}.`, `${san} is an even trade, ${/ for /.test(swap) ? swap : swap.slice(0, -1) + " for " + swap.slice(0, -1)}, but it works out better for ${SIDE[foe]}.`], seed), swing);
      const took = VAL[full[0].captured] || 0, risky = c ? [...loose(c, color)].filter(q => q !== full[0].to || take(c, q) > took).sort((a, b) => VAL[c.get(b).type] - VAL[c.get(a).type]) : [];
      const old = risky.length ? looseBefore(fen, color) : null, fresh = risky.find(q => q === full[0].to || !old.has(q)), at = q => `your ${NAME[c.get(q).type]} on ${q}`;
      if (fresh) return join(`${san} leaves ${at(fresh)} open to capture.`, swing);
      if (risky.length) return join(`${at(risky[0]).replace("your", "Your")} was already in danger, and it still is after ${san}.`, swing);
      return join(lost || c && loose(c, color).size ? `There was something better than ${san}.` : pick([`${san} doesn't lose any material right away, but there was something better.`, `Nothing is lost right away after ${san}, but it isn't the best use of your turn.`, `${san} keeps the material the same, but a stronger move was available.`], seed), swing);
    }
    const slip = { blunder: `${him} blundered`, mistake: `${him} made a mistake`, inaccuracy: pick([`A small slip by ${him}`, `${him} slipped a little`], seed), miss: `${him} missed a chance` }[grade];
    if (hadMate && !mates(full, color)) return join(`${him} had a forced checkmate and missed it.`, chances(before, now, seed, true));
    if (mates(reply, foe)) return `${slip}: you can force checkmate, starting with ${r.san}.`;
    if (fair) {
      const free = r?.captured && !back && lost.net === VAL[r.captured];
      return join(free ? `${slip}: you can win the ${NAME[r.captured]} on ${r.to} with ${r.san}.` : `${slip}: you can win ${words(lost)}, starting with ${r.san}.`, chances(before, now, seed, true));
    }
    if (missedReal) return join(`${him} could have won ${words(missed)} here and let it go.`, chances(before, now, seed, true));
    if (grade === "miss") return join(`${him} missed a chance${best[0] ? ` to play ${best[0].san}` : ""}.`, chances(before, now, seed, true));
    if (swap) return join(`${slip}: trading ${swap} with ${san} works out better for you.`, swing);
    return join(`${slip} with ${san}.`, swing);
  }

  const wobble = grade !== "good" && (mine ? now < before : now > before) || Math.abs(now - before) < 3;
  const level = wobble ? pick([`You're at about ${pc(now)} to win.`, `Your winning chances are about ${pc(now)}.`, `That leaves your winning chances near ${pc(now)}.`], seed) : swing;
  const did = deeds({ fen, uci, reply, mine, seed, last: x.last }), subject = mine ? san : `${him}'s ${san}`;
  const main = did[0], extra = did.slice(1).find(d => !["offer", "center", "king"].includes(d.kind) && !(main.kind === "trade" && d.kind === "develop") && !(main.kind === "fork" && d.kind === "threat"));
  const safe = !did.some(d => d.kind === "offer") || !main;
  let first = main ? `${subject} ${main.say}` : "", second = "";
  if (!safe && Math.abs(now - before) < 5) second = mine && now >= 40 && grade !== "good" ? `It works: your winning chances hold at about ${pc(now)}.` : "";
  if (grade === "great" && gap >= 5) second = mine ? pick([`Every other move would have cost you at least ${Math.floor(gap)} points of winning chances.`, `Nothing else came close: the next best move costs ${Math.round(gap)} points of winning chances.`], seed) : gap >= 10 ? `It was the only good move ${him} had.` : "";
  if (main && extra && !second) first += main.say.includes(" and ") || main.say.includes(",") ? `. It also ${extra.say}` : ` and ${extra.say}`;
  else if (main && !second && mine && main.kind === "trade" && now >= 80) second = "Trading pieces makes a winning position simpler.";
  else if (main && !second && !mine && ["threat", "fork"].includes(main.kind)) second = pick(["Make sure you have an answer.", "Keep an eye on that."], seed);
  if (main) return join(first + ".", second || (!wobble && Math.abs(now - before) >= 5 ? swing : ""));

  if (!mine) return join(pick([`${him} plays ${san}.`, `${san} is ${him}'s choice.`, `${him} goes with ${san}.`], seed), second || level);
  if (second) return join(`${san} was the move to find.`, second);
  const base = { best: [`${san} is the strongest move here.`, `You found the best move with ${san}.`, `Nothing beats ${san} here.`],
    great: [`${san} was the move to find.`], excellent: [`${san} is about as good as it gets here.`, `${san} is a strong move, very close to the best.`],
    good: [`${san} is a fine move, though not the very best.`, `${san} is a reasonable choice, with something slightly better available.`] }[grade] || [`You played ${san}.`];
  return join(pick(base, seed), level);
}
// Pieces of `color` that were already in danger before this move.
export function looseBefore(fen, color) { const c = load(fen); return !c || c.inCheck() ? new Set() : loose(flipped(fen), color); }
function moveOf(fen, uci) { const c = load(fen); try { return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return {}; } }
// Can the piece that just captured be taken back?
function replyCanBeTaken(r) { const c = load(r.fen); return !!c && c.attackers(r.to, c.turn()).some(s => { const ok = tryMove(c, s, r.to); if (ok) c.undo(); return ok; }); }

function better({ fen, uci, after, mine, color, before, best, reply, mistake, last }, seed) {
  const b = best[0]; if (!b || b.uci === uci) return null;
  const lead = mine ? b.san : `${SIDE[color]}'s best was ${b.san}. It`;
  if (mistake?.bestMate && mistake.bestSan === b.san) return mistake.bestMate === 1 ? `${lead} is checkmate.` : `${lead} forces checkmate in ${mistake.bestMate}.`;
  if (mates(best, color)) return best.length === 1 ? `${lead} is checkmate.` : `${lead} forces checkmate.`;
  const did = deeds({ fen, uci: b.uci, reply: best.slice(1), mine, seed, last });
  const full = [{ ...moveOf(fen, uci), fen: after, color, to: uci.slice(2, 4) }, ...reply], won = haul(best, color), lost = haul(full, other(color), 1);
  const hold = mine && before >= 15 ? pick([`It keeps your winning chances around ${pc(before)}.`, `With it, your winning chances are about ${pc(before)}.`], seed) : "";
  const main = did[0]?.say;
  if (won && won.net > netOf(full, color, 1)) {
    if (main && ["free", "capture", "recapture"].includes(did[0].kind) && words(won) === an(b.captured)) return join(`${lead} ${main}.`, hold);
    return join(`${lead} ${main && ["fork", "threat", "check"].includes(did[0].kind) ? main + ", and " : ""}wins ${words(won)}${b.captured ? "" : " over the next few moves"}.`, hold);
  }
  const saves = lost && netOf(best, color) >= 0 ? `avoids losing ${words(lost)}` : "";
  if (main) return join(`${lead} ${main}${saves ? (/,| and /.test(main) ? `. It also ${saves}` : ` and ${saves}`) : ""}.`, hold);
  if (saves) return join(`${lead} ${saves}.`, hold);
  return mine ? join(`${b.san} keeps more of your chances.`, hold) : `${SIDE[color]}'s best was ${b.san}.`;
}

// Did this move offer a knight, bishop, rook or queen for clearly less? Returns the piece offered, or null.
export function sacrifice(fen, uci, after, color) {
  const c = load(after); if (!c || c.isGameOver() || uci[4]) return null;
  const took = VAL[moveOf(fen, uci).captured] || 0, to = uci.slice(2, 4), old = looseBefore(fen, color), start = load(fen), checked = !!start?.inCheck();
  // Leaving a piece hanging only counts as a choice if you weren't answering a check or saving something bigger.
  const most = Math.max(0, ...[...old].map(q => VAL[start.get(q)?.type] || 0));
  const from = uci.slice(0, 2), doomed = old.has(from) && !canEscape(start, from);
  // A piece for two pawns is still a sacrifice: a pawn can take it, so pawns are all you get back.
  const forPawns = sq => took <= 1 && c.attackers(sq, other(color)).some(q => c.get(q).type === "p");
  return pieces(c).filter(p => p.color === color && VAL[p.type] >= 3 && (p.square === to ? !doomed : !checked && (!old.has(p.square) || VAL[p.type] === most)))
    .map(p => ({ piece: NAME[p.type], sq: p.square, net: take(c, p.square) - took })).filter(s => (s.net >= 2 || s.net === 1 && forPawns(s.sq)) && !repaid(c, s.sq, s.net)).sort((a, b) => b.net - a.net)[0] || null;
}
// A piece that was lost wherever it went isn't much of an offer.
function canEscape(c, from) {
  return c.moves({ square: from, verbose: true }).some(m => { c.move(m); const risk = take(c, m.to); c.undo(); return risk <= (m.captured ? VAL[m.captured] : 0); });
}
// It isn't a sacrifice either if, whoever takes the piece, you can take at least as much somewhere else right away.
function repaid(c, sq, net) {
  return c.moves({ verbose: true }).filter(m => m.to === sq && m.captured).every(m => {
    c.move(m);
    const back = c.moves({ verbose: true }).some(x => x.captured && x.to !== sq && takeWith(c, x.from, x.to) >= net);
    c.undo(); return back;
  });
}
// Does this reply simply win a piece?
export const freebie = (fen, uci) => { const c = load(fen); return !!c && takeWith(c, uci.slice(0, 2), uci.slice(2, 4)) >= 2; };
function special({ grade, mine, color, sac, now, san }) {
  const foe = SIDE[other(color)], him = SIDE[color];
  if (grade === "brilliant" && sac) return mine
    ? `You offered your ${sac.piece} on ${sac.sq}, and it works. ${foe} can take it, but your winning chances still sit at about ${pc(now)}.`
    : `${him} offered their ${sac.piece} on ${sac.sq}, and the sacrifice is sound.`;
  if (grade === "tricky") return mine
    ? `There was a slightly stronger move, but ${san} sets a real problem: ${foe} has only one good reply.`
    : `${san} isn't their best, but there's only one good way for you to answer it.`;
  return "";
}

export function describe(x) {
  const san = String(x?.san ?? "This move");
  const safe = { ...x, san, best: Array.isArray(x?.best) ? x.best : [], reply: Array.isArray(x?.reply) ? x.reply : [], mistake: x?.mistake ?? null };
  let seed = 0; try { seed = +safe.fen.split(" ")[5] + (safe.color === "b" ? 1 : 0) || 0; } catch { /* keep 0 */ }
  const out = { text: x?.san ? `${safe.mine ? "You" : SIDE[safe.color] || "Your opponent"} played ${san}.` : "No comment on this move.", better: null };
  try { out.text = special(safe) || played(safe, seed) || out.text; } catch { /* keep the plain text */ }
  try { out.better = better(safe, seed); } catch { /* no suggestion */ }
  return out;
}
