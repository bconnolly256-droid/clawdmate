# How the parts fit (plain ES modules, no build step, no new dependencies)

Shared rules
- Use the tokens and base classes in style.css; put a module's own CSS in its own file (board.css, practice.css, stats.css). Don't edit files you don't own.
- Layout must work from 340px to 1400px wide, touch and keyboard. The app is always dark (color-scheme in style.css). 44px targets.
- Names and any text from chess.com go in with textContent or esc(); links only if they start with https://www.chess.com/.
- Plain words, sentence case, no emoji, no invented facts. The user is a casual player.
- `Review` and `Mistake` are the objects reviewGame() builds in review.js. Win chances (`win`, `before`, `after`) are 0-100 from the USER's side.

board.js  (owner: board)
  export class Board {
    constructor(host)                      // builds inside host: eval bar + 8x8 board + promotion picker
    set({fen, flip, last, win, arrows, movable, onMove, hint})
      // flip: true = Black at bottom. last: uci or null. win: 0-100 for the user, or null to hide the bar.
      // arrows: [{uci, kind:"best"|"bad"}]. movable: true = side to move may move (legal moves from chess.js), else read-only.
      // onMove(uci): called for a legal move; the board does NOT apply it, the caller calls set() again. hint: a square to outline, e.g. "e2".
  }
  export class Graph { constructor(host, onSeek); set({win, marks:[{i, severity:"blunder"|"mistake"}], at, color}) }
      // win: array (null = not computed yet) indexed by ply (0 = start). Press/drag/arrow keys scrub: onSeek(i).

practice.js  (owner: practice)
  export class Drill { constructor(board, panelHost, {onSolved(mistake, firstTry), onNext, nextLabel, onPlay(fen)}); open(mistake, {context}); close() }
      // "find the better move" for ONE mistake. Used by the Review screen and by Practice. context: a line of text such as "Move 14 against bob".
  export function due(mistakes) / record(mistake, ok) / progress(mistakes)   // spaced repetition, localStorage, keyed by mistake.id
  export function mountPractice(host, {getReviews, getFocus, playFrom(fen)}) -> { refresh(), setKind(habitKey) }

play.js  (owner: practice)
  export class PlayOn { constructor(board, panelHost, {rating, onExit}); open(fen); close() }   // play out a position against Stockfish, near the user's level

stats.js  (owner: stats)
  export function mountGames(host, {onOpen(url)}) -> { set({games, reviews, busyUrl}) }  // games: raw chess.com objects, newest first; reviews: Map url -> Review
  export function mountProgress(host, {onPractice(key), onSee(url, ply), onFocus(key)}) -> { set({reviews, total, focus}) }   // reviews: array of Review, newest first; total: how many are queued

app.js, index.html, store.js  (owner: main)  -> loading games, review queue, Review screen, navigation

# Guided review (version 3 of the review data)
(VERSION in review.js is bumped whenever saved reviews must be redone.)

Every move, by both sides, gets a grade and one or two sentences of feedback.

grades (string): "great" | "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "miss" | "blunder" | "forced"
  The aim is to agree with chess.com's Game Review. Its published cut-offs are ours too: 2, 5, 10 and 20 points of winning chances, on a curve that depends on the
  player's rating (slopeFor). chess.com doesn't publish that curve, nor limits for great, miss and tricky, so those are estimates: change them only against real chess.com labels.
  brilliant = a real piece sacrifice, not a trade, in a game that isn't already won; great = the only good move, not just taking a free piece or a recapture;
  miss = passing up a real chance with a move that does no harm itself; tricky = an OK move that's hard to answer; forced = only legal move.
  The engine forgets earlier positions before each search, so the same game always gets the same grades.
  Version 13: a drop of 20+ is only a blunder if the move loses material or allows mate (chess.com's wording), or costs 35+ points; otherwise it's a mistake. A move that lets
  a winning position slip without harm of its own is a miss. gradeAll() does all of this from saved numbers, so version 12 reviews are regraded without the engine.

Review gains
  grades[i], notes[i]    // i = index into review.moves
  lines[i]               // engine's best line from position i (before move i), array of uci, up to 8
  oppAccuracy, counts:{me:{grade:n}, opp:{grade:n}}

commentary.js  (owner: commentary)
  export function describe({fen, san, uci, after, mine, color, grade, before, now, best, reply, gap, mistake}) -> {text, better}
    // fen/after: FEN before/after the move. mine: true if the user played it. color: "w"|"b", the side that moved.
    // before/now: the USER's winning chances 0-100 before/after. best: lineOf() objects from `fen` (engine's line).
    // reply: lineOf() objects from `after` (what the engine expects next). gap: points the 2nd best move would have cost the mover, or null.
    // mistake: the Mistake object for this move if there is one (its `why` is already checked), else null.
    // text: feedback on the move played. better: why best[0] is a good move, shown when the user presses "Best" (null if they played it).

stats.js  mountGames.set() may now get 100+ games, of which only some are reviewed; also {onMore, hasMore} for a "Show more games" button.

# Book moves (review version 10)
book.js  lookup(fen) -> undefined (not book) | "" (book, unnamed position) | opening name.  addBook(review) runs last in reviewGame(), needs no engine,
  and sets grade "book", names[i] (the opening's name so far) and bookEnd (plies until the last book position). Moves that lose 10+ points keep their bad grade.
openings.js is generated: python tools/openings.py FOLDER_WITH_LICHESS_TSV_FILES
upgrade(review) in review.js brings saved reviews up to date without re-running the engine (9: book moves, 10: parts of the game and opening names,
  11: winning chances by rating). After that, review.stale = true: fine to show and learn from, but app.js reviews the game again in the background when nothing else is waiting.
Reviews also keep cp and second (engine scores of the best and second-best move from the user's side), base, inc and siteAccuracy, so a later change of rules may not need the engine.
siteAccuracy is chess.com's own number, there only if the player ran Game Review on that game. Show it instead of our estimate, but never mix the two in an average.

# Coaching across games
The point of the app is to help the player improve, not to recite engine moves: name the habit, give them a question to ask at the board, show where it happened before.
coach.js reads saved reviews only (no engine, no new saved fields, so a change here needs no VERSION bump).
  HABITS[key] = {name, title, ask, how}. habitOf(mistake) -> {key, piece}: what led to it (moved into danger, ignored a threat, unguarded something...), finer than mistake.kind.
  study(reviews) -> {games, habits}: every habit with its hits, highest weight first: cost, with recent games counting more, one awful game capped, and mistakes in already decided games counting a quarter. Memoized.
  focus = {key, since}, per user in localStorage. Set automatically after the first batch of reviews (8+ games); the player can change it on Progress. since splits games into before/after, so progressOn() can say whether it's working.
  portrait(study) -> [{good, size, title, text}]: strengths and weak spots, each counted from the games and left out when there's too little data.
Anything that says "better" or "worse" needs a fair number of games on both sides; keep it that way.

# Memory and the home screen
memory.js keeps one small entry per reviewed game for good ("mem|user" in the same store), so what he knows outlives the 30 loaded games. Pure functions; app.js saves through change() in store.js.
  remember(saved, reviews) -> memory. mistakes(memory): the main recurring mistakes. style, latest, journal, profile: what he says about the player. Every sentence is counted from entries.
  If habitOf() starts sorting mistakes differently, raise READ in memory.js so remembered games are read again.
home.js: the first screen. mountHome(host, {onReview, onSee, onPractice, onProgress}) -> { set(state) }; only redraws what changed, never under a finger.
start() in app.js shows the saved games first and asks chess.com afterwards. index.html preloads every module: keep that list in step with the imports.
sw.js serves the engine from its saved copy, so a new engine needs a new file name.

# Keeping it calm
One clear thing per screenful; the rest sits behind a row that says in one line what's inside. tuck() in stats.js builds that row, and open rows stay open when a screen redraws. Fold content, don't remove it.
On the game pages the same idea uses .rv-fold and .rv-row (folds) and .rv-plain (quiet text buttons) in app.css. The comment bubble reserves room for the game's longest comment, so the board and Next never move.

# The menu
menu.js + menu.css: on phones a <dialog> that slides in from the right, holding the links (#nav), the player and the sound button; from 860px wide the same elements move into the header.
It closes on a choice, a tap beside it, the X, Escape or a flick to the right.

# Phones
style.css sets touch-action: manipulation on everything, which stops fast taps from zooming. Don't add maximum-scale or user-scalable=no: pinch zoom has to keep working.

# The little guy
buddy.js + buddy.css own how he looks and moves; the screens only call avatar(mood), setMood(e, mood), act(e, name) and look(e, x, y).
Moods: happy, calm, wow, sly, oops, think, sleepy. Acts: cheer, dance, hop, wave, nod, shake, wince. He never moves the layout, never blocks a tap, and holds still under prefers-reduced-motion.
