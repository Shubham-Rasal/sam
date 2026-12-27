"""1. Illustrated insert: two hours of film, two snips, one good bit."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ink_kit import *
from duck import duck

f = Film('hf-snip', duration=11, bpm=120, seed=5)
b = f.b

# ---- you filmed two hours
f.field('yellow')
f.scene(0, b(7))
f.burst(560, 960, 470, at=b(3), fill='cream', points=13, inner=.7, sfx='whoosh', gain=.4)
leg = lambda x: inkline(f'M0 0L{x} 560', 'coffee', 20, 7)
f.add(leg(-190) + leg(190) + leg(0), 480, 1010, at=-.3)
reel = lambda i: ink(ell(0, 0, 112), 'cream', 8) + ''.join(ink(ell(62 * math.cos(a), 62 * math.sin(a), 25), 'ink', 4) for a in (0, 2.09, 4.19)) + ink(ell(0, 0, 14), 'marigold', 5)
cam = (g(reel(1), -100, -232, id='r1') + g(reel(2), 130, -232, id='r2')
       + ink(rr(-355, -62, 110, 124, 10), 'ink', 7, 8) + ink(rr(-385, -84, 44, 168, 8), 'denim', 8)
       + ink(rr(-240, -130, 480, 260, 26), 'denim', 8, 14)
       + ink(rr(-206, -96, 190, 120, 12), 'cream', 6) + line('M-180 -62h120M-180 -36h80', 'ink', 6)
       + ink(ell(110, -20, 56), 'marigold', 7) + line('M110 -20l30 -34', 'ink', 8) + ink(ell(-180, 72, 14), 'tomato', 5) + ink(ell(-130, 72, 14), 'kelly', 5)
       + line('M-20 84h200M-20 104h200', 'ink', 5))
f.add(cam, 480, 950, at=-.25, loop=dict(sway=1.2, period=.5))
strip = 'M690 1010C900 1000 1010 1170 800 1235C560 1300 230 1180 180 1330C130 1480 560 1395 800 1430C1050 1470 1010 1630 760 1650C480 1670 300 1590 -90 1690'
film = (line(strip, 'ink', 108, 'style="stroke-linecap:butt"') + line(strip, 'coffee', 92, 'style="stroke-linecap:butt"')
        + line(strip, 'cream', 80, 'stroke-dasharray="9 13" style="stroke-linecap:butt"') + line(strip, 'coffee', 62, 'style="stroke-linecap:butt"')
        + line(strip, 'burst', 50, 'stroke-dasharray="66 12" style="stroke-linecap:butt"'))
f.draw(strip, film, 130, at=b(1), dur=2.3, sfx='riser', gain=.35)
f.lettering('YOU FILMED', 540, 325, 118, at=-.6, font='comic', fill='cream', rot=-3)
f.lettering('TWO HOURS', 540, 490, 215, at=b(2), rot=2, fill='tomato', fit=880)
f.sparkle(170, 640, 40, at=b(2)); f.sparkle(930, 700, 34, at=b(3), period=1.3)
f.js("const u=K.twos(t);K.set('r1',`rotate(${u*150})`);K.set('r2',`rotate(${u*150+40})`)")

# ---- Sam cuts the boring bits
S1, S2 = b(10), b(12)
f.field('tomato', at=b(7), wipe=False)
f.cue(b(7), 'thud', .7)
f.scene(b(7), b(15))
END = f.duration


def frame(pic, w=300, h=300):
    hole = ''.join(ink(rr(-w / 2 + 16 + i * w / 6, y, 26, 24, 5), 'cream', 0) for i in range(6) for y in (-h / 2 + 12, h / 2 - 36))
    return f'<rect x="{-w / 2 - 1}" y="{-h / 2}" width="{w + 2}" height="{h}" fill="{C["coffee"]}"/>' + line(f'M{-w / 2} {-h / 2}h{w}M{-w / 2} {h / 2}h{w}', 'ink', 8) + hole + pic


zz = lambda s: f'<text font-family="Permanent Marker" font-size="{s}" fill="{C["ink"]}" text-anchor="middle"'
dull = lambda: ink(rr(-132, -98, 264, 196, 8), 'burst', 6) + line('M-90 62h180', 'ink', 6) + f'{zz(96)} x="-24" y="34">Z</text>{zz(62)} x="46" y="-4">z</text>{zz(42)} x="86" y="-34">z</text>'
good = ink(rr(-132, -98, 264, 196, 8), 'denim', 6) + ink(burst_path(88, 10, .62, 4), 'marigold', 6) + ink('M-22 -34L38 0L-22 34Z', 'cream', 7)
edge = lambda x: line(f'M{x} -150v300', 'ink', 8)
f.field('blue', at=b(15))
f.burst(540, 1010, 520, at=b(15.5), end=END, points=14, inner=.66, sfx='crash', gain=.5)
# The good frame stays on screen from here to the end: the strip around it goes, then it grows.
f.add(frame(good), 540, 1150, enter='side', travel=1300, at=b(7) - .3, end=END, sfx='whoosh', id='keep',
      moves=[dict(at=S2 + .05, ease='pop', s=1.22, y=-10), dict(at=b(15.5), ease='pop', s=1.62, y=-130)], loop=dict(sway=1.5, period=2))
for x, side in ((-60, 0), (240, 0), (840, 1), (1140, 1)):
    cut = (S1, S2)[side]
    f.add(frame(dull()), x, 1150, enter='side', travel=1300, at=b(7) - .3, sfx=None,
          moves=[dict(at=cut, d=.12, x=(-26, 26)[side], rot=(-3, 3)[side]), dict(at=cut + .12, d=.5, ease='inBack', y=1300, x=(-120, 120)[side], rot=(-24, 24)[side])])
f.add(duck('sam', 3.5), 540, 775, at=b(7) - .3, moves=[dict(at=S1, d=.12, y=26), dict(at=S1 + .12, ease='slap', y=-26), dict(at=S2, d=.12, y=26), dict(at=S2 + .12, ease='slap', y=-26)])
half = lambda m: g(ink(ell(m * 34, -118, 50, 62), 'kelly', 9) + ink(ell(m * 34, -118, 26, 37), 'tomato', 7) + ink(poly((-15, -62), (15, -62), (17, 20), (m * -2, 232), (-17, 20)), 'cream', 8), id=f'blade{m}')
f.add(half(1) + half(-1) + ink(ell(0, 0, 13), 'marigold', 6), 390, 1030, at=b(8.5), sfx='pop', moves=[dict(at=S1 + .28, ease='slide', x=300), dict(at=S2 + .3, d=.4, ease='inBack', x=700, y=-260, rot=30)])
f.js(f"const u=K.twos(t),c=(s)=>{{const d=u-s;return d<-.3?1:d<0?1+.35*(d+.3)/.3:d<.17?0:K.pop(d-.17)}},a=22*Math.min(c({S1}),c({S2}));K.set('blade1',`rotate(${{a}})`);K.set('blade-1',`rotate(${{-a}})`)")
f.js(f"const u=K.twos(t),d=Math.min(...[{S1},{S2}].map(s=>u>=s&&u<s+.35?0:1)),bl=(u%1.9)<.09?.12:1;K.set('sam-eyes',`scale(1 ${{d?bl:.2}})`);K.set('sam-jaw',`scale(1 ${{d?1:1.35}})`)")
f.lettering('SAM CUTS THE', 540, 315, 112, at=b(7) - .45, font='comic', fill='cream', rot=-2)
f.lettering('BORING BITS', 540, 470, 200, at=b(8), rot=2, fill='butter', fit=890)
f.lettering('SNIP!', 290, 1425, 150, at=S1, font='comic', fill='cream', rot=-9, sfx=None, stagger=.03)
f.lettering('SNIP!', 770, 1470, 150, at=S2, font='comic', fill='cream', rot=7, sfx=None, stagger=.03)
f.cue(S1, 'slam', .9); f.cue(S2, 'slam', .9)

# ---- keep the good bit
f.scene(b(15), f.duration)
f.lettering('KEEP THE', 540, 315, 118, at=b(15) - .1, font='comic', fill='cream', rot=-3)
f.lettering('GOOD BIT', 540, 475, 220, at=b(16), rot=2, fill='butter', fit=880)
f.add(duck('sam2', 2.7, happy=True), 790, 1430, at=b(17), sfx='pop', loop=dict(bob=9, period=.5))
f.lettering('BIN THE REST', 360, 1465, 74, at=b(17.5), font='comic', fill='cream', rot=-5, fit=520)
for x, y, p in ((150, 640, 1.5), (945, 690, 1.2), (150, 1330, 1.8), (960, 1240, 1.4)):
    f.sparkle(x, y, 40, at=b(16), period=p)
f.write()
