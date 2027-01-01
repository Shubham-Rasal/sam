"""Two shots and a match cut, 10 seconds: a sapling goes into the ground, and forty years later the same spot has shade.

python render.py examples/shade.py --out picture1.mp4
"""
from engine import *

LENGTH = 10.0; CUT = 5.0
SHOTS = [("plant", 0, CUT), ("shade", CUT, LENGTH)]
SEEDS = dict(plant="hill", shade="hill")                    # the same numbers give both shots the same stones and grass
CAPTIONS = [(.5, 4.3, "She planted it for shade\nshe would never sit in."), (6.6, 9.8, "Someone did.")]
CUES = [dict(t=.62, name="thud", gain=.35), dict(t=1.62, name="thud", gain=.35), dict(t=2.62, name="thud", gain=.3), dict(t=3.5, name="ping", gain=.3), dict(t=CUT - .6, name="whoosh", gain=.35), dict(t=CUT, name="thud", gain=.6), dict(t=7.0, name="glass", gain=.3)]

TEAL = dict(skin="#b46a3c", cloth="#1d7f86", trim="#f4e2b8", belt="#7d1f30", hair="#1c0c14", vest="#f0d9a8", hairstyle="curls")
CHILD = dict(TEAL, scale=.64, sh=.175, chest=.165, waist=.135, hips=.150, hemz=-.40, hemr=.25, limb=.92, head=1.56, young=1)
GROWN = dict(TEAL, scale=1.0, hemz=-.55, bag="#7a1f2c", curl=(.15, .3))                       # the same person: same clothes, same hair
GRAN = dict(scale=.98, skin="#8f5230", cloth="#f7ecd6", trim="#8c2a4a", belt="#8c2a4a", hair="#d9cdbd", hairstyle="long", sash="#b8434f", age=1, sh=.205, chest=.20, waist=.150, hips=.175, hemz=-.62, hemr=.30, knot=False, curl=(.2, .2))
LITTLE = dict(CHILD, scale=.60, cloth="#d9643a", trim="#f7e7c4", belt="#3b3f7a", vest=None, sash="#f0c25a", hair="#2a1218", hairstyle="swept")
CAST = dict(gran=lambda w: w.person(**GRAN), child=lambda w: w.person(**CHILD), grown=lambda w: w.person(**GROWN), little=lambda w: w.person(**LITTLE))

SPOT = (.30, .10)                                           # where the sapling goes in, and where the trunk stands later
def hf(x, y): return .05*fbm(x, y, .7, 3) - .035*max(0, abs(x) - 2) - .05*max(0, y - 2.5)
def bare(x, y): return clamp(1.25 - math.hypot((x - .3)/1.9, (y + .05)/.85) + .5*noise.noise(V((x*1.6, y*1.6, 3))))
def hill(w, green=0):
    dirt, soil = C("#e0b06a"), C("#a8683a")
    ground(hf, (-5, 5, -4.5, 4), .05, lambda x, y: dirt + (soil - dirt)*clamp(.45 + 1.2*noise.noise(V((x*2, y*2, 8))))); ground(lambda x, y: hf(x, y) - .02, (-14, 14, 3.5, 11), .3, lambda x, y: C("#e0ba7c")); hills(-1.6); w.sky()
    cols = STRAW if not green else [C(c) for c in ("#dcd08a", "#cfcf86", "#e6d79a", "#b9c070")]
    turf(hf, 30000, (-4.2, 4.6, -3.4, 4), lambda x, y: 1 - ss(.35, .7, bare(x, y)), (.03, .08), cols); turf(hf, 7000, (-7, 7, 4, 10), lambda x, y: 1, (.07, .15), cols)
    clump(hf, [(x, y, G.uniform(.5, 1.1)) for x, y in G.uniform((-3.4, .9), (3.8, 3.2), (34, 2))], .3, cols=cols); stones(hf, 1700, (-3.6, 4, -3, 2.6), lambda x, y: .2 + .8*bare(x, y))
    rock(-2.05, 1.0, .02, .46, seed=5, moss=.3 + .5*green); rock(-2.7, 1.3, 0, .28, "#a77c66", seed=9); rock(2.5, 1.25, .02, .36, "#b28a74", seed=21, moss=.4)
    for i, x in enumerate((1.5, 2.9, 4.3)): rail((x, 2.1 - .1*i, -.2), (x + .03 + .05*green, 2.1 - .1*i, .95), .06, "#a87350", 40 + i)
    for i, z in enumerate((.76, .40)): rail((1.35, 2.05, z), (3.05, 1.92, z - .06*(1 + green)), .05, "#d6ac86", 50 + i); rail((2.75, 1.95, z - .02), (4.5, 1.8, z - .05), .05, "#cfa27c", 60 + i)
    shrub(-3.0, .5, hf(-3, .5), .5, ("#a9b56a", "#c7cb84", "#8a9a50")); shrub(2.1, .55, hf(2.1, .55), .34, ("#8d8f45", "#b5a950"), 420, flower=("#f0b429", "#ffd257"))

def plant(w):
    hill(w); gran, kid = w.person(**GRAN), w.person(**CHILD); x0, y0 = SPOT; z0 = hf(x0, y0); baby = sapling(x0, y0, z0 + .05, .46)
    mound = Geo(); mound.loft([(-.03, .21, .19), (.035, .15, .14), (.065, .06, .06)], rgb("#7a4526"), 13, .14, jit=.10); mound.obj("mound", mat("soil"), None, (x0, y0, z0)); pot(-.95, .55, hf(-.95, .55), .30, "#c0683c")
    hang((-.86, -3.5, 1.42), .36); w.light(d=(.66, .50, -.45))
    def update(t):
        q = step(t); pat = max(0, math.cos((q - .62)*2*math.pi)) if .3 < q < 3 else 0; done = ease((q - 3.1)/.7); g0 = hf(.98, .12) - .01
        gran.rest(); gran.at(.98, .12, g0, -90 + 12); gran.kneel(1.); gran.r("spine", 60 - 34*done + 3*pat, 0, -4); gran.r("neck", -8 + 10*done); gran.r("head", -14 + 6*done, 0, -6*done); gran.face(smile=.5 + .5*done, brow=.3, look=(0, -.6 + .8*done), blink=blink(q, .5)); gran.hide_far((0, -5, 1))
        lift = V((.05, 0, .10*(1 - pat))); knee = gran.w(.10, -.34, .55)
        for k, y in (("L", -.15), ("R", .14)): gran.reach(k, (V((x0 + .10, y0 + y, z0 + .14)) + lift).lerp(knee + V((0, y*.4, .02)), done))
        kid.rest(); kid.at(-.42, .02, hf(-.42, .02), 90 - 14); lean = 1 - .5*done; kid.j["hips"].location = (0, .10*lean, .93 - .10*lean); kid.r("spine", 24*lean, 0, 3*math.sin(q*1.1)); kid.foot("L", kid.w(.11, -.16, 0)); kid.foot("R", kid.w(-.11, .14, 0))
        kid.r("neck", 6*lean); kid.r("head", 8*lean - 16*done, 0, 0); kid.face(smile=.4 + .6*done, brow=.6 + .3*done, look=(0, -.5 + .9*done), open=.5*ease((q - 3.3)/.3)*(1 - ease((q - 4.2)/.4)), blink=blink(q, 1.3)); kid.hide_far((0, -5, 1))
        for k, s in (("L", 1), ("R", -1)): kid.reach(k, kid.w(.12*s, -.27, .47 + .04*done), V((-.3, .1*s, -.8)))
        baby.rotation_euler = (.05*shake(q, .5), .07*shake(q, .4, 1) - .10*pat, 0); k = .92 + .08*done; baby.scale = (k, k, k)
        e = ease(t/CUT); w.look((.12, -5.2 + .7*e, .92 - .06*e), (.22, 0, .62), 50, (.35, .02, .6), 1.6)
    return update

def shade(w):
    hill(w, 1); x0, y0 = SPOT; z0 = hf(x0, y0); tree(x0 + .1, y0 + .35, z0 - .05, 4.6, cols=("#93a83e", "#b4b84c", "#6f8a35", "#87973f", "#cbbf5a")); who, kid = w.person(**GROWN), w.person(**LITTLE); w.light(d=(.45, .75, -.45), across=(.80, .10, -.62))
    fall = [(empty("leaf", None, (0, 0, -9)), G.uniform(-1.6, 1.9), G.uniform(-.9, .1), G.uniform(0, 4), G.uniform(0, 6)) for _ in range(9)]
    for e, *_ in fall: T, F, tone = leaf(.24, .2, .2, 5); mesh(T*.085, F, C("#b9b84c")*tone[:, None], "leaf", "plant", e)
    def update(t):
        q = step(t - CUT); up = ease((q - .5)/1.0); g0 = hf(-.42, 0)
        who.rest(); who.at(-.42, 0, g0, 90 - 24); who.r("spine", -3 - 3*up); who.r("neck", -6*up); who.r("head", -22*up, 0, 5*math.sin(q*.8)); who.face(smile=.5 + .5*up, brow=.3 + .5*up, look=(.1, .7*up), blink=blink(q, .2)); who.hide_far((0, -5, 1))
        who.reach("L", V((x0 - .28, y0 + .20, z0 + 1.22)), V((-.2, -.5, -.8))); who.r("shoR", 4*math.sin(q), 12, 0)
        kid.rest(); d = .60*.5*3*ease(q/1.9); x = 1.55 - d; kid.at(x, -.28, hf(x, -.28), -90 + 18*ease(q - 1.6)); kid.walk(d, .5, hf, arms=1 - ease(q - 1.5)); look = ease((q - 1.7)/.8); kid.r("neck", -10*look); kid.r("head", 2 - 22*look); kid.face(smile=.8, brow=.8*look, look=(0, .8*look), open=.5*look, blink=blink(q, .9)); kid.hide_far((0, -5, 1))
        if look > 0: kid.reach("R", kid.w(-.20, -.30 - .10*look, .95 + .45*look), V((.4, .2, -.8)))
        for i, (e, x, y, s, a) in enumerate(fall): f = (q*.42 + s) % 4.; e.location = (x + .22*math.sin(f*3 + a) + .15*f, y, 3.0 - f*.8); e.rotation_euler = (a + f*2, math.sin(f*4 + a), a)
        # the trunk stands where the sapling stood in the frame before; then the camera draws back to show the crown
        e = ease((t - CUT)/3.6); w.look((.12 - .10*e, -5.5 - 2.4*e, .95 + .20*e), (.24 + .06*e, 0, .90 + .66*e), 50 - 12*e, (.1, 0, 1), 1.6)
    return update
