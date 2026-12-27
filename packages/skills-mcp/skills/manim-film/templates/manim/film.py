"""Starter: one set of tiles is a swarm, then a rolling surface, then a word. Replace draw() with your film."""
from engine import *

LENGTH = 4.0                                    # render.py reads this line
BEAT = .5                                       # 120 bpm
LAND, WORD = 2*BEAT, 6*BEAT                      # the event map: moves and sounds both read it
CUES = [dict(t=.05, name="whoosh", gain=.5), dict(t=LAND, name="ripple", gain=.5), dict(t=WORD-.6, name="swish", gain=.6), dict(t=WORD, name="slam", gain=.7)]

BLUE_, CORAL_, GOLD_ = map(hexc, ("#5CC8FF", "#FF5D73", "#FFC857")); rng = np.random.default_rng(3)
PX = .2; GOAL = word_cells("SAM", 19) * PX; N = len(GOAL)
side = int(np.ceil(np.sqrt(N))); GRID = np.array([(i % side, i // side) for i in range(N)]) - (side-1)/2
SWARM = rng.uniform(-1, 1, (N, 3)) * [8, 4.5, 4]; SPIN = rng.uniform(-3, 3, N); LATE = rng.uniform(0, 1, N)

class Film(World):
    LENGTH = LENGTH
    KEYS = [(0, 0, 0, 0, -30, 18, 11), (LAND, 0, 0, 0, -24, 30, 10), (2.3, 0, 0, 0, 14, 26, 10), (WORD, 0, .1, 0, 3, 2, 9), (LENGTH, 0, .1, 0, -4, 1, 9.6)]
    CAPTIONS = [("Every frame is a function of time.", .3, 2.2)]
    def push(self, t): return -.5*np.exp(-(t - WORD)*9) if t >= WORD else 0

    def draw(self, t):
        land = out(t, -.4 + .4*LATE, .5 + .5*LATE)[:, None]; go = ss(t, WORD - .7 + .25*LATE, WORD - .22 + .25*LATE)[:, None]
        x, z = GRID.T*.36; y = .5*np.sin(1.3*x + 3*t)*np.cos(1.1*z - 2*t)
        P = mix(mix(SWARM, np.c_[x, y, z], land), np.c_[GOAL, np.zeros(N)], go)
        flat = (land*(1 - go))[:, 0]*np.pi/2; th = SPIN*(1 - land[:, 0])              # lying on the surface, upright in the word
        U = np.stack([np.cos(th), 0*th, np.sin(th)], -1); V = np.stack([0*th, np.cos(flat), -np.sin(flat)], -1)
        size = mix(.3, PX*.9, go)[:, None]; C, depth = self.cam(P[:, None] + size*(SQ[None, :, :1]*U[:, None] + SQ[None, :, 1:]*V[:, None]))
        flash = np.exp(-(t - WORD)*5) if t >= WORD else 0
        for i in range(N):
            c = mix(BLUE_, CORAL_, clip01(.5 + y[i])); c = mix(c, mix(INK, GOLD_, .35), go[i, 0]); self.add_item(depth[i].mean(), polys(C[i][None]), mix(c, 1, .6*flash), .95)
