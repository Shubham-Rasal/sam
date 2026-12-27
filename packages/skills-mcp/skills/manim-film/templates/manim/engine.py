"""A small 3D stage on top of Manim (Cairo renderer).

A film is one class, Film(World), whose draw(t) lists every shape for time t. Nothing is remembered between
frames, so any stretch can be rendered on its own: render.py uses that to render in parallel and to redo only
the seconds that changed.

World axes: x right, y up, z toward the viewer. The screen is 14.2 x 8 units, centre (0, 0).
"""
import os, re, tempfile
import numpy as np
import manimpango
from manim import *
from scipy.interpolate import PchipInterpolator

hexc = lambda h: np.array([int(h[i:i+2], 16) for i in (1, 3, 5)]) / 255
BG = "#090A0F"; BGc = hexc(BG); INK = hexc("#F5F1E8"); config.background_color = BG
_have = set(manimpango.list_fonts())
FONT = next((f for f in ("Avenir Next", "Inter", "Helvetica Neue", "Arial", "DejaVu Sans") if f in _have), "")

# ---------------------------------------------------------------- time and mixing
clip01 = lambda x: np.clip(x, 0, 1)
def ss(t, a, b):
    """0 before a, 1 after b, smooth between."""
    x = clip01((t - a) / (b - a)); return x*x*x*(x*(6*x - 15) + 10)
def out(t, a, b, p=4):
    """0 to 1, fast then settling."""
    return 1 - (1 - clip01((t - a) / (b - a)))**p
def mix(a, b, k): return a + (b - a) * k
def bump(t, c, w): return np.exp(-((t - c) / w)**2)
def hermite(ku, P, u):
    """Smooth path through P (K,N,3) at knots ku, one u per row (N,), at rest at both ends."""
    K = len(ku); M = np.zeros_like(P)
    for k in range(1, K-1): M[k] = (P[k+1] - P[k-1]) / (ku[k+1] - ku[k-1])
    u = clip01(u); i = np.clip(np.searchsorted(ku, u, side="right") - 1, 0, K-2)
    n = np.arange(P.shape[1]); ku = np.asarray(ku); h = ku[i+1] - ku[i]; s = ((u - ku[i]) / h)[:, None]; h = h[:, None]
    return ((2*s**3-3*s**2+1)*P[i, n] + (s**3-2*s**2+s)*h*M[i, n] + (-2*s**3+3*s**2)*P[i+1, n] + (s**3-s**2)*h*M[i+1, n])

# ---------------------------------------------------------------- screen geometry -> Manim's cubic points
def polys(Q):
    """(n,m,2) closed polygons, as one shape."""
    B = np.roll(Q, -1, axis=1); return np.stack([Q, Q+(B-Q)/3, Q+(B-Q)*2/3, B], 2).reshape(-1, 2)
def line(P):
    """(n,2) open polyline."""
    A, B = P[:-1], P[1:]; return np.stack([A, A+(B-A)/3, A+(B-A)*2/3, B], 1).reshape(-1, 2)
_k = .5523
DISC = np.array([[1,0],[1,_k],[_k,1],[0,1],[0,1],[-_k,1],[-1,_k],[-1,0],[-1,0],[-1,-_k],[-_k,-1],[0,-1],[0,-1],[_k,-1],[1,-_k],[1,0]], float)
SQ = np.array([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]])

# ---------------------------------------------------------------- text and equations as glyph outlines
def _glyphs(m): return [g.points[:, :2].copy() for g in m.family_members_with_points()]
def label(s, size=36, weight="SEMIBOLD"):
    """Centred text for World.text(). Weights: THIN LIGHT NORMAL MEDIUM SEMIBOLD BOLD HEAVY."""
    return _glyphs(Text(s, font=FONT, font_size=size, weight=weight).move_to(ORIGIN))
def words(s, size=48, weight="SEMIBOLD", buff=.75):
    """A left-aligned line as one glyph list per word. It is laid out whole, so words share a baseline."""
    G = _glyphs(Text(s, font=FONT, font_size=size, weight=weight).move_to(ORIGIN).to_edge(LEFT, buff=buff)); W, n = [], 0
    if len(G) != len(s.replace(" ", "")): return [G]          # joined letters: move the line as one
    for w in s.split(): W.append(G[n:n+len(w)]); n += len(w)
    return W
def equation(tex, height=.8):
    """An equation without LaTeX, in matplotlib's math syntax: r"$\\Vert x \\Vert_2^2$"."""
    import matplotlib; matplotlib.use("svg"); import matplotlib.pyplot as plt
    plt.rcParams.update({"mathtext.fontset": "cm", "svg.fonttype": "path"}); f = plt.figure(figsize=(8, 1.4))
    f.text(.5, .5, tex, ha="center", va="center", fontsize=40)
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "eq.svg"); f.savefig(p, transparent=True, bbox_inches="tight"); plt.close(f); m = SVGMobject(p)
    m = VGroup(*[g for g in m.family_members_with_points() if g.width < .6*m.width])   # drops the figure's background box
    return _glyphs(m.set(height=height).move_to(ORIGIN))
def word_cells(word, rows=21, weight="HEAVY"):
    """A word as grid cells: (n,2) centres, one unit apart, centred on 0. Tiles can fly in and spell it."""
    from PIL import Image, ImageChops, ImageDraw
    G = _glyphs(Text(word, font=FONT, font_size=96, weight=weight)); A = np.concatenate(G); lo, hi = A.min(0), A.max(0); k = 16*rows / (hi - lo)[1]
    im = Image.new("1", tuple(int(v) + 1 for v in (hi - lo)*k))
    for g in G:
        c = g.reshape(-1, 4, 2); cut = [0, *(np.where(np.linalg.norm(c[1:, 0] - c[:-1, 3], axis=1) > 1e-4)[0] + 1), len(c)]
        for a, b in zip(cut, cut[1:]):                          # each outline flips what it covers, so holes stay open
            s = np.linspace(0, 1, 9)[:, None, None]; q = c[a:b].transpose(1, 0, 2); q = (1-s)**3*q[0] + 3*(1-s)**2*s*q[1] + 3*(1-s)*s*s*q[2] + s**3*q[3]
            q = q.transpose(1, 0, 2).reshape(-1, 2); one = Image.new("1", im.size)
            ImageDraw.Draw(one).polygon([((x - lo[0])*k, (hi[1] - y)*k) for x, y in q], fill=1); im = ImageChops.logical_xor(im, one)
    w = round(im.width / 16); r, c = np.where(np.asarray(im.convert("L").resize((w, rows), Image.BOX)) > 127)
    return np.c_[c - (w-1)/2, (rows-1)/2 - r]

# ---------------------------------------------------------------- the stage
class Camera3:
    """cam(points) -> (screen xy, distance). A unit at distance 9 is one screen unit."""
    F = 9.0
    def __init__(s, key):
        tx, ty, tz, yaw, pit, dist = key; yaw, pit = np.radians([yaw, pit])
        d = np.array([np.sin(yaw)*np.cos(pit), np.sin(pit), np.cos(yaw)*np.cos(pit)]); s.pos = np.array([tx, ty, tz]) + dist*d
        s.right = np.array([np.cos(yaw), 0, -np.sin(yaw)]); s.forward = -d; s.up = np.cross(s.right, s.forward)
    def __call__(s, P):
        v = np.asarray(P, float) - s.pos; z = np.maximum(v @ s.forward, .25)
        return np.stack([s.F*(v @ s.right)/z, s.F*(v @ s.up)/z], -1), z

class World(Scene):
    LENGTH = 4.0
    KEYS = [(0, 0, 0, 0, 0, 0, 9), (4, 0, 0, 0, 0, 0, 9)]       # t, look-at x y z, yaw, pitch (degrees), distance
    CAPTIONS = []                                              # (line, in, out) in seconds, bottom left

    def prepare(self): "Build text and other fixed things once."
    def draw(self, t): "Add every shape for time t."
    def push(self, t): return 0.0                              # added to the camera distance, for a hit

    # ---- shapes. depth: larger is further away and drawn first; overlays use negative depths.
    def add_item(self, depth, pts, fill=None, fa=0., stroke=None, sa=0., sw=0.): self.items.append((depth, pts, fill, fa, stroke, sa, sw))
    def glow_dot(self, p, z, r, col, a, halo=2.6):
        if a < .01: return
        self.add_item(z, DISC*r*halo + p, col, .13*a); self.add_item(z-.001, DISC*r + p, col, a)
    def text(self, G, at, a, col=INK, sc=1., d=-50):
        if a < .01: return
        for g in G: self.add_item(d, g*sc + at, col, a)

    def _captions(self, t):
        sc = max([ss(t, a, a+.3)*(1 - ss(t, b, b+.25)) for _, a, b in self._caps], default=0)
        if sc > .01:                                           # a scrim, in strips on whole pixel rows: stacked layers darken the background
            for j in range(27): y = -4 + j*2/27; self.add_item(-49, polys(np.array([[[-7.2, y], [7.2, y], [7.2, y + 2/27], [-7.2, y + 2/27]]])), BGc, .86*sc*ss(-y, 2.0, 3.3))
        for W, a, b in self._caps:
            if a - .05 < t < b + .3:
                for i, G in enumerate(W):
                    k = out(t, a + .07*i, a + .07*i + .38); self.text(G, np.array([0, -3.3 - .22*(1-k)]), ss(t, a + .07*i, a + .07*i + .22)*(1 - ss(t, b, b + .2)))

    def construct(self):
        K = np.array(self.KEYS, float); path = PchipInterpolator(K[:, 0], K[:, 1:]); t0, t1 = float(os.environ.get("T0", 0)), float(os.environ.get("T1", self.LENGTH))
        self._caps = [(words(c), a, b) for c, a, b in self.CAPTIONS]; self.prepare(); pool, tr, spare = VGroup(), ValueTracker(t0), []; none = np.zeros((1, 4))
        def redraw(m):
            t = tr.get_value(); key = np.mean([path(np.clip(t + d, K[0, 0], K[-1, 0])) for d in np.linspace(-.16, .16, 9)], axis=0)   # rounds the corners
            key[5] += self.push(t); self.cam = Camera3(key); self.items = []; self.draw(t); self._captions(t); self.items.sort(key=lambda i: -i[0])
            while len(spare) < len(self.items): spare.append(VMobject())
            for v, (_, p, f, fa, st, sa, sw) in zip(spare, self.items):
                v.points = np.c_[p, np.zeros(len(p))]; v.stroke_width = sw; v.background_stroke_width = 0
                v.fill_rgbas = np.array([[*f, min(fa, 1)]]) if f is not None else none; v.stroke_rgbas = np.array([[*st, min(sa, 1)]]) if st is not None else none
            m.submobjects = spare[:len(self.items)]
        pool.add_updater(redraw); self.add(tr, pool); self.play(tr.animate(rate_func=linear, run_time=t1 - t0).set_value(t1))
