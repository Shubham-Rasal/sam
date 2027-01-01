"""Starter: a child walks up to an old tree and looks into it. Replace it with your film."""
from engine import *

LENGTH = 4.0
SHOTS = [("arrive", 0, 4.0)]                                # name, from, to: each is a function below
STOP, WAY = 2.6, 5*.50*.66                                              # when the child stops, and metres walked: five whole strides of .50 at scale .66
CUES = [dict(t=k*.42 + .1, name="step", gain=.3) for k in range(6)] + [dict(t=STOP + .2, name="ping", gain=.3)]
CAPTIONS = [(2.7, 3.9, "It was here before the road.")]     # from, to, words

# Colours that are not in the set: teal and cream against ochre ground and a violet sky
CHILD = dict(scale=.66, skin="#b46a3c", cloth="#1d7f86", trim="#f4e2b8", belt="#7d1f30", hair="#1c0c14", vest="#f0d9a8", bag="#7a1f2c", sh=.175, chest=.165, waist=.135, hips=.150, hemz=-.40, hemr=.25, limb=.92, head=1.56, hairstyle="curls", young=1)
CAST = dict(child=lambda w: w.person(**CHILD))              # what --sheet shows

def hf(x, y): return .05*fbm(x, y, .7, 3) - .05*max(0, y - 3)          # the ground: a function of place

def arrive(w):
    dirt, soil = C("#e0b06a"), C("#a8683a")
    ground(hf, (-5, 5, -4.5, 5), .05, lambda x, y: dirt + (soil - dirt)*clamp(.5 + 1.2*noise.noise(V((x*2, y*2, 8))))); hills(-1.5); w.sky()
    path = lambda x, y: ss(.35, .9, abs(y + .1))            # bare ground where people walk, so their shadows show
    turf(hf, 26000, (-4, 4.5, -3, 4.5), path, (.03, .07)); stones(hf, 1500, (-3.5, 4, -3, 3), lambda x, y: 1 - .8*path(x, y))
    clump(hf, [(G.uniform(-3, 3.5), G.uniform(.9, 3), G.uniform(.6, 1.1)) for _ in range(26)], .3); tree(1.75, 1.1, hf(1.75, 1.1) - .05, 4.4)
    rock(-1.7, .9, .05, .42, seed=5, moss=.4); rock(-2.3, 1.1, 0, .25, "#a77c66", seed=9); shrub(2.7, .3, hf(2.7, .3), .5, ("#a9b56a", "#c7cb84", "#8a9a50"))
    shrub(-.86, -3.6, .22, .30, ("#4a4420", "#6b5a2a", "#3a2f1a"), 420); hang((-1.0, -3.6, 1.40), .42)      # dark, out of focus, in the corners
    kid = w.person(**CHILD); w.light()

    def update(t):
        q = step(t); d = WAY*(1 - (1 - clamp(q/STOP))**1.6); x = -1.35 + d; up = ease((q - STOP + .3)/.7)
        kid.rest(); kid.at(x, -.1, hf(x, -.1), 90 - 8*up); kid.walk(d, .50, hf, arms=1 - up)
        kid.r("neck", -10*up); kid.r("head", 4 - 24*up, 0, 4*math.sin(q*1.3)); kid.face(smile=.3 + .7*up, brow=.2 + .8*up, look=(0, .8*up), open=.35*up, blink=blink(q, .4)); kid.hide_far((0, -5, 1))
        e = ease(t/LENGTH); w.look((-.35 + .3*e, -5.4 + .35*e, .95), (.1 + .1*e, 0, .82), 46, (x, -.1, .9))
    return update
