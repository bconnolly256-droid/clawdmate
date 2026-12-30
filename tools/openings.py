"""Builds openings.js from the Lichess opening list (https://github.com/lichess-org/chess-openings, CC0).
Usage: python tools/openings.py FOLDER_WITH_TSV_FILES   (needs python-chess)"""
import base64, json, pathlib, re, sys
import chess

def key(board):  # must match keyOf() in book.js
    s = board.board_fen() + (" w" if board.turn else " b")
    a, b = 0xDEADBEEF, 0x41C6CE57
    for ch in s.encode():
        a = ((a ^ ch) * 2654435761) & 0xFFFFFFFF
        b = ((b ^ ch) * 1597334677) & 0xFFFFFFFF
    a ^= b >> 15; b ^= a >> 13
    return base64.b64encode((a << 16 | b & 0xFFFF).to_bytes(6, "big")).decode()

named, seen = {}, set()
for f in "abcde":
    for row in (pathlib.Path(sys.argv[1]) / f"{f}.tsv").read_text("utf8").splitlines()[1:]:
        _, name, pgn = row.split("\t")
        board = chess.Board()
        for san in pgn.split():
            if re.match(r"\d+\.", san): continue
            board.push_san(san); seen.add(key(board))
        named.setdefault(key(board), name)
by = {"": sorted(seen - named.keys())}
for k, n in sorted(named.items(), key=lambda x: (x[1], x[0])): by.setdefault(n, []).append(k)
text = "\n".join(f"{n}|{''.join(ks)}" for n, ks in by.items())
out = pathlib.Path(__file__).resolve().parent.parent / "openings.js"
out.write_text("// Made by tools/openings.py from the Lichess opening list (CC0). One opening per line: name|position keys, 8 characters each.\nexport default " + json.dumps(text, ensure_ascii=False) + ";\n", "utf8")
print(len(seen), "positions,", len(named), "named,", len(by) - 1, "different names,", out.stat().st_size, "bytes")
