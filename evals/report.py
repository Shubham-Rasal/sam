#!/usr/bin/env python3
"""Put runs/<set> together: per setup and per task. Writes runs/<set>/summary.json and prints tables. usage: report.py [set]"""
import json, sys, random
from pathlib import Path
from statistics import mean, median
EV = Path(__file__).resolve().parent; sys.path.insert(0, str(EV)); from tasks import TASKS
SET = sys.argv[1] if len(sys.argv) > 1 else 'main'; R = EV/'runs'/SET
ARMS = ['claude-none', 'claude-sam', 'claude-hyperframes', 'claude-remotion', 'codex-none', 'codex-sam', 'codex-hyperframes']
J = lambda p: json.loads(p.read_text()) if p.exists() else None
rows = []
for t in TASKS:
    jd = {w: J(R/'judge'/f"{t['id']}.{w}.json") or {} for w in ('claude', 'codex')}
    for a in ARMS:
        r = J(R/a/t['id']/'run.json')
        if not r: continue
        g = (J(R/a/t['id']/'grade.json') if r['made'] else None) or dict(score=0, passed=False, checks=[])
        v = [jd[w][a] for w in jd if a in jd[w]]
        rows.append(dict(arm=a, task=t['id'], style=t['style'], made=r['made'], passed=g['passed'], checks=g['score'], failed=[c['name']+': '+c['why'] for c in g['checks'] if not c['ok']], secs=r['secs'], late=r['late'], cost=r['cost'], input=r['input'], cached=r['cached'], output=r['output'], tools=r['tools'], kit_calls=r.get('kitCalls', 0),
                         brief=mean(x['brief'] for x in v) if v else (None if r['made'] else 1), look=mean(x['look'] for x in v) if v else (None if r['made'] else 1), by={w: jd[w][a] for w in jd if a in jd[w]}))
def boot(d, n=4000):
    rng = random.Random(0); s = sorted(mean(rng.choices(d, k=len(d))) for _ in range(n)); return round(s[int(.025*n)], 3), round(s[int(.975*n)], 3)
arms = {}
for a in ARMS:
    x = [r for r in rows if r['arm'] == a]
    if not x: continue
    lk = [r['look'] for r in x if r['look'] is not None]; br = [r['brief'] for r in x if r['brief'] is not None]
    arms[a] = dict(n=len(x), made=sum(r['made'] for r in x), passed=sum(r['passed'] for r in x), checks=round(mean(r['checks'] for r in x), 4), look=round(mean(lk), 2) if lk else None, brief=round(mean(br), 2) if br else None, secs=round(median(r['secs'] for r in x)), late=sum(r['late'] for r in x), cost=round(sum(r['cost'] or 0 for r in x), 2) or None, output=round(mean(r['output'] for r in x)), used_kit=sum(r['kit_calls'] > 0 for r in x))
pairs = {}
for a, b in [('claude-sam', 'claude-none'), ('codex-sam', 'codex-none'), ('claude-sam', 'claude-hyperframes'), ('codex-sam', 'codex-hyperframes'), ('claude-sam', 'claude-remotion'), ('claude-hyperframes', 'claude-none'), ('codex-hyperframes', 'codex-none'), ('claude-remotion', 'claude-none'), ('codex-none', 'claude-none')]:
    A, B = ({r['task']: r for r in rows if r['arm'] == q} for q in (a, b)); k = sorted(A.keys() & B.keys())
    if len(k) < 2: continue
    p = dict(n=len(k)); 
    for m in ('checks', 'look', 'brief'):
        d = [A[t][m]-B[t][m] for t in k if A[t][m] is not None and B[t][m] is not None]
        if d: p[m] = dict(diff=round(mean(d), 3), ci=boot(d), win=sum(x > 1e-9 for x in d), lose=sum(x < -1e-9 for x in d), tie=sum(abs(x) <= 1e-9 for x in d))
    p['passed'] = dict(only_first=sum(A[t]['passed'] and not B[t]['passed'] for t in k), only_second=sum(B[t]['passed'] and not A[t]['passed'] for t in k)); pairs[f'{a} vs {b}'] = p
agree = [(r['by']['claude']['look'], r['by']['codex']['look'], r['arm'].split('-')[0]) for r in rows if len(r['by']) == 2]
bias = {j: {g: round(mean(x[i] for x in agree if x[2] == g), 2) for g in ('claude', 'codex') if any(x[2] == g for x in agree)} for i, j in enumerate(('claude', 'codex'))} if agree else {}
(R/'summary.json').write_text(json.dumps(dict(arms=arms, pairs=pairs, judge_look_by_agent=bias, rows=rows), indent=1, ensure_ascii=False))
print(f"{'setup':20} {'n':>3} {'made':>4} {'all ok':>6} {'checks':>7} {'brief':>6} {'look':>6} {'median':>7} {'late':>4} {'cost':>7} {'out tok':>8} kit")
for a, x in arms.items(): print(f"{a:20} {x['n']:3} {x['made']:4} {x['passed']:6} {x['checks']:7.1%} {x['brief'] or 0:6.2f} {x['look'] or 0:6.2f} {x['secs']:6}s {x['late']:4} {('$%.2f' % x['cost']) if x['cost'] else '-':>7} {x['output']:8} {x['used_kit']}")
print(); [print(k, json.dumps(v)) for k, v in pairs.items()]; print('judge look by agent', bias)
if '-v' in sys.argv:
    for r in rows: print(r['task'][:24].ljust(25), r['arm'].ljust(19), f"{r['checks']:.0%}".rjust(5), r['look'], '|', '; '.join(f[:110] for f in r['failed']))
