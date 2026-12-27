"""Comic-ink kit: flat inked illustrations, retro windows, torn stickers and chunky captions for vertical films.

    from ink_kit import *
    f = Film('hf', duration=6, bpm=120)
    f.field('tomato')
    f.lettering('MESSY', 540, 520, at=f.b(1))
    f.caption('MAKE IT', at=0, dur=.5)
    f.write()

A frame is 1080x1920 at 24 fps. Drawings are SVG centred on (0, 0) and placed with x, y. Times are seconds;
f.b(n) is beat n. write() makes <out>/index.html and <out>/cues.json (for make_score).
"""
import json, math, random
from pathlib import Path

C = dict(ink='#0a0a0a', cream='#f4ecd8', burst='#e6dbcb', yellow='#fbd909', tomato='#fe6541', brick='#cf4431', oxblood='#6f2619',
         grid='#3b7b50', gridline='#4c8a5a', blue='#174cfc', denim='#3a89c2', kelly='#04af4f', marigold='#fcb425', orange='#fca900',
         butter='#f9e467', title='#e6d366', lime='#12eb10', wred='#c04d3e', wyellow='#f4cb4e', coffee='#3a1d0d')
FONTS = ('https://fonts.googleapis.com/css2?family=Courier+Prime:wght@700&family=Inter:wght@400..700&family=Luckiest+Guy'
         '&family=Permanent+Marker&family=Poppins:wght@800&display=block')


def col(c):
    return C.get(c, c)


# ------------------------------------------------------------------ drawing: paths, then ink()
def rr(x, y, w, h, r=16):
    """Rounded rectangle path."""
    r = min(r, w / 2, h / 2)
    return (f'M{x + r} {y}H{x + w - r}Q{x + w} {y} {x + w} {y + r}V{y + h - r}Q{x + w} {y + h} {x + w - r} {y + h}'
            f'H{x + r}Q{x} {y + h} {x} {y + h - r}V{y + r}Q{x} {y} {x + r} {y}Z')


def ell(cx, cy, rx, ry=None):
    ry = rx if ry is None else ry
    return f'M{cx - rx} {cy}A{rx} {ry} 0 1 1 {cx + rx} {cy}A{rx} {ry} 0 1 1 {cx - rx} {cy}Z'


def poly(*pts):
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'


def ink(d, fill='cream', sw=7, shadow=0, more=''):
    """A flat shape with an ink outline; shadow = hard offset down-right, never blurred (12-16 for big shapes)."""
    s = ''
    if shadow:
        n = max(2, math.ceil(shadow / 4))
        s = ''.join(f'<path d="{d}" transform="translate({shadow * k / n:.1f} {shadow * k / n:.1f})" fill="{C["ink"]}" '
                    f'stroke="{C["ink"]}" stroke-width="{sw}" stroke-linejoin="round"/>' for k in range(1, n + 1))
    return s + f'<path d="{d}" fill="{col(fill)}" stroke="{C["ink"]}" stroke-width="{sw}" stroke-linejoin="round" {more}/>'


def line(d, color='ink', sw=7, more=''):
    return f'<path d="{d}" fill="none" stroke="{col(color)}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" {more}/>'


def inkline(d, color='cream', sw=12, edge=6):
    """A coloured line with an ink edge (arrows, cables, steam)."""
    return line(d, 'ink', sw + edge * 2) + line(d, color, sw)


def g(svg, x=0, y=0, rot=0, s=1, id=None):
    """Group. An inner group with an id can be moved from a js() hook."""
    i = f' id="{id}"' if id else ''
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><g{i}>{svg}</g></g>'


def burst_path(r, points=12, inner=.62, seed=1, jitter=.3):
    """Irregular comic starburst, 9-14 points."""
    R, p = random.Random(seed), []
    for i in range(points * 2):
        a = math.pi * i / points + (R.random() - .5) * .16
        q = r * (1 - R.random() * jitter) if i % 2 == 0 else r * inner * (1 - R.random() * .12)
        p.append((math.sin(a) * q, -math.cos(a) * q))
    return poly(*p)


def star_path(r):
    """Four-point concave sparkle."""
    k = r * .16
    return f'M0 {-r}Q{k} {-k} {r} 0Q{k} {k} 0 {r}Q{-k} {k} {-r} 0Q{-k} {-k} 0 {-r}Z'


def landscape(w, h, id='land'):
    """Stand-in footage: sky, sun, hills and two clouds ({id}-c1, {id}-c2) to drift from a hook."""
    x, y = -w / 2, -h / 2
    hill = lambda n, top, amp: f'M{x - 20} {-y + 20}V{top}' + ''.join(f'q{w / n / 2:.0f} {-amp} {w / n:.0f} 0' for _ in range(n + 1)) + f'V{-y + 20}Z'
    cloud = 'M-60 24H60Q84 20 76 -2Q66 -20 44 -14Q30 -48 -6 -38Q-32 -34 -34 -10Q-70 -14 -74 8Q-74 24 -60 24Z'
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{C["denim"]}"/>' + ink(ell(w * .2, y + h * .3, h * .14), 'marigold', 6)
            + g(ink(cloud, 'cream', 5), x + w * .22, y + h * .3, s=h / 420, id=f'{id}-c1') + g(ink(cloud, 'cream', 5), x + w * .5, y + h * .16, s=h / 620, id=f'{id}-c2')
            + ink(hill(4, -y - h * .3, h * .2), 'kelly', 6) + ink(hill(3, -y - h * .13, h * .16), 'grid', 6))


def contents(svg, w, h, r=10, id='c'):
    """Clip svg to a w x h box centred on 0, 0, and ink its edge."""
    d = rr(-w / 2, -h / 2, w, h, r)
    return f'<clipPath id="{id}-clip"><path d="{d}"/></clipPath><g clip-path="url(#{id}-clip)">{svg}</g>' + ink(d, 'none', 6)


# ------------------------------------------------------------------ the film
class Film:
    """at/end are seconds. Every element belongs to the current scene() and is cut when it ends."""

    def __init__(self, out='hf', duration=8, bpm=120, seed=7):
        self.out, self.duration, self.bpm, self.seed = Path(out), duration, bpm, seed
        self.fields, self.nodes, self.caps, self.glitches, self.hooks, self.cues = [], [], [], [], [], []
        self.t0, self.t1, self.n = 0, duration, 0

    def b(self, beat):
        return beat * 60 / self.bpm

    def scene(self, start, end):
        """Elements added after this live inside start..end. Give the first ones an at just before start (start - .3), so the cut does
        not open on an empty field."""
        self.t0, self.t1 = start, end
        return self

    def cue(self, t, name, gain=.6, step=None):
        """A sound at t. Names: see make_score. Elements add their own; pass sfx=None to keep one quiet."""
        if t >= 0:
            self.cues.append({'t': round(t, 3), 'name': name, 'gain': gain, **({'step': step} if step is not None else {})})

    def field(self, color='tomato', at=0, grid=False, wipe=None, sfx='swish'):
        """The one loud colour behind everything. From the second on it wipes in from the left (wipe=False: a cut)."""
        wipe = at > 0 if wipe is None else wipe
        if self.fields and at < self.fields[-1]['at']:
            raise ValueError('add fields in time order')
        c = col(color)
        mix = '#' + ''.join(f'{int(int(c[i:i + 2], 16) * .83 + int(C["cream"][i:i + 2], 16) * .17):02x}' for i in (1, 3, 5))
        self.fields.append(dict(fill=c, line=C['gridline'] if c == C['grid'] else mix, at=at, grid=grid, wipe=wipe))
        if wipe and sfx:
            self.cue(at, sfx, .7)

    def _node(self, sfx, gain, **k):
        self.n += 1
        k['at'] = self.t0 if k.get('at') is None else k['at']
        k['end'] = self.t1 if k.get('end') is None else k['end']
        if k['end'] <= k['at']:
            raise ValueError(f"element at {k['at']}s ends at {k['end']}s: check the scene() it is in")
        k['id'] = k.get('id') or f'n{self.n}'
        k['from'] = max(k['at'], self.t0)  # an at before the scene starts means it is already moving on the first frame
        self.nodes.append(dict(dict(x=0, y=0, rot=0, scale=1, twos=True, enter='pop', travel=420, seed=self.seed * 31 + self.n), **k))
        if sfx:
            self.cue(k['at'], sfx, gain)
        return k['id']

    def add(self, svg, x, y, at=None, enter='pop', sfx='pop', gain=.5, **k):
        """Any drawing. enter: pop | slap | slide (up) | side | cut. exit='shrink'|'drop' with exit_at.
        loop: {'sway': deg, 'bob': px, 'spin': deg/s, 'twinkle': period, 'period': s}. moves: [{at, d, ease, x, y, rot, s}].
        twos=False runs it at 24 fps (windows and UI); drawings stay on twos."""
        return self._node(sfx, gain, type='svg', svg=svg, x=x, y=y, at=at, enter=enter, **k)

    def lettering(self, text, x, y, size=200, at=None, fill='title', font='display', stagger=.05, fit=940, depth=None, sfx='tick', **k):
        """Display (Luckiest Guy) or comic (Permanent Marker) caps, letter by letter. Shrinks to fit."""
        at = self.t0 if at is None else at
        depth = (15 if font == 'display' else 6) if depth is None else depth
        if sfx:
            for i in range(0, len(text.replace(' ', '')), 2):
                self.cue(at + i * stagger, sfx, .4, i // 2)
        return self._node(None, 0, type='lettering', text=text.upper(), x=x, y=y, size=size, at=at, fill=col(fill), font=font, stagger=stagger,
                          fit=fit, depth=depth, enter='cut', **k)

    def sticker(self, text, x, y, at=None, size=88, rot=-2, shape='paper', sfx='stamp', **k):
        """Sentence-case words on torn paper; shape='ellipse' for the first words. Slaps in."""
        return self._node(sfx, .5, type='label', role='sticker', text=text, x=x, y=y, at=at, size=size, rot=rot, shape=shape,
                          fill=C['orange' if shape == 'ellipse' else 'cream'], enter='slap', **k)

    def tag(self, text, x, y, at=None, size=48, rot=-2, sfx='pock', **k):
        """Small lowercase typewriter tag with an ink edge."""
        return self._node(sfx, .5, type='label', role='tag', text=text, x=x, y=y, at=at, size=size, rot=rot, shape='paper', fill=C['cream'], enter='slap', **k)

    def burst(self, x, y, r=300, at=None, fill='marigold', points=12, inner=.62, sfx='slam', gain=.6, **k):
        k.setdefault('loop', {'sway': 2.5, 'period': 1.5})
        return self.add(ink(burst_path(r, points, inner, self.seed + self.n), fill, 8), x, y, at, sfx=sfx, gain=gain, **k)

    def sparkle(self, x, y, r=34, at=None, period=1.6, **k):
        return self.add(ink(star_path(r), 'cream', 4), x, y, at, enter='cut', sfx=None, loop={'twinkle': period}, **k)

    def window(self, x, y, w, h, svg='', title=None, color='wred', at=None, bar=64, id=None, enter='slide', sfx='whoosh', **k):
        """Retro OS window; w, h are the picture inside, svg is centred on it. title: a name for the cream tag (None = no title row)."""
        wid, e, bar = id or f'w{self.n + 1}', 24, bar if title else 0
        s = ink(rr(-w / 2 - e, -h / 2 - e - bar, w + e * 2, h + e * 2 + bar, 14), color, 8, 14)
        if title:
            ty, tw = -h / 2 - e / 2 - bar / 2 - 2, len(title) * 34 * .6 + 26
            s += ink(ell(-w / 2 + 18, ty, 17), color, 5) + ink(rr(-w / 2 + 50, ty - 24, tw, 48, 2), 'cream', 4)
            s += (f'<text id="{wid}-title" x="{-w / 2 + 63}" y="{ty + 11}" font-family="Courier Prime" font-weight="700" font-size="34" fill="{C["ink"]}">{title}</text>')
            s += inkline(f'M{w / 2 - 34} {ty - 15}l30 30m0 -30l-30 30', 'wyellow', 6, 4)
        s += contents(svg, w, h, 8, wid)
        k.setdefault('twos', False)
        return self.add(s, x, y, at, enter=enter, sfx=sfx, gain=.6, id=wid, **k)

    def draw(self, d, svg, width, at=None, dur=.4, x=0, y=0, sfx='select', gain=.4, **k):
        """Reveal svg along the path d, as if drawn. width covers the drawing's thickness."""
        return self._node(sfx, gain, type='draw', d=d, svg=svg, width=width, at=at, dur=dur, x=x, y=y, enter='cut', **k)

    def arrow(self, d, tip, angle, at=None, dur=.35, color='cream', **k):
        """Hand-drawn arrow along d; tip (x, y) and the direction it points in degrees."""
        at = self.t0 if at is None else at
        a = lambda o: (tip[0] - 46 * math.cos(math.radians(angle + o)), tip[1] - 46 * math.sin(math.radians(angle + o)))
        (x1, y1), (x2, y2) = a(35), a(-35)
        self.draw(d, inkline(d, color), 40, at, dur, **k)
        return self.draw(f'M{x1:.0f} {y1:.0f}L{tip[0]} {tip[1]}L{x2:.0f} {y2:.0f}', inkline(f'M{x1:.0f} {y1:.0f}L{tip[0]} {tip[1]}L{x2:.0f} {y2:.0f}', color), 40,
                         at + dur * .7, .15, sfx=None, **k)

    def caption(self, text, at, dur=.4, y=1520, size=84, fill='butter'):
        """One to three words, hard cut in and out."""
        if len(text.split()) > 3:
            raise ValueError(f'caption "{text}": three words at most, split it')
        self.caps.append(dict(text=text.upper(), at=at, dur=dur, y=y, size=size, fill=col(fill)))

    def captions(self, groups, at=0, **k):
        """[('MOST OF', .4), ('THE EDIT', .5), ...] back to back. An empty text is a rest."""
        for text, dur in groups:
            if text:
                self.caption(text, at, dur, **k)
            at += dur
        return at

    def glitch(self, at, frames=7, sfx='skid'):
        """Ends on a cut at at + frames / 24: start the next scene there. Returns that time."""
        self.glitches.append(dict(at=at, frames=frames))
        if sfx:
            self.cue(at, sfx, .8)
        return at + frames / 24

    def js(self, body):
        """Extra motion, run every frame: a function body with t (seconds) and K (el, set, twos, pop, slap, slide, outCubic, inBack, rng, clamp).
        It must depend on t alone."""
        self.hooks.append(body)

    def end_card(self, at, logo, words, tag_above=None, tags=(), picture=None, field='grid'):
        """Logo tile, small tag, two stacked words, tags, then a window with a burst behind; built top-down 0.12 s apart."""
        self.field(field, at, grid=True, wipe=False)
        self.scene(at, self.duration)
        t = iter(at + .12 * (i - 1) for i in range(20))
        self.add(ink(rr(-84, -84, 168, 168, 20), 'lime', 8, 12) + logo, 540, 330, next(t), enter='slap', sfx='ping')
        if tag_above:
            self.tag(tag_above, 330, 480, next(t), 52, -4)
        for i, w in enumerate(words):
            self.lettering(w, 540, 610 + i * 205, 220, next(t), stagger=.04, rot=-2 + i * 3, fit=860)
        y = 610 + len(words) * 205 - 20
        for i, w in enumerate(tags):
            self.tag(w, 540 + (-14 if i % 2 else 14), y + i * 70, next(t), 50, 2 - 3 * (i % 2))
        y += len(tags) * 70 + 230
        self.burst(800, y + 170, 270, next(t), 'burst', 11, .42, gain=.4)
        self.window(540, y, 540, 300, picture or landscape(540, 300, 'endland'), None, 'wyellow', next(t), enter='pop', sfx='pop')
        if not picture:
            self.js("const u=K.twos(t);K.set('endland-c1',`translate(${-u*10} 0)`);K.set('endland-c2',`translate(${u*9} 0)`)")
        for x, yy, p in ((210, 300, 1.7), (850, 420, 2.1), (190, 1240, 1.9), (880, 960, 1.5)):
            self.sparkle(x, yy, 32, at + .3, p)

    def write(self):
        self.out.mkdir(parents=True, exist_ok=True)
        spec = dict(duration=self.duration, seed=self.seed, colors=C, fields=self.fields, nodes=self.nodes, captions=self.caps, glitches=self.glitches, hooks=self.hooks)
        near = {}  # one effect per moment: the loudest within 70 ms
        for c in sorted(self.cues, key=lambda c: -c['gain']):
            if c['t'] < self.duration and not any(abs(c['t'] - t) < .07 for t in near):
                near[c['t']] = c
        (self.out / 'cues.json').write_text(json.dumps({'cues': [near[t] for t in sorted(near)]}, indent=1))
        score = self.out / 'score' / 'score.wav'
        audio = f'<audio id="score" src="score/score.wav" data-start="0" data-duration="{self.duration}" data-track-index="9" data-volume="1"></audio>' if score.exists() else ''
        box = 'x="-30" y="-30" width="1140" height="1980" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"'
        boil = ''.join(f'<filter id="boil{i}" {box}><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="2" seed="{11 + i * 5}" result="n"/>'
                       f'<feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>' for i in range(4))
        tear = ''.join(f'<filter id="tear{i}" {box}><feTurbulence type="fractalNoise" baseFrequency="0.0004 {.012 + i * .009:.3f}" numOctaves="2" seed="{3 + i * 7}" result="n"/>'
                       f'<feDisplacementMap in="SourceGraphic" in2="n" scale="{40 + i * i * 34}" xChannelSelector="R" yChannelSelector="A" result="d"/>'
                       f'<feOffset in="d" dx="{-8 - i * 7}" result="l"/><feOffset in="d" dx="{8 + i * 7}" dy="{i * 2}" result="r"/>'
                       '<feColorMatrix in="l" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="R"/><feColorMatrix in="r" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="B"/>'
                       '<feColorMatrix in="d" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="G"/><feBlend in="R" in2="G" mode="screen" result="RG"/><feBlend in="RG" in2="B" mode="screen"/></filter>'
                       for i in range(6)) if self.glitches else ''
        static = '<canvas id="ink-static" width="540" height="1130"></canvas>' if self.glitches else ''
        runtime = (Path(__file__).parent / 'ink_runtime.js').read_text(encoding='utf-8')
        payload = json.dumps(spec, ensure_ascii=False).replace('</', '<\\/')
        (self.out / 'index.html').write_text(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=1080, height=1920" />
<link rel="stylesheet" href="{FONTS}" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>
  html, body {{ margin: 0; background: {self.fields[0]['fill'] if self.fields else C['ink']}; }}
  #main {{ position: relative; width: 100%; height: 100%; overflow: hidden; }}
  #ink-stage {{ position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; }}
  #main canvas {{ position: absolute; pointer-events: none; }}
  #ink-mottle {{ left: 0; top: 0; width: 1080px; height: 1920px; mix-blend-mode: multiply; opacity: .3; }}
  #ink-grain {{ width: 1400px; height: 2240px; mix-blend-mode: overlay; opacity: .13; }}
  #ink-static {{ left: 0; width: 1080px; height: 2260px; opacity: 0; }}
</style>
</head>
<body>
<div id="main" data-composition-id="main" data-start="0" data-duration="{self.duration}" data-width="1080" data-height="1920" data-fps="24">
  <svg id="ink-stage" viewBox="0 0 1080 1920" data-layout-allow-overflow>
    <defs id="ink-defs">{boil}{tear}</defs>
    <g id="ink-all"><g id="ink-boil"></g><g id="ink-top"></g></g>
  </svg>
  {static}
  <canvas id="ink-mottle" width="540" height="960"></canvas>
  <canvas id="ink-grain" width="933" height="1493"></canvas>
  {audio}
</div>
<script>window.INK_SPEC = {payload};</script>
<script>{runtime}</script>
</body>
</html>
''', encoding='utf-8')
        print(f'{self.out}/index.html  {self.duration}s  {len(self.nodes)} elements, {len(self.caps)} captions, {len(near)} cues' + ('' if audio else '  (no score yet)'))
