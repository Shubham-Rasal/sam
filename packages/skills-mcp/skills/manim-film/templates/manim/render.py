"""Render a film in parallel slices.  python render.py -h

  python render.py film.py --still 0.4 2 3.9               look at single moments first (no glow)
  python render.py film.py --fps 10 --height 540 --out proxy1.mp4
  python render.py film.py --out picture1.mp4              1080p60 with glow
  python render.py film.py --only 7.4 10 --out picture2.mp4    redo those seconds, keep the other frames
  python render.py film.py --cues cues.json                sound cues for make_score
  python render.py --mix picture2.mp4 score/score.wav ../../exports/v1.mp4
"""
import argparse, importlib.util, json, os, re, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

def ffmpeg(args, dst):
    """Encode next to dst and move into place, so a stopped encode never leaves a broken film."""
    dst = Path(dst); tmp = dst.with_name(f".{dst.stem}.part{dst.suffix}"); dst.parent.mkdir(parents=True, exist_ok=True)
    try: subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args), str(tmp)], check=True); tmp.replace(dst)
    finally: tmp.unlink(missing_ok=True)

def frames(film, a, b, fps, h, into):
    """Frames a..b-1 of the film as PNGs in into/. A slice that comes back short is an error, not a jump cut."""
    shutil.rmtree(into, ignore_errors=True); into.mkdir(parents=True)
    # ending half a frame early keeps float rounding from adding a frame
    env = {**os.environ, "T0": repr(a/fps), "T1": repr((b - .5)/fps), "PYTHONWARNINGS": "ignore"}
    r = subprocess.run([sys.executable, "-m", "manim", "render", str(film), "Film", "--format", "png-sequence", "--fps", str(fps), "-r", f"{h*16//9},{h}",
                        "--media_dir", str(into), "--disable_caching", "--progress_bar", "none", "-v", "ERROR"], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    got = sorted((into / "images").rglob("*.png"), key=lambda p: int(re.findall(r"\d+", p.stem)[-1]))
    if r.returncode or len(got) != b - a: raise SystemExit(f"{a/fps:.2f}-{b/fps:.2f} s: {len(got)} of {b-a} frames\n{r.stdout[-2500:]}")
    return got

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("film", nargs="?"); p.add_argument("--fps", type=int, default=60); p.add_argument("--height", type=int, default=1080); p.add_argument("--out")
    p.add_argument("--still", type=float, nargs="+", metavar="S"); p.add_argument("--only", type=float, nargs=2, metavar=("FROM", "TO")); p.add_argument("--cues", metavar="JSON")
    p.add_argument("--glow", type=float, default=1.0, help="0 turns it off"); p.add_argument("--jobs", type=int, default=min(10, max(1, (os.cpu_count() or 4) - 2)))
    p.add_argument("--mix", nargs=3, metavar=("PICTURE", "SCORE", "OUT")); a = p.parse_args()
    dst = a.mix[2] if a.mix else a.out
    if dst and Path(dst).exists(): p.error(f"{dst} exists. Number each version.")
    if a.mix:
        return ffmpeg(["-i", a.mix[0], "-i", a.mix[1], "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart"], dst)
    if not a.film: p.error("which film?")
    film = Path(a.film).resolve(); m = re.search(r"^LENGTH\s*=\s*([\d.]+)", film.read_text(), re.M)
    if not m: p.error(f"{film.name} needs a line like LENGTH = 10.0")
    here = Path(__file__).resolve().parent; os.environ["PYTHONPATH"] = os.pathsep.join(filter(None, [str(here), os.environ.get("PYTHONPATH")]))
    if a.cues:
        sys.path.insert(0, str(here)); s = importlib.util.spec_from_file_location("film", film); mod = importlib.util.module_from_spec(s); s.loader.exec_module(mod)
        return print(Path(a.cues).write_text(json.dumps(mod.CUES, indent=1)) and f"{len(mod.CUES)} cues -> {a.cues}")
    work = here / "out" / film.stem
    if a.still:
        def one(t):
            to = work / f"still-{t:05.2f}.png"; f = round(t*a.fps); shutil.move(frames(film, f, f + 1, a.fps, a.height, work / f"s{f}")[0], to); shutil.rmtree(work / f"s{f}"); return to
        with ThreadPoolExecutor(a.jobs) as ex: print(*ex.map(one, a.still), sep="\n")
        return
    if not a.out: p.error("--out, --still, --cues or --mix")
    total = round(float(m[1])*a.fps); seq = work / f"{a.height}p{a.fps}"; lo, hi = (max(0, int(a.only[0]*a.fps)), min(total, round(a.only[1]*a.fps))) if a.only else (0, total)
    if lo >= hi: p.error("--only is outside the film")
    if not a.only: shutil.rmtree(seq, ignore_errors=True)
    seq.mkdir(parents=True, exist_ok=True); n = min(a.jobs, max(1, (hi - lo)//4)); cuts = [lo + (hi - lo)*i//n for i in range(n + 1)]
    def part(ab):
        d = seq / f"part{ab[0]}"
        for i, f in enumerate(frames(film, *ab, a.fps, a.height, d)): f.replace(seq / f"{ab[0]+i:05d}.png")
        shutil.rmtree(d)
    with ThreadPoolExecutor(n) as ex: list(ex.map(part, zip(cuts, cuts[1:])))
    gone = [i for i in range(total) if not (seq / f"{i:05d}.png").exists()]
    if gone: raise SystemExit(f"{len(gone)} frames missing, first at {gone[0]/a.fps:.2f} s. Render the whole film once before using --only.")
    g, w = a.glow, a.height*16//9; blur = lambda sigma: f"scale=iw/4:ih/4:flags=area,gblur=sigma={sigma/4:.2f},scale={w}:{a.height}:flags=bicubic"   # a quarter-size blur looks the same, far quicker
    glow = f"split=3[a][b][c];[b]{blur(a.height/90)}[b1];[c]{blur(a.height/22)}[c1];[a][b1]blend=all_mode=screen:all_opacity={.34*g}[d];[d][c1]blend=all_mode=screen:all_opacity={.26*g}," if g else ""
    ffmpeg(["-framerate", a.fps, "-i", seq / "%05d.png", "-filter_complex", f"[0]format=gbrp,{glow}noise=alls=3:allf=t,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]", "-map", "[v]",
            "-frames:v", total, "-c:v", "libx264", "-crf", 14, "-preset", "medium", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart"], a.out)
    print(f"{a.out}: {total} frames, {total/a.fps:g} s. Frames kept in {seq}")

if __name__ == "__main__": main()
