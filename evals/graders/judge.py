#!/usr/bin/env python3
"""Blind look at the pictures. For each task, two judges (Claude and Codex) see one contact sheet per setup, in a
shuffled order with no names, and score each 1-10 for how well it follows the brief and how good it looks.
Writes runs/<set>/judge/<task>.<judge>.json. Finished ones are kept. usage: judge.py [set] [jobs]"""
import json, os, random, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
EV = Path(__file__).resolve().parent.parent; sys.path[:0] = [str(EV), str(EV/'graders')]
from lib import Video, cv2, np
from tasks import TASKS
SET = sys.argv[1] if len(sys.argv) > 1 else 'main'; RUNS = EV/'runs'/SET; OUT = RUNS/'judge'; OUT.mkdir(parents=True, exist_ok=True)
ASK = """You are judging finished videos made by different editors from the same brief. You see only frames: each image is one editor's video as 12 frames in order, with the time in seconds under each. You cannot hear the sound, so do not judge it.

Brief: {brief}

The images are labelled {labels}. Score every one, using the whole scale and comparing them with each other:
- "brief": 1-10, how fully the picture does what the brief asks
- "look": 1-10, how good it looks to a professional video editor: type, layout, spacing, colour, motion you can infer, no glitches, nothing cut off or covering a face
Reply with JSON only: {{"A": {{"brief": n, "look": n, "note": "at most 15 words on what decided it"}}, ...}}"""

def sheet(video, out):
    v = Video(video); ts = np.linspace(.15, max(.2, v.dur-.15), 12); tall = v.h > v.w; W = 300 if tall else 420; H = round(W*v.h/v.w); cols = 6 if tall else 4; rows = 12//cols
    s = np.full((rows*(H+30), cols*(W+8), 3), 24, np.uint8)
    for i, t in enumerate(ts):
        y, x = i//cols*(H+30), i % cols*(W+8); s[y:y+H, x:x+W] = v.frame(t, (W, H)); cv2.putText(s, f'{t:.1f}s', (x+6, y+H+21), 0, .55, (230, 230, 230), 1, cv2.LINE_AA)
    cv2.imwrite(str(out), s, [cv2.IMWRITE_JPEG_QUALITY, 85])
def judge(t, who):
    f = OUT/f"{t['id']}.{who}.json"
    if f.exists(): return
    arms = sorted(p.parent.parent.name for p in RUNS.glob(f"*/{t['id']}/out.mp4"))
    if not arms or len(list(RUNS.glob(f"*/{t['id']}/run.json"))) < int(os.environ.get('EVAL_NEED', 7)): return   # judge a task only once every setup has had its go
    random.Random(f"{t['id']}{who}").shuffle(arms); L = [chr(65+i) for i in range(len(arms))]
    with tempfile.TemporaryDirectory(dir='/private/tmp') as d:
        for l, a in zip(L, arms): sheet(RUNS/a/t['id']/'out.mp4', Path(d)/f'{l}.jpg')
        q = ASK.format(brief=t['brief'], labels=', '.join(L))
        if who == 'claude': c = ['claude', '-p', q+'\n\nRead these image files first: '+', '.join(f'{l}.jpg' for l in L), '--model', 'claude-sonnet-5-6', '--effort', 'low', '--setting-sources', 'project', '--strict-mcp-config', '--disable-slash-commands', '--tools', 'Read', '--permission-mode', 'bypassPermissions', '--no-session-persistence']
        else: c = ['codex', 'exec', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '-s', 'read-only', '--disable', 'plugins', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="low"', *[x for l in L for x in ('-i', f'{d}/{l}.jpg')], '--', q+f"\n\nThe attached images are {', '.join(L)} in that order."]
        for k in range(3):
            r = subprocess.run(c, cwd=d, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=400); m = re.search(r'\{.*\}', r.stdout, re.S)
            try: j = json.loads(m[0]); f.write_text(json.dumps({a: j[l] for l, a in zip(L, arms)}, indent=1)); print(t['id'], who, {a: (j[l]['brief'], j[l]['look']) for l, a in zip(L, arms)}, flush=True); return
            except Exception as e: err = f'{e!r} {r.stdout[-200:]} {r.stderr[-200:]}'
        print('FAILED', t['id'], who, err, flush=True)
if __name__ == '__main__':
    with ThreadPoolExecutor(int(sys.argv[2]) if len(sys.argv) > 2 else 4) as ex: list(ex.map(lambda a: judge(*a), [(t, w) for t in TASKS for w in ('claude', 'codex')]))
