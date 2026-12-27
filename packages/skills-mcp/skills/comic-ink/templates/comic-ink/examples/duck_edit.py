"""3. Sticker type, a glitch, then the end card."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ink_kit import *
from duck import duck

f = Film('hf-duck', duration=8.5, bpm=120, seed=3)
b = f.b
f.field('blue')
CARD = b(8) + 7 / 24
f.scene(0, CARD)
f.sticker('My first', 325, 470, at=-.1, size=122, rot=-5, shape='ellipse')
f.sticker('edit took', 660, 590, at=b(.5), size=122, rot=2)
f.sticker('all weekend.', 455, 735, at=b(1), size=122, rot=-2)
plus = ink('M-20 -62H20V-20H62V20H20V62H-20V20H-62V-20H-20Z', 'ink', 6)
f.add(plus, 540, 905, at=b(2.5), sfx='ping')
f.sticker('So now', 330, 1060, at=b(3), size=122, rot=3)
f.sticker('a duck', 775, 1095, at=b(3.5), size=122, rot=-3)
f.sticker('does it.', 370, 1262, at=b(4), size=122, rot=-1)
f.burst(755, 1480, 265, at=b(5), points=13, inner=.66, gain=.8)
f.add(duck('d', 2.5, happy=True), 755, 1475, at=b(5.25), sfx='boing', loop=dict(bob=8, period=.5))
f.js("const u=K.twos(t),k=Math.round(u*12);K.set('d-jaw',`scale(1 ${k%4<2?1.25:.8})`)")

assert abs(f.glitch(b(8)) - CARD) < 1e-9
f.end_card(CARD, duck('logo', 1.12, mono=True), ['DUCK', 'EDIT'], tag_above='let the', tags=('samedits.dev', 'runs on your computer'))
f.write()
