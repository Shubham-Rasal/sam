"""Starter: the three kinds of shot in one 9.5 s film. Replace the words and drawings with the person's own."""
from ink_kit import *

f = Film('hf', duration=9.5, bpm=120, seed=7)
b = f.b

# ---- A. Illustrated insert: one loud field, a prop, two sizes of lettering, a burst on the punchline
f.field('tomato')
f.scene(0, b(6))
f.burst(760, 960, 330, at=b(3))
mug = (ink('M150 -70Q270 -70 270 20Q270 110 150 110V70Q222 70 222 20Q222 -30 150 -30Z', 'kelly', 8, 12) + ink(rr(-160, -150, 320, 330, 30), 'kelly', 8, 14)
       + ink(ell(0, -150, 160, 34), 'coffee', 8) + line('M-120 -70V110', 'cream', 12))
f.add(mug, 500, 1050, at=-.3, loop=dict(sway=1.5, period=1))
f.draw('M430 850q-40 -60 0 -110t0 -110M540 850q-40 -60 0 -110t0 -110', inkline('M430 850q-40 -60 0 -110t0 -110M540 850q-40 -60 0 -110t0 -110', 'cream', 10, 4), 40, at=b(1), dur=.6)
f.lettering('FIRST', 540, 325, 120, at=-.5, font='comic', fill='cream', rot=-3)
f.lettering('COFFEE', 540, 490, 220, at=b(2), rot=2, fill='butter', fit=880)

# ---- B. Window card on a grid: footage or a drawing in the window, captions below
f.field('grid', at=b(6), grid=True)
f.scene(b(6), b(12))
f.burst(130, 640, 320, at=b(6) + .1, fill='burst', points=11, inner=.45, sfx=None)
f.window(540, 760, 700, 720, landscape(700, 720, 'view'), 'morning.mov', at=b(6), scale=1.05)
f.js("const u=K.twos(t);K.set('view-c1',`translate(${u*14} 0)`);K.set('view-c2',`translate(${u*9} 0)`)")
f.captions([('THEN THE', .5), ('IDEAS', .5), ('SHOW UP', .7), ('ALL AT ONCE', 1)], at=b(6) + .2)
f.sparkle(960, 330, 36); f.sparkle(120, 1180, 30, period=1.3)

# ---- C. Sticker type, a glitch, the end card
f.field('blue', at=b(12), wipe=False)
CARD = b(15) + 7 / 24
f.scene(b(12), CARD)
f.sticker('So', 330, 640, at=b(12) - .1, size=122, rot=-5, shape='ellipse')
f.sticker('write it', 600, 760, at=b(12.5), size=122, rot=2)
f.sticker('down.', 420, 905, at=b(13), size=122, rot=-2)
f.glitch(b(15))
logo = ink(star_path(56), 'cream', 6)  # the person's own mark goes here
f.end_card(CARD, logo, ['OWN', 'WORDS'], tag_above='put your', tags=('your-site.com',))

f.write()
