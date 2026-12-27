"""2. Window card on a grid: a talking take with dead air, then the same take without it."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ink_kit import *
from duck import duck

f = Film('hf-gaps', duration=10, bpm=120, seed=9)
b = f.b
# The take on one clock: (seconds, words) or (seconds, None) for a gap. The picture, captions and playhead all read from this.
TAKE = [(.6, ['SO THIS IS']), (.5, None), (.5, ['THE PART']), (.7, None), (.6, ['WHERE I']), (.6, None), (1.0, ['FORGET WHAT', 'I WAS SAYING'])]
PX, X0, CUTS, AGAIN = 600 / 4.5, -300, [5.0, 5.25, 5.5], 6.0

f.field('grid', grid=True)
f.field('brick', at=4.5, grid=True)
f.field('grid', at=8.75, grid=True)

# ---- what is in the window
WW, WH = 640, 760
R, x, t, k, parts, segs, gaps = random.Random(3), X0, 0, 0, '', [], []
for d, words in TAKE:
    w = d * PX
    if words:
        c = ['tomato', 'marigold', 'denim', 'kelly'][k]
        bars = ''.join(f'<rect x="{6 + i * 12}" y="{215 - h / 2:.0f}" width="7" height="{h:.0f}" fill="{C["cream"]}"/>' for i in range(int((w - 8) // 12)) for h in [18 + R.random() * 82])
        parts += g(ink(rr(2, 58, w - 4, 84, 8), c, 6) + line(f'M{w * .5:.0f} 60v80', 'ink', 3) + bars + ink(rr(2, 288, w - 4, 34, 6), 'butter', 5), x, 0, id=f'seg{k}')
        segs.append((t, d, sum(e for e, q in TAKE[:TAKE.index((d, words))] if not q))); k += 1
    else:
        parts += g(g(ink(rr(-w / 2 + 3, 58 - 190, w - 6, 84, 8), 'coffee', 5) + f'<path d="{rr(-w / 2 + 8, -127, w - 16, 74, 5)}" fill="none" stroke="{C["cream"]}" stroke-width="4" stroke-dasharray="9 9"/>'
                   + line(f'M{-w / 2 + 8} 25h{w - 16}', 'cream', 5), 0, 0, id=f'gap{len(gaps)}'), x + w / 2, 190)
        gaps.append((t, d))
    x += w; t += d
pic = (f'<rect x="-320" y="-380" width="640" height="372" fill="{C["denim"]}"/>' + ink(burst_path(250, 13, .7, 6), 'marigold', 7).replace('<path', '<path transform="translate(0 -190)"')
       + g(duck('host', 2.35), 0, -186, id='head')
       + g(ink(rr(-15, 0, 30, 90, 4), 'ink', 4) + ink(ell(0, -8, 32, 40), 'tomato', 7) + line('M-24 -18h48M-26 0h52', 'ink', 4), 196, -72)
       + f'<rect x="-320" y="-10" width="640" height="400" fill="{C["ink"]}"/>' + line('M-320 -10h640', 'ink', 9)
       + ''.join(f'<rect x="-306" y="{y}" width="612" height="{h}" rx="8" fill="#1d1a18"/>' for y, h in ((50, 100), (160, 110), (280, 50)))
       + parts + g(line('M0 30V345', 'marigold', 6) + ink('M-15 14h30v18l-15 16l-15 -16Z', 'marigold', 4), 0, 0, id='playhead')
       + g(inkline('M-34 4l24 26l46 -56', 'kelly', 18, 5), 215, 120, id='tick'))

f.scene(0, f.duration)
f.burst(120, 640, 340, at=-.3, fill='burst', points=11, inner=.45, sfx=None)
f.window(530, 800, WW, WH, pic, 'talk_v1.mov', at=-.18, id='win', sfx='whoosh', scale=1.16, moves=[dict(at=c, d=.05, y=9) for c in CUTS] + [dict(at=c + .05, ease='slap', y=-9) for c in CUTS])
bars = ''.join(g(f'<rect x="-6" y="-60" width="12" height="120" rx="5" fill="{C[("cream", "kelly", "cream", "marigold")[i % 4]]}"/>', -98 + i * 28, 0, id=f'bar{i}') for i in range(8))
f.window(850, 1290, 250, 160, f'<rect x="-125" y="-80" width="250" height="160" fill="{C["ink"]}"/>' + bars, None, 'wyellow', at=b(1), enter='pop', sfx='pop', id='pip')

f.scene(b(3.5), 4.5)
f.tag('dead air', 255, 1410, 1.9, 54, -5)
f.arrow('M270 1358C270 1270 360 1200 470 1130', (470, 1130), -42, at=2.05)
f.scene(5.0, f.duration)
for i, c in enumerate(CUTS):
    f.cue(c, 'slam', .8, i)
f.scene(8.75, f.duration)
f.burst(215, 1300, 195, at=8.85, points=11, inner=.6, sfx='ping')
f.lettering('YES!', 215, 1302, 120, at=8.95, font='display', fill='cream', rot=-8, depth=9, sfx=None)
f.scene(0, f.duration)
for x, y, p in ((1000, 300, 1.7), (75, 1080, 1.4), (75, 330, 2), (600, 1415, 1.6)):
    f.sparkle(x, y, 34, at=.2, period=p)

# ---- captions: heard with the gaps, then without
for start, keep in ((0, True), (AGAIN, False)):
    t = start
    for d, words in TAKE:
        for i, w in enumerate(words or []):
            f.caption(w, t + i * d / len(words), d / len(words))
        t += d if (words or keep) else 0
f.captions([('SAM CUTS', .5), ('THE GAPS', .75)], at=4.5)
f.caption('MUCH BETTER', 8.75, 1.25)

data = json.dumps(dict(segs=segs, gaps=gaps, cuts=CUTS, px=PX, x0=X0, again=AGAIN, total=sum(d for d, w in TAKE if w)))
f.js(f"const D={data};" + """
const {segs,gaps,cuts,px,x0,again,total}=D, len=4.5;
const gone=gaps.map((g,i)=>K.slap(t-cuts[i]));
segs.forEach((s,i)=>{let dx=0;gaps.forEach((g,j)=>{if(g[0]<s[0])dx-=g[1]*px*gone[j]});K.set('seg'+i,`translate(${dx} 0)`)});
gaps.forEach((g,i)=>{const d=t-cuts[i],p=K.clamp(d/.3),dx=gaps.slice(0,i).reduce((a,h,j)=>a-h[1]*px*gone[j],0);K.set('gap'+i,`translate(${dx} ${700*p*p-60*p}) rotate(${50*p})`)});
let ph=null,talk=false;
if(t<len){ph=t;talk=segs.some(s=>t>=s[0]&&t<s[0]+s[1])}
else if(t>=again){ph=Math.min(t-again,total);talk=t-again<total}
K.el('playhead').style.opacity=ph===null?0:1; if(ph!==null)K.set('playhead',`translate(${x0+ph*px} 0)`);
const u=K.twos(t),k=Math.round(u*12),r=K.rng(k*77+5),open=talk?.75+r()*.75:.55;
K.set('host-jaw',`scale(1 ${open})`);
const gap=t<len&&!talk, wake=t>=again+total;
K.set('host-eyes',`translate(${gap?0:(talk?(r()-.5)*3:0)} ${gap?-5:0}) scale(1 ${gap?.16:1})`);
K.set('head',`rotate(${gap?5:(talk?(k%2?2:-2):0)}) translate(0 ${gap?8:(talk?-(k%2)*7:0)})`);
for(let i=0;i<8;i++){const q=K.rng(k*31+i*7);K.set('bar'+i,`scale(1 ${talk?.2+q()*.95:.07})`)}
K.set('tick',`scale(${K.pop(u-5.95)})`);
const tt=K.el('win-title'); tt.textContent=t>=again?'talk_v2.mov':'talk_v1.mov';
""")
f.write()
