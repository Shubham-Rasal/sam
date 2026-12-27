"""promptfoo assertion: the measured checks for one video."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checks import grade
def get_assert(output, context):
    o = json.loads(output) if isinstance(output, str) else output; task = context['vars']['task']; v = o.get('video'); here = os.path.dirname(os.path.abspath(__file__))
    f = v and os.path.join(os.path.dirname(v), 'grade.json'); newest = max(os.path.getmtime(p) for p in [v, *(os.path.join(here, n) for n in ('checks.py', 'lib.py'))]) if v else 0
    if f and os.path.exists(f) and os.path.getmtime(f) > newest: g = json.load(open(f))   # already measured with these graders
    else:
        g = grade(task, v or '/nonexistent')
        if f: open(f, 'w').write(json.dumps(g, indent=1, ensure_ascii=False))
    bad = [f"{c['name']}: {c['why']}" for c in g['checks'] if not c['ok']]
    return {'pass': g['passed'], 'score': g['score'], 'reason': '; '.join(bad)[:900] or 'every check passed', 'namedScores': {'checks': g['score'], 'made': float(g['made'])},
            'componentResults': [{'pass': c['ok'], 'score': float(c['ok']), 'reason': f"{c['name']}: {c['why']}"[:300]} for c in g['checks']]}
