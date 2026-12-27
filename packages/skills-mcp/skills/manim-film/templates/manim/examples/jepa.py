"""JEPA in ten seconds. One continuous 3D world, drawn by Manim, every frame a pure function of t.

I-JEPA, as drawn: the context encoder sees the picture with target blocks removed; the target encoder
(an EMA copy) sees the whole picture; the predictor guesses the target blocks' EMBEDDINGS; the loss lives
in latent space. No pixel is ever decoded. Predicted points / loss values are illustrative, not a training log.
"""
from engine import *
from PIL import Image, ImageDraw

LENGTH = 10.0
BLUE_, GOLD_, CORAL_ = map(hexc, ("#5CC8FF", "#FFC857", "#FF5D73"))
rng = np.random.default_rng(7)

# ---------------------------------------------------------------- the picture: 12x12 patches of 6x6 pixels
N, Q = 12, 6
def picture():
    S = 1440; im = Image.new("RGB", (S, S)); d = ImageDraw.Draw(im); u = S / 12
    top, mid, low = np.array([38, 34, 92]), np.array([190, 84, 130]), np.array([255, 176, 122])
    for y in range(S):
        k = y / (8*u); c = mix(top, mid, min(k*1.7, 1)) if k < .59 else mix(mid, low, min((k-.59)/.41, 1))
        d.line([(0, y), (S, y)], fill=tuple(int(v) for v in c))
    d.ellipse([1.1*u, 1.1*u, 3.9*u, 3.9*u], fill=(255, 226, 150))
    d.polygon([(6.2*u, 8*u), (9.5*u, 5.4*u), (12*u, 7*u), (12*u, 8*u)], fill=(120, 58, 118))
    d.polygon([(0, 8*u), (0, 6.4*u), (1.6*u, 5.7*u), (3.8*u, 8*u)], fill=(98, 50, 112))
    d.rectangle([0, 8*u, S, S], fill=(34, 92, 130))
    for y, x0, x1, c in [(8.5, 0, 2, (72, 150, 178)), (9.1, 8, 11.6, (72, 150, 178)), (9.7, 1, 5, (52, 122, 156)), (10.2, 6.4, 10.6, (96, 178, 196)),
                         (10.8, 0, 3, (72, 150, 178)), (11.3, 5, 9, (52, 122, 156)), (8.35, 9.4, 12, (240, 160, 130))]:
        d.rounded_rectangle([x0*u, y*u, x1*u, (y+.32)*u], 20, fill=c)
    W, SH = (250, 247, 240), (214, 210, 214)
    d.polygon([(1.6*u, 5.3*u), (3.6*u, 6.4*u), (2.6*u, 8*u)], fill=W)
    d.ellipse([1.9*u, 5.5*u, 8.6*u, 9.3*u], fill=W); d.ellipse([6.0*u, 2.2*u, 9.0*u, 5.2*u], fill=W)
    d.polygon([(6.3*u, 4.2*u), (8.5*u, 4.4*u), (8.5*u, 7*u), (5.6*u, 6.4*u)], fill=W)
    d.ellipse([3.0*u, 6.2*u, 6.3*u, 8.2*u], fill=SH); d.polygon([(8.7*u, 3.3*u), (10.4*u, 3.9*u), (8.6*u, 4.4*u)], fill=(255, 140, 56))
    d.ellipse([7.6*u, 3.0*u, 8.1*u, 3.5*u], fill=(24, 22, 36))
    d.rectangle([1.9*u, 8.9*u, 8.6*u, 9.4*u], fill=(52, 122, 156))
    im = im.resize((N*Q, N*Q), Image.BOX).quantize(40, dither=0).convert("RGB")
    return np.asarray(im) / 255
PIC = picture()
rr, cc = [a.ravel() for a in np.mgrid[0:N, 0:N]]
GX, GY = (cc - 5.5), (5.5 - rr)                     # unit grid, centre 0
PATCHES = []                                        # per patch: list of (colour, cell centres (n,2) in patch units)
for r, c in zip(rr, cc):
    px = PIC[r*Q:(r+1)*Q, c*Q:(c+1)*Q].reshape(-1, 3); cols, inv = np.unique(px, axis=0, return_inverse=True)
    yy, xx = [a.ravel() for a in np.mgrid[0:Q, 0:Q]]
    PATCHES.append([(cols[k], np.c_[(xx[inv.ravel() == k] + .5)/Q - .5, .5 - (yy[inv.ravel() == k] + .5)/Q]) for k in range(len(cols))])
AVG = np.array([PIC[r*Q:(r+1)*Q, c*Q:(c+1)*Q].reshape(-1, 3).mean(0) for r, c in zip(rr, cc)])

BLOCKS = [("sun", (1, 4), (1, 4)), ("head", (2, 5), (7, 10)), ("wing", (6, 8), (3, 6)), ("water", (9, 11), (7, 10))]
BLK = np.full(N*N, -1)
for b, (_, (r0, r1), (c0, c1)) in enumerate(BLOCKS): BLK[(rr >= r0) & (rr < r1) & (cc >= c0) & (cc < c1)] = b
TGT = np.where(BLK >= 0)[0]; CTX = np.where(BLK < 0)[0]

# ---------------------------------------------------------------- world layout
UP, LO, CELL0, CELL1 = 2.15, -2.15, .47, .30        # lane heights; patch size as one picture / as two
LX = np.array([5.0, 6.1, 7.2, 8.3]); LS = .27        # encoder layer x's, token pitch inside a layer
CL = np.array([[16.9, -2.2], [19.4, -1.7], [17.2, 1.1], [19.6, 1.6]])   # one latent well per target block
CC = np.array([12.9, 0.0]); PRX = np.array([14.55, 14.95, 15.35]); PRY = 2.0
WAVES = [4.5, 5.0, 5.5, 6.0]                        # training pulses, on the beat
def err(t):                                         # prediction error after each pulse
    e = 1.0
    for w, d in zip(WAVES, (.40, .28, .19, .10)): e -= d * out(t, w + .16, w + .5, 3)
    return e
def surf(x, z, t):
    k = .35 + 1.15 * (1 - err(t)); y = -.55 + .22*np.sin(.9*x + .7*t)*np.cos(.8*z - .4*t) + .10*np.sin(1.7*z + 1.1*x + .9*t)
    for cx, cz in CL: y = y - k * np.exp(-((x-cx)**2 + (z-cz)**2) / .75)
    return y - .25*np.exp(-((x-CC[0])**2 + (z-CC[1])**2) / 2.2)

land_t = {}                                         # latent landing spots (x,z)
g = rng.normal(size=(N*N, 2)); g /= np.maximum(1, np.linalg.norm(g, axis=1, keepdims=True) / 1.9)
LAND = np.zeros((N*N, 2)); LAND[CTX] = CC + g[CTX]*[.42, .95]; LAND[TGT] = CL[BLK[TGT]] + g[TGT]*.23
ang = rng.uniform(0, TAU, len(TGT)); ERR = np.c_[np.cos(ang), np.sin(ang)] * rng.uniform(.9, 2.0, (len(TGT), 1)); ERR[:, 0] -= .5
ERRY = rng.uniform(.3, 1.5, len(TGT)); SRC = rng.choice(CTX, len(TGT), replace=False); JIT = rng.uniform(-1, 1, (len(TGT), 2))
TINT_C = np.clip(BLUE_ * rng.uniform(.62, 1.12, (N*N, 1)) + rng.uniform(-.06, .06, (N*N, 3)), 0, 1)
TINT_T = np.clip(GOLD_ * rng.uniform(.72, 1.08, (N*N, 1)) + rng.uniform(-.05, .05, (N*N, 3)), 0, 1)
SW = rng.uniform(-1, 1, (N*N, 3)) * [9, 5, 5] + [0, 0, 1.0]; SWR = rng.uniform(-3, 3, (N*N, 2)); DLY = rng.uniform(0, 1, N*N)
PAIRS = {(l, k): rng.choice(CTX if l == 0 else np.arange(N*N), (46, 2)) for l in (0, 1) for k in range(4)}

# ---------------------------------------------------------------- JEPA, spelled in patches
PX = .165; LET = word_cells("JEPA", 21) * PX; LW = np.ptp(LET[:, 0])
NL = len(LET); LD = clip01((LET[:, 0] / LW + .5)) * .22 + rng.uniform(0, .10, NL)
LCEN = np.array([9.5, .75, 0]); LSRC = rng.integers(0, N*N, NL); LROT = rng.uniform(-4, 4, (NL, 2)); LARC = rng.normal(size=(NL, 3)) * [1.5, 1.6, 2.2]
FINAL_COL = np.array([mix(BLUE_, CORAL_, ss(x, -4.2, .4)) if x < .4 else mix(CORAL_, GOLD_, ss(x, .4, 4.2)) for x in LET[:, 0]])

# ---------------------------------------------------------------- camera: smooth keys, never at rest
CUES = [dict(t=t, name=n, gain=g, step=k) for t, n, g, k in [
    (.05, "whoosh", .5, 0), (.72, "tick", .4, 0), (.79, "tick", .4, 1), (.86, "tick", .4, 2), (.93, "tick", .4, 3), (1.05, "swish", .6, 0), (2.0, "whoosh", .6, 0),
    (2.74, "pock", .4, 0), (3.02, "pock", .4, 1), (3.3, "pock", .4, 2), (3.56, "pock", .4, 3), (4.0, "ripple", .5, 0), *[(w, "ping", .45, i) for i, w in enumerate(WAVES)],
    (6.1, "select", .5, 0), (6.5, "whoosh", .6, 0), (7.1, "riser", .6, 0), (8.0, "slam", .8, 0), (8.45, "glass", .35, 0), (9.2, "glass", .25, 2)]]

class Film(World):
    LENGTH = LENGTH
    KEYS = [  # t, look-at x y z, yaw, pitch, distance
        (0.0, 0.0, .10, 0, 10, 3, 8.4), (1.0, 0.0, .05, 0, 0, 4, 9.6), (1.9, 1.7, 0, 0, -26, 10, 12.6),
        (2.9, 5.3, 0, 0, -40, 11, 11.8), (3.6, 9.6, .0, 0, -32, 14, 12.4), (4.4, 15.4, -.2, 0, -20, 22, 11.0),
        (5.5, 16.2, -.55, 0, 6, 27, 10.4), (6.3, 16.3, -.6, 0, 20, 29, 10.4), (7.1, 9.3, .1, 0, -20, 15, 19.0),
        (7.55, 9.3, .1, 0, -17, 14, 18.4), (8.05, 9.5, .15, 0, -5, 3, 10.6), (8.6, 9.5, .1, 0, -1, 2, 11.0),
        (10.0, 9.5, .1, 0, 7, 1, 11.6),
    ]
    CAPTIONS = [("Hide parts of an image.", .12, 1.78), ("Encode both views.", 2.0, 3.85), ("Predict the missing meaning.", 4.3, 6.3), ("Never the pixels.", 6.55, 7.5)]
    def push(s, t): return -.55*np.exp(-(t - 8.0)*9) if t >= 8.0 else 0

    def prepare(s):
        s.lab = {k: label(k, 27) for k in ("context encoder", "target encoder", "predictor", "embedding space", "EMA", "sun", "head", "wing", "water")}
        s.sub = label("Joint-Embedding Predictive Architecture", 40, "MEDIUM"); s.tag = label("Predict meaning, not pixels.", 32, "MEDIUM")
        s.eq = equation(r"$\mathcal{L}=\sum_{y\in\mathrm{targets}}\Vert \hat{s}_y-s_y\Vert_2^2$", .86)

    # ------------------------------------------------------------ patches as oriented quads
    def draw_patches(s, idx, C, th, size, alpha, col=None, k=None, tilt=None, gap=.94, dim=None):
        """idx patches at centres C, turned th about Y; pixels melt into col as k goes 0 to 1."""
        n = len(idx); th = np.broadcast_to(th, n); size = np.broadcast_to(size, n); alpha = np.broadcast_to(alpha, n)
        U = np.stack([np.cos(th), np.zeros(n), np.sin(th)], -1); V = np.tile([0., 1, 0], (n, 1))
        if tilt is not None:
            c, s_ = np.cos(tilt)[:, None], np.sin(tilt)[:, None]; W = np.cross(U, V); V = c*V + s_*W
        ctr2, zc = s.cam(C)
        for i in range(n):
            if alpha[i] < .012 or size[i] < .004 or abs(ctr2[i, 0]) > 9.5 or abs(ctr2[i, 1]) > 6: continue
            ki = 0 if k is None else k[i]; dm = 1 if dim is None else dim[i]
            def quad(c2, w):
                q = c2[:, None, :] + SQ[None]*w; return s.cam(C[i] + size[i]*(q[..., :1]*U[i] + q[..., 1:]*V[i]))[0]
            if ki > .97: s.add_item(zc[i], polys(quad(np.zeros((1, 2)), gap)), col[i]*dm, alpha[i]); continue
            for color, cells in PATCHES[idx[i]]:
                cl = color if col is None else mix(color, col[i], ki)
                s.add_item(zc[i], polys(quad(cells*gap, gap/Q*(1.05 - .35*np.sin(np.pi*ki)))), cl*dm, alpha[i])

    def draw(s, t):
        cam = s.cam; coll = ss(t, 7.42, 7.95); world = 1 - coll        # everything folds into the word
        fold = lambda P: mix(P, LCEN, coll*.92)

        # ---- 1. swarm -> picture -> two views
        allp = np.arange(N*N); split = ss(t, 1.02, 1.72); arr = out(t, -.32 + .42*DLY, .36 + .42*DLY, 4)
        cell = mix(CELL0, CELL1, split); base = np.c_[GX*cell, GY*cell, np.zeros(N*N)]
        ripple = .16*np.sin(3*np.hypot(GX, GY)*.5 - 7*t) * bump(t, .95, .28)
        P0 = base + SW*(1 - arr)[:, None]; P0[:, 2] += ripple
        up = P0 + [0, UP*split, 0]; lo = P0 + [0, LO*split, -1.3*np.sin(np.pi*split)]
        th0 = SWR[:, 0]*(1 - arr); tl0 = SWR[:, 1]*(1 - arr); hide = ss(t, 1.0 + .10*np.maximum(BLK, 0), 1.35 + .10*np.maximum(BLK, 0))
        # target blocks tear out of the upper view, tumbling toward the lens
        up_t = up.copy(); up_t[:, 2] += 1.7*hide; up_t[:, 1] += .5*hide
        ghost = mix(1, .34, ss(t, 2.2, 3.2)) * mix(1, .95, 0)*world; gd = np.full(N*N, 1.)
        if t < 5.2 or t > 6.3:
            s.draw_patches(CTX, fold(up[CTX]), th0[CTX], cell, ghost, tilt=tl0[CTX])
            s.draw_patches(TGT, fold(up_t[TGT]), th0[TGT] + 1.2*hide[TGT], cell*(1 - .75*hide[TGT]), (1 - hide[TGT])*world, tilt=tl0[TGT] + 2*hide[TGT])
            if split > .02: s.draw_patches(allp, fold(lo), 0., cell, ghost*ss(t, 1.0, 1.2))
            for b, (_, (r0, r1), (c0, c1)) in enumerate(BLOCKS):
                x0, x1, y0, y1 = (c0-6)*cell, (c1-6)*cell, (6-r1)*cell, (6-r0)*cell; a = ss(t, .72 + .07*b, .92 + .07*b)*world
                for lane, y in ((0, UP), (1, LO)):
                    if lane and split < .05: continue
                    q = np.array([[x0, y0, .02], [x1, y0, .02], [x1, y1, .02], [x0, y1, .02]]) + [0, y*split, 0]; q2, z = cam(fold(q))
                    s.add_item(z.mean()-.05, polys(q2[None]), BGc if not lane else None, .0, GOLD_, a*(1 if lane else .8), 3.2)

        # ---- 2. both views fly through their encoders
        for lane, idx, Y, tint in ((0, CTX, UP, TINT_C), (1, allp, LO, TINT_T)):
            m = len(idx); d0 = 2.0 + .30*(11 - cc[idx])/11 + .10*DLY[idx] + .06*lane; u = (t - d0) / 2.0
            lp = lambda x: np.c_[np.full(m, x), Y + GY[idx]*LS, GX[idx]*LS]
            lx, lz = LAND[idx].T; end = np.c_[lx, surf(lx, lz, t) + .10, lz]
            src = up[idx] if lane == 0 else lo[idx]; isT = BLK[idx] >= 0
            if lane: end[~isT] = np.c_[np.full((~isT).sum(), 11.2), LO + GY[idx][~isT]*LS*1.4, GX[idx][~isT]*LS*1.4]   # discarded outputs
            mid = .5*(lp(LX[3]) + end) + [0, .9 if not lane else .1, 0]
            C = hermite([0, .27, .41, .55, .68, .84, 1], np.stack([src, lp(LX[0]), lp(LX[1]), lp(LX[2]), lp(LX[3]), mid, end]), u)
            k = ss(u, .14, .34); th = ss(u, .04, .26)*np.pi/2; size = mix(mix(CELL1, LS, ss(u, 0, .27)), .115, ss(u, .62, .95)); dot = ss(u, .9, 1.0)
            al = ss(u, 0, .02) * (1 if lane == 0 else np.where(isT, 1, 1 - ss(u, .70, .92))) * (1 - dot)
            s.draw_patches(idx, C, th, size, al, col=tint[idx], k=k, gap=.88)
            # landed embeddings
            on = np.where((dot > .01) & ((lane == 0) | isT))[0]
            if len(on) and t < 7.95:
                p2, z = cam(fold(C[on])); pulse = 1 + .5*sum(bump(t, w + (.05 if lane == 0 else .42), .10) for w in WAVES)
                for p, z_, i in zip(p2, z, on): s.glow_dot(p, z_-.12, .062*pulse*cam.F/z_, tint[idx[i]] if lane == 0 else GOLD_, dot[i]*world)
            # encoder: four layers of attention
            front = np.array([2.0 + 2.0*f + .20 for f in (.27, .41, .55, .68)]); show = ss(t, 1.7, 2.3)*world
            if show > .01 and (t < 5.2 or t > 6.2):
                base_c = BLUE_ if lane == 0 else GOLD_; hs = 6.4*LS
                for l, x in enumerate(LX):
                    grow = out(t, 1.7 + .07*l, 2.3 + .07*l, 4); act = bump(t, front[l], .24) + .55*bump(t, 6.95 + .07*l, .12)
                    q = np.array([[x, Y-hs*grow, -hs], [x, Y+hs*grow, -hs], [x, Y+hs*grow, hs], [x, Y-hs*grow, hs]]); q2, z = cam(fold(q))
                    s.add_item(z.mean()+.02, polys(q2[None]), base_c, (.05 + .11*act)*show, base_c, (.42 + .5*act)*show, 1.6 + 1.6*act)
                    if act > .04:
                        A, B = PAIRS[(lane, l)].T; w = np.linspace(0, 1, 9)[:, None]
                        for j, (a, b) in enumerate(zip(A, B)):
                            pa, pb = [np.array([x, Y + GY[q_]*LS, GX[q_]*LS]) for q_ in (a, b)]; bow = .55*np.linalg.norm(pa - pb)*.5
                            c = pa*(1-w) + pb*w; c[:, 0] += (4*w*(1-w))[:, 0]*bow; c2, z = cam(fold(c)); fl = .5 + .5*np.sin(40*t + 1.7*j)
                            s.add_item(z.mean()-.03, line(c2), None, 0, mix(base_c, INK, .35), act*show*(.18 + .5*fl), 1.3)

        # ---- 3. embedding space: a surface whose wells deepen as the predictor learns
        rev = 11.3 + 11*ss(t, 3.25, 4.5)
        if rev > 11.4 and world > .02:
            nx, nz = 44, 26; X, Z = np.meshgrid(np.linspace(11.2, 21, nx+1), np.linspace(-3.7, 3.7, nz+1), indexing="ij"); Yy = surf(X, Z, t)
            G2, Gz = cam(fold(np.stack([X, Yy, Z], -1)))
            nrm = np.clip(.5 + 1.1*(np.roll(Yy, -1, 1) - Yy) / .28, 0, 1); xm = (X[:-1, :-1] + X[1:, 1:])/2; zm = (Z[:-1, :-1] + Z[1:, 1:])/2
            vis = clip01((rev - xm)/1.2) * clip01((3.75 - abs(zm))/.7) * clip01((xm - 11.2)/.9) * clip01((21 - xm)/.9) * world
            well = clip01(sum(np.exp(-((xm-a)**2 + (zm-b)**2)/.55) for a, b in CL)) * (1 - err(t)); edge = bump(xm, rev, .5)*(t < 4.6)
            wave = sum(bump(np.hypot(xm-CC[0], zm-CC[1]), (t-w_)*14, .55)*(0 < t-w_ < .6) for w_ in WAVES)
            for i in range(nx):
                for j in range(nz):
                    a = vis[i, j]
                    if a < .02: continue
                    q = np.array([G2[i, j], G2[i+1, j], G2[i+1, j+1], G2[i, j+1]])
                    if q[:, 0].min() > 7.3 or q[:, 0].max() < -7.3 or q[:, 1].min() > 4.2 or q[:, 1].max() < -4.2: continue
                    c = mix(hexc("#3D4C8F"), GOLD_, .8*well[i, j]); c = mix(c, INK, clip01(.6*edge[i, j] + .35*wave[i, j]))
                    s.add_item(Gz[i, j] + .35, polys(q[None]), mix(BGc, c, .10 + .22*nrm[i, j]), .86*a, c, a*(.55 + .4*wave[i, j]), 1.0)

        # ---- predictor
        pa = ss(t, 3.95, 4.4)*world
        if pa > .01:
            for l, x in enumerate(PRX):
                act = sum(bump(t, w + .16 + .03*l, .09) for w in WAVES) + .8*bump(t, 7.25, .15); h = .95*out(t, 3.95 + .08*l, 4.45 + .08*l)
                q2, z = cam(fold(np.array([[x, PRY-h, -h*1.25], [x, PRY+h, -h*1.25], [x, PRY+h, h*1.25], [x, PRY-h, h*1.25]])))
                s.add_item(z.mean(), polys(q2[None]), CORAL_, (.07 + .16*act)*pa, CORAL_, (.6 + .4*act)*pa, 2 + 2*act)
            e = err(t); tx, tz = LAND[TGT].T; gx, gz = (LAND[TGT] + ERR*e).T
            tgt = np.c_[tx, surf(tx, tz, t) + .10, tz]; prd = np.c_[gx, surf(gx, gz, t) + .10 + ERRY*e, gz]; sx, sz = LAND[SRC].T; srcp = np.c_[sx, surf(sx, sz, t) + .1, sz]
            w = np.linspace(0, 1, 26); gate = np.stack([np.full(len(TGT), PRX[1]), PRY + .6*JIT[:, 0], .85*JIT[:, 1]], -1); born = ss(t, 4.62, 4.85)
            path = np.stack([hermite([0, .42, 1], np.stack([srcp, gate, prd]), np.full(len(TGT), q)) for q in w], 1); P2, Pz = cam(fold(path))
            for j in range(len(TGT)):
                s.add_item(Pz[j].mean(), line(P2[j]), None, 0, mix(BLUE_, CORAL_, .6), .16*pa*born, 1.1)
                for w0 in WAVES + [6.9, 7.15]:
                    h = (t - w0 - .04*JIT[j, 0]) / .44
                    if 0 < h < 1.35:
                        a, b = int(np.clip((h-.34)*25, 0, 25)), int(np.clip(h*25, 0, 25))
                        for m_ in range(a, b):
                            f = (m_ - a + 1)/(b - a + .01); s.add_item(Pz[j, m_], line(P2[j, m_:m_+2]), None, 0, mix(BLUE_, CORAL_, ss(m_/25, .25, .5)), .95*f*pa, 1 + 3*f)
            p2, pz = cam(fold(prd)); t2, tzz = cam(fold(tgt))
            for j in range(len(TGT)):
                s.add_item(pz[j]-.10, line(np.stack([p2[j], t2[j]])), None, 0, INK, .55*born*pa*clip01(e*3), 1.5)
                s.glow_dot(p2[j], pz[j]-.15, .058*cam.F/pz[j], CORAL_, born*pa, 3)
            for b, (cx, cz) in enumerate(CL):       # a ring locks on as each block is matched
                a = ss(t, 6.2 + .04*b, 6.42 + .04*b)*pa; r = mix(1.5, .74, out(t, 6.2 + .04*b, 6.55 + .04*b)); an = np.linspace(0, TAU, 49)
                q = np.c_[cx + r*np.cos(an), surf(cx + r*np.cos(an), cz + r*np.sin(an), t) + .06, cz + r*np.sin(an)]; q2, z = cam(fold(q)); s.add_item(z.mean()-.3, line(q2), None, 0, INK, .9*a, 2.4)
                la = ss(t, 4.45 + .08*b, 4.75 + .08*b)*(1 - ss(t, 6.3, 6.6))*pa; q2, z = cam(np.array([[cx + (1.75 if b == 3 else 0), surf(cx, cz, 4) + (1.25, 1.25, -2.15, -.95)[b], cz]])); s.text(s.lab[BLOCKS[b][0]], q2[0], la, GOLD_, 1.12)

        # ---- 4. labels on the whole machine
        a = ss(t, 6.72, 6.98)*(1 - ss(t, 7.36, 7.5))
        if a > .01:
            for k, p, c in (("context encoder", [6.65, UP+2.6, 0], BLUE_), ("target encoder", [6.65, LO-3.25, 0], GOLD_), ("EMA", [10.3, -1.85, 0], INK), ("predictor", [14.95, PRY+1.75, 0], CORAL_), ("embedding space", [16.6, -2.75, 1.5], INK)):
                q2, _ = cam(np.array([p], float)); s.text(s.lab[k], q2[0], a, c)
            w = np.linspace(0, 1, 30)[:, None]; A, B, M = np.array([9.0, UP-1.0, 0]), np.array([9.0, LO+1.0, 0]), np.array([10.9, 0, 0]); c = (1-w)**2*A + 2*w*(1-w)*M + w**2*B; c2, z = cam(c)
            for m_ in range(29):
                if (m_ + int(t*30)) % 4 < 2: s.add_item(-5, line(c2[m_:m_+2]), None, 0, INK, a, 2.4)
            s.add_item(-5, polys((np.array([[-.09, .12], [.09, .12], [0, -.09]]) + c2[-1])[None]), INK, a)

        # ---- 5. the word
        if t > 7.4:
            h = clip01((t - 7.42 - LD) / .36); m = h*h*(3 - 2*h); sl = LAND[LSRC]; wide = np.c_[GX[LSRC]*CELL1, GY[LSRC]*CELL1 + np.where(LSRC % 2, UP, LO), np.zeros(NL)]
            S0 = np.where((np.arange(NL) % 5 < 2)[:, None], np.c_[sl[:, 0], surf(sl[:, 0], sl[:, 1], t) + .1, sl[:, 1]], wide)
            goal = np.c_[LET, np.zeros(NL)] + LCEN; sweep = bump(LET[:, 0] - .35*LET[:, 1], -6 + 15*clip01((t - 8.45)/.95), .75); sweep2 = bump(LET[:, 0] - .35*LET[:, 1], -6 + 15*clip01((t - 9.15)/.6), .75)
            goal[:, 2] += .32*sweep + .32*sweep2 + .05*np.sin(2.2*LET[:, 0] - 3*t)
            C = mix(S0, goal, m[:, None]) + LARC*(np.sin(np.pi*m)*.6)[:, None]; flash = np.exp(-max(t - 8.0, 0)*5) if t >= 7.98 else 0
            c0 = np.where((np.arange(NL) % 5 < 2)[:, None], np.where((BLK[LSRC] >= 0)[:, None], GOLD_, BLUE_), AVG[LSRC]); col = mix(c0, mix(INK, FINAL_COL, ss(t, 8.05, 8.7)), (m**4)[:, None])
            col = clip01(mix(col, np.ones(3), clip01(flash*.8 + .75*(sweep + sweep2))[:, None])); th = LROT[:, 0]*(1 - m); ti = LROT[:, 1]*(1 - m); sz = mix(.10, PX, m)
            U = np.stack([np.cos(th), 0*th, np.sin(th)], -1); W = np.stack([-np.sin(th), 0*th, np.cos(th)], -1); V = np.cos(ti)[:, None]*np.array([0, 1., 0]) + np.sin(ti)[:, None]*W; al = ss(t, 7.42, 7.5)
            for off, dm, bias in ((-.20, .28, .5), (-.10, .42, .25), (0, 1, 0)):
                q = C[:, None] + sz[:, None, None]*.9*(SQ[None, :, :1]*U[:, None] + SQ[None, :, 1:]*V[:, None]); q[..., 2] += off; q2, z = cam(q)
                for i in range(NL): s.add_item(z[i].mean() + bias, polys(q2[i][None]), col[i]*dm, al)
            r = out(t, 8.0, 8.9, 3)
            if 8.0 <= t < 8.9: s.add_item(40, DISC*[1.0, .62]*(1.2 + 9*r) + [0, .6], None, 0, INK, .5*(1-r)**2, 7*(1-r) + .5)
            k = out(t, 8.4, 8.95, 4); s.text(s.sub, np.array([0, -1.75 - .25*(1-k)]), ss(t, 8.4, 8.7)); k = out(t, 8.95, 9.45, 4); s.text(s.tag, np.array([0, -2.6 - .25*(1-k)]), ss(t, 8.95, 9.25), mix(INK, BGc, .3))

        # ---- the loss
        a = ss(t, 4.55, 4.85)*(1 - ss(t, 6.3, 6.5))
        if a > .01:
            s.text(s.eq, np.array([4.35, 3.1]), a); tt = np.linspace(4.55, min(t, 6.4), 60); xs = 2.55 + (tt - 4.55)/1.85*3.6; ys = 1.55 + .75*np.array([err(q)**2 for q in tt]); C2 = np.c_[xs, ys]
            s.add_item(-50, line(np.array([[2.55, 1.48], [6.15, 1.48]])), None, 0, INK, .25*a, 1.5); s.add_item(-50, line(C2), None, 0, CORAL_, a, 4); s.glow_dot(C2[-1], -51, .07, CORAL_, a, 2.6)
