"""The stage: camera, light and sky, and the loop that draws frames inside Blender. render.py starts it; you do not.

A film is a Python file with

    LENGTH = 9.0
    SHOTS = [("plant", 0, 4.5), ("shade", 4.5, 9)]        # name, from, to
    def plant(w):                                          # build the set once...
        ...
        def update(t): ...                                 # ...then pose everything for time t
        return update

Nothing is remembered between frames, so any frame can be drawn on its own, in any order, by several Blenders at once.
"""
import json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
import nature
from nature import *
from people import Person
FPS = 24

# ---------------------------------------------------------------- time
def step(t, f=12): return math.floor(t*f + 1e-4)/f         # poses change 12 times a second, the camera 24: it reads as stop motion
def ease(x): x = clamp(x); return x*x*(3 - 2*x)
def blink(t, off=0): return 1 if (t + off + 1.2) % 3.1 < .11 else 0
def shake(t, f=1., ph=0): return math.sin(t*f*2*math.pi + ph)*.6 + math.sin(t*f*3.7 + ph*2)*.4    # wind in a leaf, breath

# ---------------------------------------------------------------- the stage
class World:
    def __init__(s, height=1080, samples=48):
        bpy.ops.wm.read_factory_settings(use_empty=True); sc = s.sc = bpy.context.scene
        try: sc.render.engine = "BLENDER_EEVEE"
        except TypeError: sc.render.engine = "BLENDER_EEVEE_NEXT"            # its name in Blender 4
        sc.render.resolution_x, sc.render.resolution_y = round(height*16/18)*2, height; sc.render.fps = FPS; sc.eevee.taa_render_samples = samples; sc.eevee.use_fast_gi = True
        sc.view_settings.view_transform = "Standard"; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.compression = 15; sc.render.use_persistent_data = True
        sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; s.bg = sc.world.node_tree.nodes["Background"]
        s.cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(s.cam); sc.camera = s.cam; s.cam.data.clip_end = 500; s.cam.data.dof.use_dof = True
        s.people = []; s.sun = s.across = None
    def person(s, **k): p = Person(**k); s.people.append(p); return p
    def lamp(s, d, col, power, angle=.6, shadow=True):
        l = bpy.data.lights.new("sun", "SUN"); l.color = col; l.energy = power; l.angle = math.radians(angle); l.use_shadow = shadow
        o = bpy.data.objects.new("sun", l); s.sc.collection.objects.link(o); o.rotation_mode = "QUATERNION"; o.rotation_quaternion = V(d).to_track_quat("-Z", "Y"); return o
    def light(s, d=(.80, .19, -.44), across=(.80, .05, -.42), col=(1, .80, .54), power=8., ambient=(.50, .28, .32), amb=.62, fill=.35):
        """One low sun with two angles. d is the way it shines on the people and shapes their faces. `across` is the way it shines on
        everything else: keep it nearly sideways, so that the shadows lie across the picture where the camera sees them. Call it after the people are made."""
        s.sun = s.lamp(d, col, power); s.across = s.lamp(across, col, power); s.lamp((-.6, .5, -.3), (.70, .42, .75), fill, shadow=False)
        s.bg.inputs[0].default_value = (*ambient, 1); s.bg.inputs[1].default_value = amb
        on, off = bpy.data.collections.new("people"), bpy.data.collections.new("set")
        for p in s.people:
            for o in p.root.children_recursive:
                if o.type == "MESH": on.objects.link(o); off.objects.link(o)
        for k in off.collection_objects: k.light_linking.link_state = "EXCLUDE"
        s.sun.light_linking.receiver_collection = on; s.across.light_linking.receiver_collection = off
    def look(s, at, to, lens=50, focus=None, f=1.6, roll=0):
        """Camera at `at`, aimed at `to`. focus = the point that is sharp. A smaller f blurs the background more."""
        d = V(to) - V(at); s.cam.location = at; s.cam.rotation_mode = "QUATERNION"; s.cam.rotation_quaternion = d.to_track_quat("-Z", "Y")@Quaternion((0, 0, 1), math.radians(roll))
        s.cam.data.lens = lens; s.cam.data.dof.focus_distance = (V(focus) - V(at)).length if focus is not None else d.length; s.cam.data.dof.aperture_fstop = f
    def sky(s, az=90, horizon=-2., top="#6f7fc4", mid="#b9a9d6", low="#ffd9b4", clouds=9, seed=5, lit="#fff0dc", shade="#c79fc0"):
        """A painted sky standing at compass angle az (90 = +y), its horizon at height `horizon`, with faceted clouds in front of it."""
        g = np.random.default_rng(seed); e = empty("sky", None, (0, 0, horizon)); e.rotation_euler = (0, 0, math.radians(az - 90)); D = 170
        q = np.linspace(0, 1, 40); z = -40 + 190*q; k = np.clip(z/75, 0, 1)[:, None]; a, b, c = C(top), C(mid), C(low)
        col = np.where(k < .45, c + (b - c)*(k/.45), b + (a - b)*((k - .45)/.55)); vs = [(x, D, h) for h in z for x in (-260, 260)]; fs = [t for i in range(39) for t in ((2*i, 2*i+1, 2*i+3), (2*i, 2*i+3, 2*i+2))]
        o = [mesh(vs, fs, np.repeat(col, 2, 0), "air", "flatc", e, smooth=True)]; sun = np.array([-.62, -.35, .70]); ck, cl = C(shade), C(lit)
        vs, fs = ico(2); v = np.array([tuple(p) for p in vs]); f = np.array(fs); geo = Geo()
        for i in range(clouds):
            x = -118 + 236*(i + g.uniform(.1, .9))/clouds; h = g.uniform(7, 46)*(1 if i % 2 else .6); w = g.uniform(11, 24); y = 150 - g.uniform(0, 14); n = int(g.integers(7, 12))
            for j in range(n):
                u = j/(n - 1)*2 - 1; r = w*g.uniform(.24, .40)*(1.05 - .62*u*u); P = v*(1 + .16*g.normal(0, 1, (len(v), 1)).clip(-1, 1))*[1.35, .8, .66]*r + [x + u*w, y + g.uniform(-3, 3), h + r*.35]
                P[:, 2] = np.maximum(P[:, 2], h - r*.10); N = np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
                k = np.clip(.42 + .72*(N@sun), 0, 1)[:, None]; m = len(geo.v); geo.v += [tuple(p) for p in P]; geo.f += [tuple(t + m) for t in f]; geo.c += [(*c, 1) for c in ck + (cl - ck)*k]
        if clouds: o.append(geo.obj("clouds", "flatc", e))
        for q in o: q.visible_shadow = False
        return e

# ---------------------------------------------------------------- what render.py asks for
def paint(kind, people=()):
    """kind "mask": the people white and everything else black. Returns a function that puts the colours back."""
    keep = []; mine = {o for p in people for o in p.root.children_recursive if o.type == "MESH"}; mats = [emission((0, 0, 0)), emission((1, 1, 1))]
    for o in list(bpy.data.objects):
        if o.type == "MESH" and len(o.data.materials): keep.append((o, o.data.materials[0])); o.data.materials[0] = mats[o in mine]
    bg = bpy.context.scene.world.node_tree.nodes["Background"].inputs[1]; was = bg.default_value; bg.default_value = 0
    def back():
        for o, m in keep: o.data.materials[0] = m
        bg.default_value = was
    return back
def emission(c):
    m = bpy.data.materials.new("plain"); m.use_nodes = True; nt = m.node_tree; e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (*c, 1); nt.links.new(e.outputs[0], nt.nodes["Material Output"].inputs[0]); return m
def shoot(w, path): w.sc.render.filepath = path + ".part.png"; bpy.ops.render.render(write_still=True); os.replace(path + ".part.png", path)

def sheet(w, cast, out):
    """Every character from four sides in the film's light, then their faces: the cheapest place to find a broken knee or a bad colour."""
    ground(lambda x, y: 0, (-9, 9, -4, 6), .25, lambda x, y: C("#c08a55")); w.sky(); n = len(cast); W = 4.4*n
    for i, (name, make) in enumerate(cast.items()):
        for j, yaw in enumerate((0, 40, 88, 180)):
            p = make(w); p.rest(); p.at(-W/2 + 4.4*i + .55 + 1.1*j, 0, 0, yaw); p.r("shoL", -25, -14, 0); p.r("elbL", -40); p.r("shoR", 0, 16, 0); p.face(smile=.6, brow=.3); p.drape()
    w.light(d=(.74, .60, -.50)); lens = 50; back = max(4.4, (W + .4)*lens/36); w.look((0, -back, 1.15), (0, 0, .95), lens, f=16); shoot(w, os.path.join(out, "sheet.png"))
    for i, name in enumerate(cast):
        h = w.people[4*i + 1]; bpy.context.view_layer.update(); c = h.j["head"].matrix_world.translation + V((0, 0, .11*h.sc)); w.look(c + V((0, -1.25, .02)), c, 58, f=8); shoot(w, os.path.join(out, f"face-{name}.png"))

def captions(film, out, height):
    """Each caption as a transparent picture, so that ffmpeg does not need a font library."""
    font = next((f for f in ([film.FONT] if getattr(film, "FONT", None) else []) + ["/System/Library/Fonts/Supplemental/Georgia Bold.ttf", "C:/Windows/Fonts/georgiab.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"] if os.path.exists(f)), None)
    for i, (a, b, text) in enumerate(film.CAPTIONS):
        w = World(height, 32); sc = w.sc; sc.render.film_transparent = True; sc.render.image_settings.color_mode = "RGBA"; w.cam.data.type = "ORTHO"; w.cam.data.ortho_scale = 16; w.cam.data.dof.use_dof = False; w.cam.location = (0, 0, 10)
        for dx, dz, col in ((.018, -.022, (.02, .01, .02)), (0, 0, (1, .93, .82))):
            t = bpy.data.curves.new("t", "FONT"); t.body = text; t.size = getattr(film, "CAPTION_SIZE", .74); t.align_x = "CENTER"; t.align_y = "BOTTOM"; t.space_line = .95
            if font: t.font = bpy.data.fonts.load(font, check_existing=True)
            t.materials.append(emission(col)); o = bpy.data.objects.new("t", t); sc.collection.objects.link(o); o.location = (dx, -4.08 + dz, 0 if dx else 1)
        shoot(w, os.path.join(out, f"caption{i}.png"))

def main():
    import importlib.util
    a = json.loads(sys.argv[sys.argv.index("--") + 1]); T0 = time.time()
    if bpy.app.version < (4, 3): raise SystemExit("This kit needs Blender 4.3 or newer")
    sys.path.insert(0, os.path.dirname(a["film"])); s = importlib.util.spec_from_file_location("film", a["film"]); film = importlib.util.module_from_spec(s); sys.modules["film"] = film; s.loader.exec_module(film); out = a["out"]
    if a["do"] == "info": return open(os.path.join(out, "info.json"), "w").write(json.dumps(dict(length=film.LENGTH, fps=FPS, shots=film.SHOTS, cues=getattr(film, "CUES", []), captions=getattr(film, "CAPTIONS", []))))
    if a["do"] == "captions": return captions(film, out, a["height"])
    nature.seed(1); w = World(a["height"], a["samples"])
    if a["do"] == "sheet": return sheet(w, film.CAST, out)
    nature.seed(sum(map(ord, getattr(film, "SEEDS", {}).get(a["shot"], a["shot"])))); update = getattr(film, a["shot"])(w); print(f"SET {a['shot']} {time.time()-T0:.1f}s")
    if not w.sun: raise SystemExit(f"{a['shot']}() never calls w.light()")
    for f in a["frames"]:
        path = os.path.join(out, f"{f:05d}.png"); update(f/FPS)
        for p in w.people: p.drape()
        shoot(w, path)
        if a["do"] == "still": back = paint("mask", w.people); shoot(w, os.path.join(out, f"{f:05d}-mask.png")); back()
    print(f"DONE {a['shot']} {len(a['frames'])} frames {time.time()-T0:.1f}s")

if __name__ == "__main__":
    # Blender exits 0 after a Python error, so say it out loud
    try: main()
    except BaseException as e:
        import traceback; traceback.print_exc(); print("FAILED", e); sys.stdout.flush(); os._exit(1)
