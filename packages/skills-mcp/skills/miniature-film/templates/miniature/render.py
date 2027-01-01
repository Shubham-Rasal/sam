"""Draw a film with several Blenders at once, then finish it.  python render.py -h

  python render.py film.py --sheet                          the characters from four sides, and their faces
  python render.py film.py --still 0.4 2 3.9                look at single moments, with a score for how well people stand out
  python render.py film.py --height 540 --samples 16 --out proxy1.mp4
  python render.py film.py --out picture1.mp4               1080p24
  python render.py film.py --only 2 3.5 --out picture2.mp4  draw those seconds again, keep the other frames
  python render.py film.py --cues cues.json                 sound cues for make_score
  python render.py --mix picture2.mp4 score/score.wav ../../exports/v1.mp4

Needs Blender 4.3 or newer and ffmpeg. SAM_BLENDER and SAM_FFMPEG point at them when they are not in the usual places.
"""
import argparse, glob, json, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).resolve().parent
FFMPEG = os.environ.get("SAM_FFMPEG") or shutil.which("ffmpeg") or next(iter(glob.glob(str(Path.home()/".sam/bin/ffmpeg*"))), "ffmpeg")

def blender():
    try: spots = [os.environ.get("SAM_BLENDER"), shutil.which("blender"), "/Applications/Blender.app/Contents/MacOS/Blender", str(Path.home()/"Applications/Blender.app/Contents/MacOS/Blender"), "/snap/bin/blender",
                  *sorted(glob.glob(os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Blender Foundation", "Blender *", "blender.exe")), reverse=True)]
    except OSError: spots = []
    return next((s for s in spots if s and os.path.exists(s)), None) or sys.exit("Blender is not installed. Ask the person before you install it: brew install --cask blender (Mac), "
        "winget install BlenderFoundation.Blender (Windows), sudo snap install blender --classic (Linux), or https://www.blender.org/download. Set SAM_BLENDER if it is somewhere unusual.")

def ask(**job):
    """One Blender, one job. Its own chatter only shows when something goes wrong."""
    r = subprocess.run([blender(), "-b", "--factory-startup", "--python-exit-code", "1", "-P", str(HERE/"engine.py"), "--", json.dumps(job)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    if r.returncode: raise SystemExit(f"Blender stopped ({job['do']} {job.get('shot', '')})\n{r.stdout[-3000:]}")
    for l in r.stdout.splitlines():
        if l.startswith(("NOTE", "DONE")): print(l, flush=True)

def ffmpeg(args, dst):
    """Encode next to dst and move into place, so a stopped encode never leaves a broken film."""
    dst = Path(dst); tmp = dst.with_name(f".{dst.stem}.part{dst.suffix}"); dst.parent.mkdir(parents=True, exist_ok=True)
    try: subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args), str(tmp)], check=True); tmp.replace(dst)
    finally: tmp.unlink(missing_ok=True)

# ---------------------------------------------------------------- the finish: deep blacks, warm middle, wine shadows, a little glow, dark corners
CURVE = [(0, 0), (.07, .005), (.20, .126), (.40, .450), (.62, .780), (.82, .962), (1, 1)]
def curve(x):
    """A smooth line through CURVE that never overshoots (Fritsch-Carlson)."""
    X, Y = zip(*CURVE); n = len(X); h = [X[i+1] - X[i] for i in range(n-1)]; d = [(Y[i+1] - Y[i])/h[i] for i in range(n-1)]
    m = [d[0]] + [0 if d[i-1]*d[i] <= 0 else (2*h[i] + h[i-1] + h[i] + 2*h[i-1])/((2*h[i] + h[i-1])/d[i-1] + (h[i] + 2*h[i-1])/d[i]) for i in range(1, n-1)] + [d[-1]]
    i = max(0, min(n-2, next((k for k in range(n-1) if x <= X[k+1]), n-2))); t = (x - X[i])/h[i]
    return (2*t**3 - 3*t*t + 1)*Y[i] + (t**3 - 2*t*t + t)*h[i]*m[i] + (3*t*t - 2*t**3)*Y[i+1] + (t**3 - t*t)*h[i]*m[i+1]
def look(dst, n=49, sat=.98):
    clip = lambda v: min(1, max(0, v)); lines = [f"LUT_3D_SIZE {n}"]
    for b in range(n):
        for g in range(n):
            for r in range(n):
                R, G, B = r/(n-1), g/(n-1), b/(n-1); y = .299*R + .587*G + .114*B; k = curve(y); q = k/max(y, 1e-4); sh = clip(1 - k/.30)*clip(k/.05); md = clip(1 - abs(k - .45)/.35)
                lines.append(" ".join(f"{clip(k + (c*q - k)*sat + sh*s + md*w):.5f}" for c, s, w in ((R, .046, .022), (G, -.024, -.004), (B, .018, -.040))))
    dst.write_text("\n".join(lines) + "\n")
def corners(dst, w=480, h=270):
    px = bytes(round(255*(1 - .26*min(1, (((x+.5)/w - .5)**2*1.5 + ((y+.5)/h - .5)**2*1.9)*1.9))) for y in range(h) for x in range(w)); dst.write_bytes(b"P5 %d %d 255\n" % (w, h) + px)
def graph(w, h, caps=()):
    """[0] frames, [1] corners, [2...] captions -> [v]. Run ffmpeg in the folder that holds look.cube: a drive letter would end the filter's option."""
    s = (f"[0]format=gbrp12,split[a][b];[b]scale={w//4}:{h//4}:flags=area,colorlevels=rimin=.86:gimin=.86:bimin=.86,gblur=sigma={h/120:.2f},scale={w}:{h}:flags=bicubic,format=gbrp12[glow];[a][glow]blend=all_mode=screen:all_opacity=.10[c];"
         f"[1]scale={w}:{h}:flags=bicubic,format=gbrp12[dark];[c][dark]blend=all_mode=multiply,lut3d=look.cube:interp=tetrahedral[v0]")
    for i, (a, b, _) in enumerate(caps):                     # a soft dark cloud behind the letters, so that they read on grass and on sky
        s += f";[{i+2}]format=rgba,split[p{i}][q{i}];[q{i}]lutrgb=r=12:g=4:b=10,scale=iw/4:-1,gblur=sigma={h/170:.2f},lutrgb=a='min(255,val*2.1)',gblur=sigma={h/220:.2f},scale={w}:{h}[r{i}];[r{i}][p{i}]overlay=format=rgb,format=rgba,fade=in:st={a}:d=0.18:alpha=1,fade=out:st={b-.18:.3f}:d=0.18:alpha=1[t{i}];[v{i}][t{i}]overlay=enable='between(t,{a},{b})'[v{i+1}]"
    return s + f";[v{len(caps)}]"

# ---------------------------------------------------------------- do the people stand out?
def separation(png, mask, w=640, h=360):
    """The colour step across the outline of the people, block by block: (median step, % of the outline that melts into the background)."""
    raw = lambda f, fmt: subprocess.run([FFMPEG, "-v", "error", "-i", str(f), "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo", "-pix_fmt", fmt, "-"], capture_output=True, check=True).stdout
    rgb, M = raw(png, "rgb24"), [v > 128 for v in raw(mask, "gray")]
    def dist(on):                                            # steps to the nearest pixel that is `on`
        d = [0 if v else 99 for v in on]
        for y in range(h):
            for x in range(w):
                i = y*w + x
                if x and d[i-1] + 1 < d[i]: d[i] = d[i-1] + 1
                if y and d[i-w] + 1 < d[i]: d[i] = d[i-w] + 1
        for i in range(w*h - 1, -1, -1):
            if i % w < w - 1 and d[i+1] + 1 < d[i]: d[i] = d[i+1] + 1
            if i + w < w*h and d[i+w] + 1 < d[i]: d[i] = d[i+w] + 1
        return d
    if not any(M): return None
    out, inn = dist(M), dist([not v for v in M]); box = {}
    for i in range(w*h):
        side = 0 if M[i] and 1 < inn[i] <= 6 else 1 if not M[i] and 2 < out[i] <= 9 else None
        if side is not None: b = box.setdefault((i % w//12, i//w//12), [[0]*4, [0]*4])[side]; b[0] += 1; b[1] += rgb[3*i]; b[2] += rgb[3*i+1]; b[3] += rgb[3*i+2]
    def lab(b):
        R, G, B = (v/12.92 if v <= .04045 else ((v + .055)/1.055)**2.4 for v in (c/b[0]/255 for c in b[1:])); f = lambda t: t**(1/3) if t > .008856 else 7.787*t + 16/116
        X, Y, Z = f((.4124*R + .3576*G + .1805*B)/.9505), f(.2126*R + .7152*G + .0722*B), f((.0193*R + .1192*G + .9505*B)/1.089); return 116*Y - 16, 500*(X - Y), 200*(Y - Z)
    steps = sorted(sum((p - q)**2 for p, q in zip(lab(a), lab(b)))**.5 for a, b in box.values() if a[0] > 10 and b[0] > 10)
    return (steps[len(steps)//2], 100*sum(s < 18 for s in steps)/len(steps)) if steps else None

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("film", nargs="?"); p.add_argument("--height", type=int, default=1080); p.add_argument("--samples", type=int, default=48); p.add_argument("--out")
    p.add_argument("--still", type=float, nargs="+", metavar="S"); p.add_argument("--sheet", action="store_true"); p.add_argument("--only", type=float, nargs=2, metavar=("FROM", "TO")); p.add_argument("--cues", metavar="JSON")
    p.add_argument("--jobs", type=int, default=max(1, min(3, (os.cpu_count() or 4)//4)), help="Blenders at once. They share one graphics card, so more than 3 rarely helps")
    p.add_argument("--mix", nargs=3, metavar=("PICTURE", "SCORE", "OUT")); a = p.parse_args()
    dst = a.mix[2] if a.mix else a.out
    if dst and Path(dst).exists(): p.error(f"{dst} exists. Number each version.")
    if a.mix: return ffmpeg(["-i", a.mix[0], "-i", a.mix[1], "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart"], dst)
    if not a.film: p.error("which film?")
    if not (a.still or a.sheet or a.cues or a.out): p.error("--sheet, --still, --cues, --out or --mix")
    film = Path(a.film).resolve(); work = HERE/"out"/film.stem; work.mkdir(parents=True, exist_ok=True); base = dict(film=str(film), out=str(work), height=a.height, samples=a.samples)
    ask(**base, do="info"); info = json.loads((work/"info.json").read_text()); fps, total = info["fps"], round(info["length"]*info["fps"]); H, W = a.height, round(a.height*16/18)*2
    if a.cues: Path(a.cues).write_text(json.dumps(info["cues"], indent=1)); return print(f"{len(info['cues'])} cues -> {a.cues}")
    look(work/"look.cube"); corners(work/"corners.pgm"); shots = [(n, round(x*fps), round(y*fps)) for n, x, y in info["shots"]]
    if [x for _, x, _ in shots] + [total] != [0] + [y for *_, y in shots]: p.error("SHOTS must follow on from each other, from 0 to LENGTH")
    of = lambda f: next(n for n, x, y in shots if x <= f < y)
    def finish(src, dst): subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(src), "-i", "corners.pgm", "-filter_complex", graph(W, H) + "format=rgb24[v]", "-map", "[v]", "-frames:v", "1", str(dst)], check=True, cwd=work)
    if a.sheet:
        ask(**base, do="sheet")
        for f in [work/"sheet.png", *sorted(work.glob("face-*.png"))]: finish(f, f.with_name("look-" + f.name)); f.unlink(); print(f.with_name("look-" + f.name))
        return
    if a.still:
        want = sorted({min(total - 1, round(t*fps)) for t in a.still}); raw = work/"raw"; raw.mkdir(exist_ok=True); names = {of(f) for f in want}
        with ThreadPoolExecutor(a.jobs) as ex: list(ex.map(lambda n: ask(**{**base, "out": str(raw)}, do="still", shot=n, frames=[f for f in want if of(f) == n]), names))
        def one(f):
            to = work/f"still-{f/fps:05.2f}.png"; finish(raw/f"{f:05d}.png", to); return to, separation(to, raw/f"{f:05d}-mask.png")
        with ThreadPoolExecutor(4) as ex:
            for to, s in ex.map(one, want): print(to, "nobody in frame" if not s else f"people against background: {s[0]:.0f} (aim for 35 or more), {s[1]:.0f}% of the outline lost" + ("  <- hard to make out" if s[0] < 30 or s[1] > 25 else ""))
        return
    seq = work/f"{H}p"; lo, hi = (max(0, int(a.only[0]*fps)), min(total, round(a.only[1]*fps))) if a.only else (0, total)
    if lo >= hi: p.error("--only is outside the film")
    if not a.only: shutil.rmtree(seq, ignore_errors=True)
    seq.mkdir(parents=True, exist_ok=True)
    for f in range(lo, hi): (seq/f"{f:05d}.png").unlink(missing_ok=True)
    jobs = []                                                # one set per job, so a shot is only split while there are Blenders to spare
    for n, x, y in shots:
        x, y = max(x, lo), min(y, hi); k = max(1, min(a.jobs, round((y - x)/(hi - lo)*a.jobs))) if y > x else 0
        jobs += [(n, list(range(x + (y - x)*i//k, x + (y - x)*(i + 1)//k))) for i in range(k)]
    if info["captions"]: jobs.append(("captions", []))
    with ThreadPoolExecutor(a.jobs) as ex: list(ex.map(lambda j: ask(**{**base, "out": str(seq)}, do="captions") if j[0] == "captions" else ask(**{**base, "out": str(seq)}, do="frames", shot=j[0], frames=j[1]), sorted(jobs, key=lambda j: -len(j[1]))))
    gone = [i for i in range(total) if not (seq/f"{i:05d}.png").exists()]
    if gone: raise SystemExit(f"{len(gone)} frames missing, first at {gone[0]/fps:.2f} s. Draw the whole film once before using --only.")
    # ffmpeg runs inside work/, where the look is, so every path it gets is absolute
    out = Path(a.out).resolve(); caps = info["captions"]; args = ["-framerate", fps, "-i", seq/"%05d.png", "-i", work/"corners.pgm"]
    for i in range(len(caps)): args += ["-framerate", fps, "-loop", 1, "-t", info["length"], "-i", seq/f"caption{i}.png"]
    os.chdir(work); ffmpeg([*args, "-filter_complex", graph(W, H, caps) + "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]", "-map", "[v]", "-frames:v", total, "-c:v", "libx264", "-crf", 16, "-preset", "slow",
                            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart"], out)
    print(f"{out}: {total} frames, {total/fps:g} s. Frames kept in {seq}")

if __name__ == "__main__": main()
