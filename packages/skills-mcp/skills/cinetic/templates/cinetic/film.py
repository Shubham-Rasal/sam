"""Starter film: replace the drawing, keep the commands.

  film.py --still 20 70 170 --out work/stills      look at single frames (PNG)
  film.py --width 960 --out proxy.mp4              quick silent proxy
  film.py --out picture.mp4                        full-size silent picture
  film.py --cues cues.json                         sound cues for Sam's make_score
  film.py --mix picture.mp4 score.wav final.mp4    add the score, master to -14.5 LUFS

Times in the drawing code are frames at 60 fps; positions are 1920x1080 pixels.
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "studio/scripts"))

import skia as sk  # noqa: E402

import kinetic as kt  # noqa: E402
import stage as st  # noqa: E402

FPS, SECONDS = 60, 4.0  # 120 bpm: one beat is 30 frames
FRAMES = round(FPS * SECONDS)
W, H = 1920, 1080
FACE = str(ROOT / "fonts/Geist.ttf")
GROUND, INK, HOT = 0xFFF2F0EA, 0xFF15181E, 0xFFFF5A1F
SCALE = 1.0  # set by --width

# --- the event map, in frames: every move and every sound reads from here -------
WORDS = (8, 30)        # the two groups of the line arrive
SPLIT = (60, 88)       # one block becomes seven bars
GATHER = (132, 160)    # the bars come back together
HEIGHTS = (120, 190, 150, 270, 230, 350, 430)

LINE = kt.Phrase(kt.title(FACE, "One idea, seven answers", size=84, center=(.5, .24), axes={"wght": 500}),
                 ["One idea,", "seven answers"])


def bar(i, f):
    """Left, top, right, bottom of bar i. It starts and ends as a slice of one block."""
    out = st.travel(f, SPLIT[0] + 1.5 * i, SPLIT[1] + 1.5 * i)
    back = st.travel(f, GATHER[0] + 1.5 * (6 - i), GATHER[1] + 1.5 * (6 - i))
    p = out - back
    drop = 700 * (1 - st.arrive(f, -10, 16))  # already falling on frame 0
    x = st.mix(960 - 140 + 40 * i, 960 - 7 * 65 + 130 * i + 10, p)
    w = st.mix(40, 110, p)
    h = st.mix(280, HEIGHTS[i], p)
    base = st.mix(820, 900, p)
    return x, base - h - drop, x + w, base - drop


def scene(t, i):
    """t is the exact sub-frame time (motion), i the whole frame (cuts, text changes)."""
    f = t * FPS
    surface = sk.Surface.MakeRaster(sk.ImageInfo.Make(round(W * SCALE), round(H * SCALE), sk.kRGB_888x_ColorType,
                                                      sk.kOpaque_AlphaType))
    c = surface.getCanvas()
    c.scale(SCALE, SCALE)
    c.clear(GROUND)
    for k in range(7):
        c.drawRect(sk.Rect.MakeLTRB(*bar(k, f)), sk.Paint(AntiAlias=True, Color=HOT))
    for word in LINE.read(f, WORDS, half=2.2, offset=(0, 26)):
        word.draw(c, INK)
    return surface.toarray(colorType=sk.kRGB_888x_ColorType)[..., :3].copy()


def samples(t):
    """Motion-blur samples: more where things are fast, one where nothing moves."""
    f = t * FPS
    return 10 if f < 40 or SPLIT[0] <= f < SPLIT[1] + 12 or GATHER[0] <= f < GATHER[1] + 12 else 1


CUES = [(6, "thud", .7, 0), (WORDS[1], "tick", .5, 0), (SPLIT[0], "whoosh", .6, 0),
        *((SPLIT[1] - 14 + 3 * k, "pop", .35, k) for k in range(7)), (GATHER[1], "thud", .8, 0)]

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--still", type=int, nargs="+", metavar="FRAME")
    ap.add_argument("--width", type=int, default=W)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--stop", type=int, default=FRAMES)
    ap.add_argument("--cues", type=Path)
    ap.add_argument("--mix", nargs=3, metavar=("PICTURE", "SCORE", "OUTPUT"))
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    SCALE = a.width / W
    if a.cues:
        a.cues.write_text(json.dumps([dict(t=f / FPS, name=n, gain=g, step=s) for f, n, g, s in CUES], indent=1))
    elif a.mix:
        st.finish(a.mix[0], a.mix[2], SECONDS, FPS, bed=(a.mix[1], 0), fade=.05)
        print(a.mix[2])
    elif not a.out:
        ap.error("--out is needed")
    elif a.still:
        import cv2
        a.out.mkdir(parents=True, exist_ok=True)
        for i in a.still:
            cv2.imwrite(str(a.out / f"{i:04d}.png"), st.expose(scene, i, FPS, samples)[..., ::-1])
    else:
        st.render(scene, a.out, SECONDS, a.width, round(a.width * H / W), FPS, samples, start=a.start, stop=a.stop)
