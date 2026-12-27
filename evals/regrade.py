#!/usr/bin/env python3
"""Grade every saved video again with the current graders. usage: regrade.py [set] [task prefixes...]"""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
EV = Path(__file__).resolve().parent; sys.path[:0] = [str(EV/'graders'), str(EV)]
from checks import grade
def one(p):
    f = p.parent/'grade.json'; old = json.loads(f.read_text())['score'] if f.exists() else None; g = grade(p.parent.name, p); f.write_text(json.dumps(g, indent=1, ensure_ascii=False)); return p.parent.parent.name, p.parent.name, old, g
if __name__ == '__main__':
    s = sys.argv[1] if len(sys.argv) > 1 else 'main'; ps = sorted(p for p in (EV/'runs'/s).glob('*/*/out.mp4') if not sys.argv[2:] or p.parent.name[:2] in sys.argv[2:])
    with ProcessPoolExecutor(4) as ex:
        for a, t, o, g in ex.map(one, ps):
            if o != g['score']: print(t, a, o, '->', g['score'], [c['name']+': '+c['why'][:80] for c in g['checks'] if not c['ok']])
    print('graded', len(ps))
