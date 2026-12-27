"""Sam short-form kit: looks for vertical clips (Reels, TikTok, Shorts), on top of overlay_kit.py.

new_project puts both files in <project>/work/. Then write work/build.py:

    from short_kit import Short
    f = Short('work/base.edit.json', 'work/hf', look='bold', analysis='work/base.analysis.json')
    f.hook('One offer beats five', e=2.8)
    f.captions(hot=['one offer', 'a year'])
    f.punch(f.at('sell it'))
    f.write()            # prints the plan, the caption lines and every 'fix:' to act on

A look decides how captions are set and move. Parts (hook, question, steps, board, lower_third, badge, progress,
wave) are laid out by write(): clear of the face, inside the area the apps leave free, and never two in one place.
Everything in overlay_kit's Film (punch, broll, behind, number, sfx, ...) works here too. Standard library only.
"""
import array
import json
import os
import re
import subprocess
import sys

import overlay_kit
from overlay_kit import Film, esc, _norm

if not hasattr(Film, '_extras'):
    sys.exit('overlay_kit.py in this project is an older copy: replace it with the one in the explainer-graphics skill (templates/overlay_kit.py)')

FACES = {'anton': 'Anton', 'caveat': 'Caveat:wght@700', 'serif': 'Instrument+Serif:ital@1', 'jakarta': 'Plus+Jakarta+Sans:wght@700;800'}


def font_css(names):
    return 'https://fonts.googleapis.com/css2?' + '&'.join(f'family={FACES[n]}' for n in sorted(names)) + '&display=block'


FAMILY = {'anton': "400 {}px/{} 'Anton', sans-serif", 'jakarta': "800 {}px/{} 'Plus Jakarta Sans', 'Helvetica Neue', sans-serif",
          'serif': "italic 400 {}px/{} 'Instrument Serif', serif", 'caveat': "700 {}px/{} 'Caveat', cursive"}
# Width of each printable ASCII character at 100 px, so lines can be broken and sized before anything is rendered.
WIDTHS = {
    'anton': [23,23,43,55,46,106,52,21,29,29,45,36,24,31,23,41,49,33,49,49,49,49,49,49,49,49,24,25,32,31,32,49,86,49,48,47,49,41,40,48,50,23,47,47,40,75,50,49,47,49,48,46,40,47,47,71,48,45,41,32,41,32,47,37,32,48,50,49,50,49,28,50,51,24,26,49,25,76,50,50,50,50,35,47,31,50,46,70,46,46,39,34,22,34,49],
    'jakarta': [18,40,53,96,65,107,81,33,41,41,56,68,39,63,41,53,70,41,60,61,66,61,60,56,63,60,41,43,68,68,68,61,93,73,69,77,74,59,59,80,73,29,40,69,55,91,74,88,65,88,67,65,55,72,71,103,68,67,57,45,53,45,68,68,39,58,67,61,67,61,41,65,60,26,26,59,26,93,60,65,67,67,39,52,42,60,58,91,58,60,49,43,43,43,68],
    'serif': [17,28,37,63,42,59,53,24,35,35,45,53,22,43,22,26,46,25,40,37,39,39,41,37,44,41,30,30,53,53,53,36,67,46,48,48,54,45,41,51,55,25,25,50,41,67,54,54,47,54,53,42,46,54,46,65,55,48,43,33,26,33,43,37,36,47,43,35,47,35,27,40,48,29,27,45,24,75,52,41,45,43,37,30,27,51,41,61,45,42,39,32,25,32,53],
    'caveat': [24,21,24,56,45,60,56,12,33,33,36,45,20,33,20,33,45,45,45,45,45,43,47,45,45,44,20,20,45,45,45,37,64,51,52,48,59,53,47,49,57,41,32,51,43,73,62,51,47,49,54,50,46,48,49,72,52,50,52,33,33,33,45,45,35,45,44,36,40,33,30,36,47,20,21,37,18,57,46,36,38,38,36,35,33,37,33,52,34,34,32,33,33,33,45],
}

overlay_kit.STYLES['short'] = dict(bg='#17130f', accent='#FFD23F', ink='#17130f', paper='#FFFFFF', alert='#D92D20', good='#12B76A',
                                   display="'Anton', sans-serif", body="'Plus Jakarta Sans', 'Helvetica Neue', sans-serif",
                                   radius=36, shadow='0 24px 60px rgba(0,0,0,.35)', border='0', dark='#17130f')
overlay_kit.FONTS['short'] = font_css(FACES)

# size: px in a 1080-wide frame. words: most words in one caption. still: longest stretch (s) with no change of picture.
LOOKS = {
    'bold':    dict(font='anton', size=150, lh=1.06, upper=True, words=4, lines=2, anim='pop', accent='#FFD23F', still=4.5,
                    css='-webkit-text-stroke:10px rgba(12,10,8,.62);paint-order:stroke fill;text-shadow:0 8px 0 rgba(0,0,0,.55),0 0 38px rgba(0,0,0,.6)'),
    'pop':     dict(font='jakarta', size=112, lh=1.1, words=4, lines=2, anim='pop', accent='#FFD23F', still=4.5,
                    css='-webkit-text-stroke:10px rgba(12,10,8,.62);paint-order:stroke fill;letter-spacing:-.035em;text-shadow:0 5px 34px rgba(0,0,0,.8),0 2px 6px rgba(0,0,0,.5)'),
    'stack':   dict(font='anton', size=200, lh=1.04, upper=True, words=3, lines=2, anim='pop', accent='#FF5A3C', still=5.5,
                    css='-webkit-text-stroke:10px rgba(12,10,8,.62);paint-order:stroke fill;text-shadow:0 12px 60px rgba(0,0,0,.7)'),
    'native':  dict(font='jakarta', size=64, lh=1.45, words=7, lines=2, anim='chip', accent='#FFFFFF', still=5.5, css='color:#17130f;letter-spacing:-.02em'),
    'karaoke': dict(font='jakarta', size=106, lh=1.14, words=6, lines=2, anim='karaoke', accent='#FFD23F', still=4.5,
                    css='-webkit-text-stroke:10px rgba(12,10,8,.62);paint-order:stroke fill;letter-spacing:-.035em;text-shadow:0 5px 34px rgba(0,0,0,.75),0 2px 6px rgba(0,0,0,.5)'),
    'serif':   dict(font='serif', size=168, lh=1.02, words=5, lines=2, anim='fade', accent='#FFFFFF', still=8.0, css='-webkit-text-stroke:5px rgba(12,10,8,.62);paint-order:stroke fill;text-shadow:0 6px 60px rgba(0,0,0,.8),0 2px 10px rgba(0,0,0,.4)'),
    'neon':    dict(font='anton', size=180, lh=1.06, upper=True, words=3, lines=2, anim='pop', accent='#5CF2FF', still=3.5,
                    css='-webkit-text-stroke:8px rgba(12,10,8,.62);paint-order:stroke fill;text-shadow:0 0 50px rgba(92,242,255,.7),0 8px 0 rgba(0,0,0,.5)'),
}

# What the apps draw over the picture, px in 1080x1920: top, bottom, side. Estimates from public ad guidance, not
# official maps. 'any' keeps text inside all three from top to bottom.
PLATFORMS = {'any': (288, 672, 151), 'tiktok': (240, 660, 151), 'reels': (269, 672, 65), 'shorts': (288, 672, 192)}
# Where text may go when a close face leaves no other room: write() says when it had to.
LAST_RESORT = (200, 500)


def width(text, font, size, tracking=0.0):
    t = WIDTHS[font]
    return sum(t[ord(c) - 32] if 32 <= ord(c) < 127 else (100 if ord(c) > 0x2E80 else 62) for c in text) * size / 100 + tracking * size * len(text)


def wrap(text, font, size, room):
    """Lines of `text` no wider than room, as even as possible for that many lines."""
    ws = text.split()

    def fill(limit):
        out, cur = [], ''
        for w in ws:
            t = f'{cur} {w}'.strip()
            if cur and width(t, font, size) > limit:
                out.append(cur)
                cur = w
            else:
                cur = t
        return out + [cur]
    best = fill(room)
    n, limit = len(best), room
    while limit > room * 0.4:
        limit -= room * 0.03
        t = fill(limit)
        if len(t) > n or any(width(x, font, size) > limit for x in t):
            break
        best = t
    return best


def fit(text, font, size, room, lines, floor=0.6):
    """(size, lines): the largest size down to floor*size at which text fits `lines` lines."""
    s = size
    while True:
        ls = wrap(text, font, s, room)
        if (len(ls) <= lines and max(width(x, font, s) for x in ls) <= room) or s <= size * floor:
            return int(s), ls
        s *= 0.95


def stack_speakers(edit_json, top, bottom, zoom=1.0, out=None):
    """Two people in one wide shot, one above the other. Cut with aspect '16:9' and punch_in 1 first.
    top / bottom: (x, y) centre of each person's face in the wide frame, 0-1 (read them off view_frames). When the
    camera moves or people shift, a list of (seconds, x, y) on the cut's clock: the crop glides between them.
    zoom above 1 crops tighter. Writes <base>.stack.mp4 and its edit map; returns the path of the map for Short()."""
    E = json.load(open(edit_json, encoding='utf-8'))
    W, H = E['width'], E['height']
    if W < H:
        sys.exit('stack_speakers needs the wide shot: cut it again with aspect "16:9" and punch_in 1')
    keys = [[(0.0, *c)] if not isinstance(c[0], (list, tuple)) else sorted(c) for c in (top, bottom)]
    # Never wider than the space between the two, so neither half shows the other person.
    apart = abs(sum(k[1] for k in keys[0]) / len(keys[0]) - sum(k[1] for k in keys[1]) / len(keys[1])) * W
    cw = min(H * 1.125, W * 0.5, max(apart * 1.05, W * 0.3)) / zoom
    ch = cw / 1.125

    def track(pts):
        """An ffmpeg expression that runs through (t, value) points in straight lines."""
        out = f'{pts[-1][1]:.1f}'
        for (t0, v0), (t1, v1) in reversed(list(zip(pts, pts[1:]))):
            out = f'if(lt(t,{t1:.2f}),{v0:.1f}+({v1 - v0:.1f})*clip((t-{t0:.2f})/{max(0.01, t1 - t0):.2f},0,1),{out})'
        return out

    def crop(ks, where):  # where: how far down its half the face goes, so the caption bar on the seam stays off it
        x = track([(k[0], min(max(0, k[1] * W - cw / 2), W - cw)) for k in ks])
        y = track([(k[0], min(max(0, k[2] * H - ch * where), H - ch)) for k in ks])
        return f"crop={int(cw) // 2 * 2}:{int(ch) // 2 * 2}:'{x}':'{y}',scale=1080:960:flags=lanczos,setsar=1"
    for who, ks in zip(('top', 'bottom'), keys):
        edge = [f'{k[0]:.0f}' for k in ks if not 0.12 <= k[1] <= 0.88]
        if edge:
            print(f'pacing: the {who} speaker is at the very edge of the wide shot at {", ".join(edge)} s, so the camera itself may cut them off: look at those frames, then use another stretch or say so')
    v = out or re.sub(r'\.mp4$', '', E['out']) + '.stack.mp4'
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', E['out'], '-filter_complex',
                    f'[0:v]split[a][b];[a]{crop(keys[0], 0.38)}[t];[b]{crop(keys[1], 0.5)}[u];[t][u]vstack[v]', '-map', '[v]', '-map', '0:a?',
                    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', v], check=True)
    E.update(out=v, width=1080, height=1920, stacked=True)
    p = re.sub(r'\.mp4$', '.edit.json', v)
    json.dump(E, open(p, 'w', encoding='utf-8'), indent=1)
    return p


def make_room(edit_json, top=570, out=None):
    """Room for a card above someone who fills the frame, or whose hands must stay in sight. Cut with aspect '4:5'
    and punch_in 1 first. The picture moves down to `top` px (of 1920) and fades into a soft band above, made from its own top edge.
    Writes <base>.room.mp4 and its edit map; returns the path of the map. Run analyze_clip on the new video."""
    E = json.load(open(edit_json, encoding='utf-8'))
    W, H = E['width'], E['height']
    h = round(1080 * H / W / 2) * 2
    if h > 1500:
        sys.exit('make_room needs a shorter picture: cut it again with aspect "4:5" and punch_in 1')
    w = max(1080, -(-1080 * (1920 - top) // h) // 2 * 2 + 2 if top + h < 1920 else 1080)  # wide enough to reach the bottom edge
    h = round(w * H / W / 2) * 2
    v = out or re.sub(r'\.mp4$', '', E['out']) + '.room.mp4'
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', E['out'], '-filter_complex',
                    f"[0:v]split[a][b];[a]crop=iw:ih*0.07:0:0,scale=270:480,gblur=sigma=30,scale=1080:1920,setsar=1[bg];"
                    f"[b]scale={w}:{h}:flags=lanczos,crop=1080:{h},setsar=1,format=yuva420p[fg];"
                    f"color=black:s=1080x{h}:d=1:r=1,format=gray,geq='255*min(1,Y/150)',trim=end_frame=1,loop=-1:1:0[m];"
                    f"[fg][m]alphamerge[f];[bg][f]overlay=0:{top}:shortest=1,format=yuv420p[v]", '-map', '[v]', '-map', '0:a?',
                    '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-c:a', 'copy', '-movflags', '+faststart', v], check=True)
    E.update(out=v, width=1080, height=1920)
    p = re.sub(r'\.mp4$', '.edit.json', v)
    json.dump(E, open(p, 'w', encoding='utf-8'), indent=1)
    return p


class Short(Film):
    def __init__(self, edit_json, hf_dir, look='pop', accent=None, analysis=None, platform='any', sfx_kit=None, brand=None, base_video=None):
        if look not in LOOKS:
            sys.exit(f'no look called {look!r}: {", ".join(LOOKS)}')
        super().__init__(edit_json, hf_dir, style='short', sfx_kit=sfx_kit, analysis=analysis, brand=brand, base_video=base_video)
        if self.W >= self.H:
            sys.exit(f'{self.W}x{self.H} is not vertical: cut with aspect "9:16" (or use stack_speakers for two people)')
        self.look, self.L = look, dict(LOOKS[look])
        self.accent = accent or (brand or {}).get('accent') or self.L['accent']
        self.S['accent'] = self.accent if self.accent.upper() != '#FFFFFF' else '#FFD23F'
        self.u = self.W / 1080
        top, bottom, side = PLATFORMS[platform]
        self.safe = dict(top=top / 1920 * self.H, bottom=self.H - (bottom + 14) / 1920 * self.H, side=side / 1080 * self.W)  # 14: outline and pop-in
        self.last = dict(top=min(top, LAST_RESORT[0]) / 1920 * self.H, bottom=self.H - min(bottom, LAST_RESORT[1]) / 1920 * self.H)
        self.stacked = bool(self.E.get('stacked'))
        self.parts, self.notes, self._wave, self._progress, self._cap = [], [], False, False, None

    # ------------------------------------------------------------ what to put on
    def captions(self, hot=None, fix=None, breaks=None, max_words=None, size=None):
        """The look's captions, every word on its own time. hot: phrases to colour (figures are coloured by themselves).
        fix: {'as transcribed': 'as it should read'} for names and words the transcriber got wrong; timing is kept.
        breaks: phrases after which a new caption starts, where the automatic breaks read badly."""
        self._cap = dict(hot=hot or [], fix=fix or {}, breaks=breaks or [], words=max_words or self.L['words'], size=size or self.L['size'])

    def _part(self, kind, sid, s, e, **kw):
        if any(p['id'] == sid for p in self.parts):
            sys.exit(f'duplicate part id {sid}')
        s = max(0.0, s)
        self.parts.append(dict(kind=kind, id=sid, s=round(s, 2), e=round(min(e, self.total), 2), **kw))

    def _read(self, text):
        return 0.8 + 0.28 * len(text.split())

    def hook(self, text, s=0.0, e=None, kicker=None):
        """The promise in 3-8 words, on screen from the first frame: what a viewer with the sound off reads first."""
        self._part('card', 'hook', s, max(e or 0, s + max(2.2, self._read(text))), text=text, kicker=kicker)
        self._auto('whoosh', s, 0.2)

    def question(self, text, s=0.0, e=None, kicker='Question of the day', sid='question'):
        """A question on a card, for street interviews and Q&A. Stays up while it is being answered (give e)."""
        self._part('card', sid, s, max(e or 0, s + max(2.6, self._read(text))), text=text, kicker=kicker)
        self._auto('pop', s, 0.22)

    def title(self, sid, s, text, e=None, **_):
        """1-4 key words at the top, in the look."""
        self._part('card', sid, s, max(e or 0, s + max(1.5, self._read(text))), text=text, kicker=None)
        self._auto('pop', s, 0.22)

    def steps(self, title, items, e=None, grow=False):
        """Numbered steps, each from the moment it is said or done. items: [(text of 2-5 words, seconds)].
        One card at the top that changes; grow=True builds the whole list low in the frame instead and takes the
        captions' place, for clips with no speech."""
        items = sorted(items, key=lambda x: x[1])
        end = min(e or self.total, self.total)
        if grow:
            self._part('list', 'steps', 0 if items[0][1] < 1.5 else items[0][1] - 0.6, end, title=title, items=items)
        else:
            for i, (text, t) in enumerate(items):
                z = items[i + 1][1] - 0.07 if i + 1 < len(items) else min(end, t + 4.5)
                self._part('step', f'step{i + 1}', t - 0.05, max(z, t + 1), title=title, text=text, n=i + 1, of=len(items))
        for _, t in items:
            self._auto('pop', t, 0.22)

    def board(self, lines, s=None, e=None):
        """Working written out by hand on a chalkboard, line by line as it is said: [('2x = 6', seconds)]. Goes above
        the head when there is room (see make_room), else over the chest in the captions' place. The last line, the
        answer, always stays for 2.5 s."""
        lines = sorted(lines, key=lambda x: x[1])
        self._part('board', 'board', s if s is not None else lines[0][1] - 0.25, max(e or self.total, lines[-1][1] + 2.5), lines=lines)

    def lower_third(self, name, role=None, s=0.4, e=None, sid='lower'):
        """Who is speaking. Real names and roles only."""
        self._part('lower', sid, s, e or s + 4.0, name=name, role=role)
        self._auto('whoosh', s, 0.18)

    def badge(self, text='ON AIR', live=True):
        """A small label in the top corner for the whole clip, with a blinking dot when live."""
        self._part('badge', 'badge', 0, self.total, text=text, live=live)

    def wave(self):
        """A moving waveform under the captions, drawn from the clip's own sound."""
        self._wave = True

    def progress(self):
        """A thin line under the captions that fills as the clip plays."""
        self._progress = True

    def behind(self, sid, s, text, e=None, color='#FFFFFF'):
        super().behind(sid, s, text, e, color)

    def fill_gaps(self, max_gap=None, titles=False):
        """Push in on the speaker wherever the picture stays the same for too long for this look."""
        n = 0
        for a, z in self._still(max_gap):
            t = a + (max_gap or self.L['still']) * 0.7
            while t < z - 1.4:
                near = [w for w in self.words if abs(w['s'] - t) < 1.2 and _norm(w['w']) not in self.STOP]
                s = min(near, key=lambda w: abs(w['s'] - t))['s'] - 0.05 if near else t
                self.punch(s, min(z - 0.1, s + 2.4))
                n += 1
                t = s + 2.4 + (max_gap or self.L['still']) * 0.7
        return n

    # ------------------------------------------------------------ rhythm
    def effects(self):
        return sorted(super().effects() + [(p['s'], p['e'], p['kind'], p['id']) for p in self.parts if p['kind'] != 'badge'])

    def _changes(self):
        """Every moment the picture changes: cuts, effects in and out, list and board lines."""
        ts = {0.0, self.total}
        ts.update(x['start'] for x in self.E.get('segments', []))
        for s, e, _, _ in self.effects():
            ts.update((s, e))
        for p in self.parts:
            ts.update(t for _, t in (p['items'] if p['kind'] == 'list' else p['lines'] if p['kind'] == 'board' else []))
        return sorted(t for t in ts if 0 <= t <= self.total)

    def _still(self, limit=None):
        c = self._changes()
        return [(a, b) for a, b in zip(c, c[1:]) if b - a > (limit or self.L['still']) + 0.05]

    def pacing(self, *_):
        out = list(dict.fromkeys(self.notes))
        first = min([p['s'] for p in self.parts if p['kind'] != 'badge'] + [g[0] for g in getattr(self, '_shown', [])] + [99])
        if first > 0.7:
            out.append(f'nothing to read until {first:.1f} s: put hook() on the first frame')
        for a, z in self._still():
            out.append(f'{a:.1f}-{z:.1f} s: the picture does not change for {z - a:.1f} s (this look wants {self.L["still"]:.1f} at most); punch() on a strong word, b-roll, or fill_gaps()')
        if self.total > 60:
            out.append(f'{self.total:.0f} s long: most shorts hold 15-45 s; keep one idea')
        if not self._cap and self.words:
            out.append('no captions(): most people watch with the sound off')
        for b in self.behinds:
            for p in self.punches:
                if p['s'] < b['e'] and b['s'] < p['e']:
                    out.append(f'{p["k"]} overlaps behind {b["k"]}: the cut-out would slip off the speaker; move one')
        return out

    # ------------------------------------------------------------ layout
    def _face(self):
        """(hair top, chin) in px: the highest and lowest the head gets, leaving out the odd frame."""
        hs = sorted(h['box'][1] - 0.12 * h['box'][3] for h in self.A.get('heads', []))
        cs = sorted(h['box'][1] + h['box'][3] for h in self.A.get('heads', []))
        if not hs:
            return None
        k = len(hs) // 10
        return hs[k] * self.H, cs[-1 - k] * self.H

    def _steady(self):
        """Push-ins that keep the picture where the graphics expect it."""
        for p in self.punches:
            if self.stacked:  # a big push would crop whoever sits near an edge further
                p.update(ox=50, oy=50, scale=min(p['scale'], 1.06))
                continue
            over = [x['y'] + x['h'] for x in self.parts if x['spot'] == 'top' and x['s'] < p['e'] and p['s'] < x['e']]
            h = self.head((p['s'] + p['e']) / 2)
            if over and h:  # low enough that the hair does not rise into the badge or card, no lower: the chin has captions under it
                k = p['scale'] = min(p['scale'], 1.1)
                hair, mid = (h[1] - 0.12 * h[3]) * self.H, (h[1] + h[3] / 2) * self.H
                p['oy'] = round(max(hair, min(mid, (hair * k - max(over) - 12) / (k - 1))) / self.H * 100, 1)

    def _dim(self):
        """Says when nothing in the picture is bright. It reads the highlights, not the face: skin differs, light does not."""
        r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', self.base, '-vf',
                            'fps=1/2,scale=270:-2,signalstats,metadata=print:key=lavfi.signalstats.YHIGH:file=-', '-an', '-f', 'null', '-'],
                           capture_output=True, text=True).stdout
        v = [float(x) for x in re.findall(r'YHIGH=([\d.]+)', r)]
        if v and sum(v) / len(v) < 148:
            self.notes.append(f'the picture is dim (its bright parts reach {sum(v) / len(v):.0f} of 255; 160 or more looks lit): cut again with a stronger grade, unless the dark look is wanted')

    def _place(self):
        """Give captions and every part a place. Runs once, from write()."""
        u, H, W = self.u, self.H, self.W
        face = self._face()
        if not face and not self.stacked:
            self.notes.append('no face positions: pass analysis= (from analyze_clip) so captions and cards keep off the face')
        hair, chin = face or (0.24 * H, 0.52 * H)
        self.floor = self.safe['bottom']
        gap = 30 * u
        self._fit_captions(chin, gap)
        tall = max([g['h'] for g in self._groups] + [0])
        under = 150 * u if self._wave else 44 * u if self._progress else 0
        # Text ends at `floor`; the waveform and the progress line are not text and may sit just below it.
        floor = self.floor
        if self.stacked:
            self.cap_y = H / 2
            self.seam = max(tall, 150 * u) + 64 * u
            self.under_y = floor
        else:
            self.cap_y = min(max(0.655 * H, chin + gap + tall / 2), floor - tall / 2)
            self.under_y = self.cap_y + tall / 2 + 26 * u
        busy = [(self.under_y, self.under_y + under, 0, self.total)] if self._wave else []

        # The opening card says the problem, then the board takes its place.
        for b in [p for p in self.parts if p['kind'] == 'board']:
            for c in self.parts:
                if c['kind'] == 'card' and c['s'] <= b['s'] < c['e'] and c['e'] < b['e'] - 1:
                    b['s'] = round(c['e'] + 0.05, 2)
                    b['lines'] = [(t, max(at, b['s'] + 0.3 + 0.5 * n)) for n, (t, at) in enumerate(b['lines'])]
                    self.notes.append(f'board waits for the {c["id"]} card and starts at {b["s"]:.1f} s; for an earlier start leave the card out')
            for _, at in b['lines']:
                self._auto('click', at, 0.16)

        def free(y0, y1, p):
            return all(y1 <= a or y0 >= b or p['e'] <= s or p['s'] >= e for a, b, s, e in busy)
        for p in sorted(self.parts, key=lambda p: (p['kind'] != 'badge', p['s'])):
            self._size(p)
            h = p['h']
            top = self.safe['top']
            spots = []
            if p['kind'] == 'list':
                spots = [('low', floor - h)]
            elif p['kind'] == 'board':
                spots = [('top', self.safe['top'])] if p['over'] else [('low', max(chin + 20 * u, floor - h))]
                if p['fs'] < 80 * u:
                    self.notes.append(f'{p["id"]}: the writing is small ({p["fs"] / u:.0f} px): fewer lines, or cut 4:5 and use make_room(top=420) so it sits above the head')
            elif p['kind'] == 'badge':
                spots = [('top', H / 2 - self.seam / 2 - h - 26 * u if self.stacked else top)]
            elif self.stacked:
                spots = [('low', H / 2 - h / 2)]
                self.seam = max(self.seam, h + 50 * u) if p['kind'] != 'lower' else self.seam
            else:
                if p['kind'] == 'lower' and self.cap_y - tall / 2 - gap - h > chin + 10 * u:
                    spots.append(('mid', self.cap_y - tall / 2 - gap - h))
                ys = [y for y in [top] + sorted(b + 18 * u for a, b, s, e in busy if p['s'] < e and s < p['e']) + [self.last['top']]]
                # Over the hair is fine, over the eyes is not. A card that is too tall for the space gets smaller first.
                for over in (0.04, 0.2):
                    for y in (ys if over < 0.1 else ys[::-1]):
                        for k in (1, 0.88, 0.76):
                            self._size(p, k)
                            if y + p['h'] <= hair + over * (chin - hair):
                                spots.append(('top', y, k))
                self._size(p)
                spots.append(('low', min(max(self.cap_y - h / 2, chin + gap), floor - h)))
            got = None
            for spot in spots:
                self._size(p, *spot[2:])
                if free(spot[1], spot[1] + p['h'], p):
                    got = spot
                    break
            if not got:
                self.notes.append(f'{p["id"]} has nowhere to go at {p["s"]:.1f}-{p["e"]:.1f} s: another part is there; move or drop one')
                got = spots[-1]
            h = p['h']
            p['spot'], p['y'] = got[0], int(got[1])
            busy.append((got[1], got[1] + h, p['s'], p['e']))
            if got[0] == 'top' and got[1] < self.safe['top'] - 1:
                self.notes.append(f'{p["id"]}: the face is close, so it sits at y {got[1]:.0f}, where the apps draw over the picture; leave it out if the captions already say it')
            if p['spot'] == 'low' and p['kind'] in ('card', 'step', 'lower') and not self.stacked:
                self.notes.append(f'{p["id"]}: no room above the head, so it sits low, over the chest and hands, and any captions wait for it ({p["s"]:.1f}-{p["e"]:.1f} s); keep it short, or cut 4:5 and use make_room()')

    def _under_parts(self):
        """The progress line goes under a board or list, not through it."""
        for p in self.parts:
            if self._progress and p['kind'] in ('board', 'list') and p['spot'] == 'low':
                self.under_y = max(self.under_y, p['y'] + p['h'] + 22 * self.u)

    def _fit_captions(self, chin, gap):
        """Caption lines and size that fit between the chin and the apps' own buttons: smaller first, then one line."""
        u = self.u
        if self.stacked or not self._cap or not self.words:
            return self._make_groups()

        def tries(floor, sizes):
            for lines, k in sizes:
                self._make_groups(k, lines)
                if max((g['h'] for g in self._groups), default=0) <= floor - chin - gap * 0.5:
                    self.floor = floor
                    return True
            return False
        n = self.L['lines']
        steps = ((n, 1), (n, 0.88), (n, 0.8), (1, 1), (n, 0.72), (1, 0.86))
        if tries(self.safe['bottom'], steps):
            return
        if tries(self.last['bottom'], steps + ((1, 0.7), (1, 0.6))):
            self.notes.append(f'close face: captions end at y {self.floor:.0f}, lower than every app leaves free ({self.safe["bottom"]:.0f}); cut with punch_in 1 if you have not, else say a wider take would fix it')
        else:
            self.floor = self.last['bottom']
            self.notes.append('the captions reach the chin: the face is too close; cut with punch_in 1 if you have not, try captions(max_words=3), else say a wider take is needed')
        for part in ('_wave', '_progress'):
            if getattr(self, part):
                setattr(self, part, False)
                self.notes.append(f'{part[1:]}() left out: the face is too close to leave room for it under the captions')

    def _size(self, p, k=1.0):
        """Set the part's lines, text size and height."""
        u, room = self.u * k, self.W - 2 * self.safe['side']
        loud = self.L['font'] == 'anton'
        if p['kind'] == 'card':
            font = 'serif' if self.look == 'serif' else 'anton' if loud else 'jakarta'
            text = p['text'].upper() if loud else p['text']
            pad = 0 if font == 'serif' else 48 * u
            p['fs'], p['lines'] = fit(text, font, {'serif': 118, 'anton': 98, 'jakarta': 72}[font] * u, room - 2 * pad, 2)
            p['lh'] = {'serif': 1.04, 'anton': 1.16, 'jakarta': 1.18}[font]
            p['font'], p['pad'], p['k'] = font, pad, k
            p['h'] = len(p['lines']) * p['fs'] * p['lh'] + (0 if font == 'serif' else 56 * u) + (54 * u if p['kicker'] else 0)
        elif p['kind'] == 'step':
            p['fs'], p['lines'] = fit(p['text'], 'jakarta', 64 * u, room - 236 * u, 2 if k == 1 else 1)
            p['h'], p['k'] = max(150 * u, len(p['lines']) * p['fs'] * 1.12 + 116 * u), k
        elif p['kind'] == 'list':
            p['fs'], _ = fit(max((t for t, _ in p['items']), key=lambda t: width(t, 'jakarta', 10)), 'jakarta', 60 * u, room - 190 * u, 1)
            p['tfs'], p['tl'] = fit(p['title'], 'serif', 118 * u, room - 80 * u, 1)
            p['row'] = 128 * u
            p['h'] = 180 * u + len(p['items']) * (p['row'] + 18 * u)
        elif p['kind'] == 'board':
            most, _ = fit(max((t for t, _ in p['lines']), key=lambda t: width(t, 'caveat', 10)), 'caveat', 132 * u, room - 110 * u, 1, floor=0.45)
            n, face = len(p['lines']), self._face()
            hair, chin = face or (0.24 * self.H, 0.52 * self.H)
            above = (hair - 14 * u - self.safe['top'] - 74 * u) / n
            below = (self.safe['bottom'] - (44 * u if self._progress else 0) - chin - 20 * u - 74 * u) / n
            p['over'] = above >= 76 * u or above >= below  # above the head when it is readable there: the captions can stay
            p['fs'] = max(62 * u, min(most, above if p['over'] else below))
            p['h'] = n * p['fs'] + 74 * u
        elif p['kind'] == 'lower':
            p['fs'], _ = fit(p['name'] + ' ' + (p['role'] or ''), 'jakarta', 52 * u, room - 130 * u, 1)
            p['h'] = p['fs'] + 60 * u
        else:
            p['h'] = 82 * u

    # ------------------------------------------------------------ caption lines
    def _display(self):
        """The words as they should read: transcript words with `fix` applied, and which are hot."""
        ws = [dict(w=w['w'].strip(), s=w['s'], e=w['e'], hot=False) for w in self.words]
        n = [_norm(w['w']) for w in ws]
        into = list(range(len(ws)))  # which word a fixed phrase was folded into

        def spans(phrase):
            t = [x for x in map(_norm, phrase.split()) if x]
            return [i for i in range(len(n) - len(t) + 1) if t and n[i:i + len(t)] == t], len(t)
        for a, b in self._cap['fix'].items():
            at, k = spans(a)
            if not at:
                self.notes.append(f'fix: {a!r} is not in the transcript')
            for i in at:
                tail = re.search(r'[.,!?;:]*$', ws[i + k - 1]['w']).group()
                same = _norm(a) == _norm(b)  # only the punctuation is being corrected
                ws[i]['w'] = b if same or re.search(r'[.,!?;:]$', b) else b + tail
                ws[i]['e'] = ws[i + k - 1]['e']
                for j in range(i + 1, i + k):
                    ws[j]['w'], into[j] = '', i
        for ph in self._cap['hot']:
            at, k = spans(ph)
            if not at:
                fixed = [i for i, w in enumerate(ws) if w['w'] and _norm(ph) and _norm(w['w']) == _norm(ph)]
                if not fixed:
                    self.notes.append(f'hot: {ph!r} is not said')
                at, k = fixed, 1
            for i in at:
                for j in range(i, i + k):
                    ws[into[j]]['hot'] = True
        for ph in self._cap['breaks']:
            at, k = spans(ph)
            if not at:  # as it reads after `fix`
                n = [t for w in ws for t in [_norm(w['w'])]]
                whole = [i for i, t in enumerate(n) if t and t == _norm(ph)]
                at, k = (whole, 1) if whole else spans(ph)
            if not at:
                self.notes.append(f'breaks: {ph!r} is not said')
            for i in at:
                ws[into[i + k - 1]]['brk'] = True
        for w in ws:
            w['hot'] = w['hot'] or bool(re.search(r'\d', w['w']))
        ws = [w for w in ws if w['w'] and _norm(w['w']) not in ('um', 'uh', 'uhm', 'erm', 'er', 'hmm')]
        for i, w in enumerate(ws):  # a sentence whose opening words were cut still starts with a capital
            if i == 0 or re.search(r'[.!?]$', ws[i - 1]['w']):
                if w['w'].islower():
                    w['w'] = w['w'][0].upper() + w['w'][1:]
        return ws

    def _make_groups(self, scale=1.0, most=None):
        self._groups = []
        if not self._cap or not self.words:
            return
        L, c, u = dict(self.L, lines=most or self.L['lines']), self._cap, self.u
        size, room = c['size'] * u * scale, self.W - 2 * self.safe['side']
        track = -0.03 if L['font'] == 'jakarta' else 0
        up = (lambda t: t.upper()) if L.get('upper') else (lambda t: t)
        clean = (lambda t: t) if self.look in ('native', 'serif') else (lambda t: re.sub(r'[.,;:]+$', '', t))
        ws = self._display()

        def lines(g, sz):
            """Best split of the words into at most L['lines'] lines: [(i, j)], widest line."""
            t = [up(clean(w['w'])) for w in g]
            one = width(' '.join(t), L['font'], sz, track)
            best = ([(0, len(t))], one)
            if L['lines'] > 1 and len(t) > 1 and (one > room or self.look in ('stack', 'neon')):
                for i in range(1, len(t)):
                    m = max(width(' '.join(t[:i]), L['font'], sz, track), width(' '.join(t[i:]), L['font'], sz, track))
                    if m < best[1]:
                        best = ([(0, i), (i, len(t))], m)
            return best

        def cost(i, j, end):
            g = ws[i:j]
            wd = lines(g, size)[1]
            x = 0.25 * (c['words'] - len(g)) ** 1.5
            x += max(0, wd / room - 1) * 24
            last = g[-1]
            if j < end:
                if _norm(last['w']) in self.STOP:
                    x += 1.6
                if re.search(r'[,;:]$', last['w']):
                    x -= 1.2
                if last['hot'] and ws[j]['hot']:
                    x += 1.2
                if re.search(r'^\d[\d,.]*$', last['w']) and _norm(ws[j]['w']) not in self.STOP:
                    x += 3  # "3 / hours"
            if any(re.search(r'[,;:]$', w['w']) for w in g[:-1]):
                x += 1.5
            if len(g) == 1 and j - i < end - a and _norm(last['w']) in self.STOP:
                x += 3  # never "AND" alone on the screen
            till = ws[j]['s'] if j < len(ws) else last['e'] + 0.4
            up_for = till - g[0]['s']
            x += max(0, 0.28 * len(g) + 0.15 - up_for) * 3 + max(0, 0.45 - up_for) * 25
            return x
        a = 0
        for k in range(len(ws)):
            quiet = ws[k + 1]['s'] - ws[k]['e'] if k + 1 < len(ws) else 9
            # A sentence ends the caption; so does a comma with a breath after it, or a real pause.
            stop = quiet > 0.4 or ws[k].get('brk') or re.search(r'[.!?]$', ws[k]['w']) or (quiet > 0.12 and re.search(r'[,;:]$', ws[k]['w']))
            if not stop:
                continue
            b = k + 1
            best = {b: (0, None)}
            for i in range(b - 1, a - 1, -1):
                best[i] = min(((cost(i, j, b) + best[j][0], j) for j in range(i + 1, min(b, i + c['words']) + 1)), key=lambda x: x[0])
            i = a
            while i < b:
                j = best[i][1]
                g = ws[i:j]
                sz = size
                ln, wd = lines(g, sz)
                while wd > room and sz > size * 0.55:
                    sz *= 0.96
                    ln, wd = lines(g, sz)
                self._groups.append(dict(words=g, lines=ln, size=int(sz), h=len(ln) * int(sz) * L['lh'], wide=wd, text=[up(clean(w['w'])) for w in g]))
                i = j
            a = b
        for g, nx in zip(self._groups, self._groups[1:] + [None]):
            g['s'] = max(0.0, g['words'][0]['s'] - 0.04)
            last = g['words'][-1]['e']
            g['e'] = self.total if nx is None else max(0, nx['words'][0]['s'] - 0.04)
            if g['e'] - last > 0.8:
                g['e'] = last + 0.5
        # A video whose first word comes at once should not open on an empty frame.
        if self._groups and self._groups[0]['s'] < 0.6:
            self._groups[0]['s'] = 0.0

    # ------------------------------------------------------------ output
    def _ground(self, kind='light'):
        if kind == 'accent':
            return f'background:{self.S["accent"]}'
        return f'background:radial-gradient(120% 80% at 50% 45%, #3a3029 0%, {self.S["dark"]} 75%)'

    def _write_captions(self, comp):
        L, u = self.L, self.u
        away = [(p['s'], p['e']) for p in self.parts if p['spot'] == 'low'] + [(x['s'], x['e']) for x in self.scenes if self._hides(x)] + [(x['s'], x['e']) for x in self.behinds]  # never the same word twice
        html, tl, self._shown = [], [], []
        # The kit has put the letters inside the safe area; the checker measures the font's much taller box. Where the
        # face left no room (write() says so) its warning stands.
        ok = ' data-layout-allow-safe-zone' if self.floor <= self.safe['bottom'] + 1 else ''
        for gi, g in enumerate(self._groups):
            s, e = g['s'], g['e']
            for a, b in away:
                if a <= s < b:
                    s = b
                elif s < a < e:
                    e = a
            if e - s < (0.25 if (s, e) != (g['s'], g['e']) else 0.05):
                continue
            self._shown.append((round(s, 2), round(e, 2), ' '.join(g['text'])))
            rows = []
            for a, b in g['lines']:
                if L['anim'] == 'chip':
                    rows.append(f'<div class="ln"{ok}>{esc(" ".join(g["text"][a:b]))}</div>')
                    continue
                rows.append(f'<div class="ln" data-layout-allow-overflow{ok}>' + ' '.join(
                    f'<span class="w{" hot" if g["words"][k]["hot"] and L["anim"] not in ("chip", "karaoke") else ""}" id="c{gi}-{k}">{esc(g["text"][k])}</span>' for k in range(a, b)) + '</div>')
            top = int(self.cap_y - g['h'] / 2)
            html.append(f'<div class="g" id="c{gi}"{ok} style="top:{top}px;font-size:{g["size"]}px">{"".join(rows)}</div>')
            tl.append(f'tl.set("#c{gi}", {{opacity: 1, visibility: "visible"}}, {s:.3f});')
            if e < self.total - 0.02:
                tl.append(f'tl.set("#c{gi}", {{opacity: 0, visibility: "hidden"}}, {e:.3f});')
            if L['anim'] == 'chip':
                tl.append(f'tl.fromTo("#c{gi} .ln", {{scale: 0.86, opacity: 0}}, {{scale: 1, opacity: 1, duration: 0.18, ease: "back.out(2)"}}, {s:.3f});')
                continue
            for k, w in enumerate(g['words']):
                # Words come a touch before they are said, more so late in a line, so the line can be read in time.
                t = 0 if s == 0 else max(s, w['s'] - 0.04 - min(0.2, 0.35 * (w['s'] - s)))
                if L['anim'] == 'karaoke':
                    t = max(s, w['s'] - 0.04)
                if L['anim'] == 'karaoke':
                    tl.append(f'tl.fromTo("#c{gi}-{k}", {{color: "#ffffff"}}, {{color: "{self.accent}", duration: 0.08}}, {t:.3f});')
                elif self.stacked and L['anim'] == 'pop':  # on a plain bar a half-empty line looks broken: show it all, light words up
                    tl.append(f'tl.fromTo("#c{gi}-{k}", {{opacity: 0.55}}, {{opacity: 1, duration: 0.08}}, {max(s, w["s"] - 0.04):.3f});')
                elif L['anim'] == 'fade' and t > 0.02:
                    tl.append(f'tl.fromTo("#c{gi}-{k}", {{opacity: 0, y: {int(36 * u)}}}, {{opacity: 1, y: 0, duration: 0.45, ease: "power3.out"}}, {t:.3f});')
                elif t <= 0.02:  # readable on the very first frame: it is the cover
                    if k == 0:
                        tl.append(f'tl.fromTo("#c{gi} .ln", {{scale: 1.08}}, {{scale: 1, duration: 0.25, ease: "power3.out"}}, 0);')
                else:
                    tl.append(f'tl.fromTo("#c{gi}-{k}", {{opacity: 0, scale: 0.7, y: {int(24 * u)}}}, {{opacity: 1, scale: 1, y: 0, duration: 0.16, ease: "back.out(2.4)"}}, {t:.3f});')
        font = FAMILY[L['font']].split('px/')
        fam = font[1].split('} ', 1)[1]
        weight = font[0].replace('{}', '').strip()
        side = int(self.safe['side'])
        open(f'{comp}/captions.html', 'w', encoding='utf-8').write(f"""<template>
<style>
  #root {{ position: absolute; inset: 0; pointer-events: none; }}
  .g {{ position: absolute; left: {side}px; width: {self.W - 2 * side}px; text-align: center; opacity: 0; visibility: hidden; font-family: {fam}; font-weight: {weight.split()[-1]};
        font-style: {'italic' if 'italic' in weight else 'normal'}; line-height: {L['lh']}; color: #fff; {L['css']}; }}
  .ln {{ white-space: nowrap; }}
  .w {{ display: inline-block; }}
  .hot {{ color: {self.accent}; }}
  {'.ln { display: table; margin: 0 auto -2px; padding: 0 .34em; border-radius: .28em; background: #fff; }' if L['anim'] == 'chip' else ''}
</style>
<div id="root" data-composition-id="captions" data-width="{self.W}" data-height="{self.H}">
{chr(10).join(html)}
</div>
<script>
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join(tl)}
  window.__timelines["captions"] = tl;
</script>
</template>
""")

    def _envelope(self, step):
        """Loudness of the clip's sound every `step` seconds, 0-1."""
        raw = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', self.base, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], capture_output=True).stdout
        a = array.array('h', raw[:len(raw) // 2 * 2])
        n = int(8000 * step)
        env = [(sum(x * x for x in a[i:i + n]) / max(1, len(a[i:i + n]))) ** 0.5 for i in range(0, len(a), n)] or [0]
        top = sorted(env)[int(len(env) * 0.95)] or 1
        return [min(1, x / top) for x in env]

    def _extras(self, comp):
        """Parts, shade, waveform and progress line: one composition under the captions."""
        u, W, side = self.u, self.W, self.safe['side']
        room = W - 2 * side
        html, tl = [], []
        J = "800 {:.0f}px/{} 'Plus Jakarta Sans', 'Helvetica Neue', sans-serif"
        loud = self.L['font'] == 'anton'
        ink = '#17130f'
        if self.stacked:
            html.append(f'<div style="position:absolute;left:0;width:100%;top:{int(self.H / 2 - self.seam / 2)}px;height:{int(self.seam)}px;background:#141210"></div>')
        elif self.L['anim'] != 'chip' and self._groups:  # a faint band behind the words only: the letters have their own outline
            tall = max(g['h'] for g in self._groups)
            html.append(f'<div style="position:absolute;left:0;right:0;top:{self.cap_y - tall * 1.3:.0f}px;height:{tall * 2.6:.0f}px;background:linear-gradient(transparent,rgba(0,0,0,.2) 40%,rgba(0,0,0,.2) 60%,transparent)"></div>')

        def io(sel, s, e, frm, ease='back.out(1.6)', d=0.35):
            """In at s (already up when s is 0: the first frame is the cover), out at e."""
            if s > 0.02:
                tl.append(f'tl.fromTo("{sel}", {{opacity: 0, {frm}}}, {{opacity: 1, x: 0, y: 0, scale: 1, duration: {d}, ease: "{ease}"}}, {s:.2f});')
            else:
                tl.append(f'tl.fromTo("{sel}", {{opacity: 1, scale: 1.05}}, {{opacity: 1, scale: 1, duration: 0.3, ease: "power3.out"}}, 0);')
            if e < self.total - 0.05:
                tl.append(f'tl.to("{sel}", {{opacity: 0, duration: 0.14}}, {e - 0.14:.2f}); tl.set("{sel}", {{opacity: 0, visibility: "hidden"}}, {e:.2f});')
        for p in self.parts:
            i, k, y = p['id'], p['kind'], p['y']
            u = self.u * p.get('k', 1)
            box = f'position:absolute;left:{side:.0f}px;width:{room:.0f}px;top:{y}px;opacity:0;'
            if k == 'card':
                kick = f'<div style="font:{J.format(34 * u, 1)};letter-spacing:0;text-transform:none;height:{54 * u:.0f}px;opacity:.72">{esc(p["kicker"])}</div>' if p['kicker'] else ''
                safe = ' data-layout-allow-safe-zone' if p['y'] >= self.safe['top'] - 1 and p['y'] + p['h'] <= self.safe['bottom'] + 1 else ''
                rows = ''.join(f'<div{safe} style="white-space:nowrap">{esc(x)}</div>' for x in p['lines'])
                f_ = FAMILY[p['font']].format(p['fs'], p['lh'])
                if p['font'] == 'serif':
                    skin = 'color:#fff;text-shadow:0 6px 50px rgba(0,0,0,.85),0 2px 10px rgba(0,0,0,.5)'
                elif loud:
                    skin = f'padding:{28 * u:.0f}px {p["pad"]:.0f}px;border-radius:{14 * u:.0f}px;background:{self.S["accent"]};color:{ink}'
                else:
                    skin = f'padding:{28 * u:.0f}px {p["pad"]:.0f}px;border-radius:{40 * u:.0f}px;background:#fff;color:{ink};letter-spacing:-.03em;box-shadow:0 18px 50px rgba(0,0,0,.28)'
                html.append(f'<div id="{i}" style="{box}text-align:center"><div style="display:inline-block;font:{f_};{skin}">{kick}{rows}</div></div>')
                io(f'#{i}', p['s'], p['e'], 'scale: 0.8', d=0.3)
            elif k == 'step':
                rows = ''.join(f'<div style="white-space:nowrap">{esc(x)}</div>' for x in p['lines'])
                html.append(f'<div id="{i}" style="{box}display:flex;align-items:center;gap:{30 * u:.0f}px;height:{p["h"]:.0f}px;padding:0 {36 * u:.0f}px;border-radius:{40 * u:.0f}px;background:#fffaf3;color:{ink};box-shadow:0 18px 50px rgba(0,0,0,.28)">'
                            f'<div style="flex:none;display:grid;place-items:center;width:{104 * u:.0f}px;height:{104 * u:.0f}px;border-radius:{30 * u:.0f}px;background:#c2410c;color:#fff;font:{J.format(62 * u, 1)}">{p["n"]}</div>'
                            f'<div style="font:{J.format(p["fs"], 1.12)};letter-spacing:-.03em"><div style="font:{J.format(40 * u, 1)};letter-spacing:0;color:#8a4a22;margin-bottom:{12 * u:.0f}px">{esc(p["title"])} · {p["n"]} of {p["of"]}</div>{rows}</div></div>')
                io(f'#{i}', p['s'], p['e'], f'x: {-90 * u:.0f}', d=0.3)
            elif k == 'list':
                html.append(f'<div id="{i}" style="position:absolute;left:{side:.0f}px;width:{room:.0f}px;top:{y}px"><div id="{i}-t" style="opacity:0;height:{160 * u:.0f}px;margin-bottom:{20 * u:.0f}px;border-radius:{39 * u:.0f}px;background:#c2410c;color:#fff;'
                            f'text-align:center;font:{FAMILY["serif"].format(p["tfs"], 1)};line-height:{150 * u:.0f}px;white-space:nowrap">{esc(p["title"])}</div>' +
                            ''.join(f'<div id="{i}-{n}" style="opacity:0;display:flex;align-items:center;gap:{30 * u:.0f}px;height:{p["row"]:.0f}px;margin-bottom:{18 * u:.0f}px;padding:0 {30 * u:.0f}px;border-radius:{39 * u:.0f}px;background:#fffaf3;color:{ink};font:{J.format(p["fs"], 1)};letter-spacing:-.02em;white-space:nowrap">'
                                    f'<b style="display:grid;place-items:center;width:{86 * u:.0f}px;height:{86 * u:.0f}px;border-radius:{27 * u:.0f}px;background:#c2410c;color:#fff">{n + 1}</b>{esc(t)}</div>' for n, (t, _) in enumerate(p['items'])) + '</div>')
                io(f'#{i}-t', p['s'], self.total, f'y: {-40 * u:.0f}', 'power3.out')
                for n, (_, t) in enumerate(p['items']):
                    io(f'#{i}-{n}', max(t, 0.05), self.total, f'x: {-120 * u:.0f}')
                if p['e'] < self.total - 0.05:
                    tl.append(f'tl.set("#{i}", {{opacity: 0}}, {p["e"]:.2f});')
            elif k == 'board':
                html.append(f'<div id="{i}" style="{box}height:{p["h"]:.0f}px;border-radius:{51 * u:.0f}px;background:#1f4a3d;border:{15 * u:.0f}px solid #c99b62;color:#fff;text-align:center;padding-top:{20 * u:.0f}px;font:{FAMILY["caveat"].format(int(p["fs"]), 1)}">' +
                            ''.join(f'<div id="{i}-{n}" style="white-space:nowrap;{"color:#ffe08a" if n == len(p["lines"]) - 1 else ""}">{esc(t)}</div>' for n, (t, _) in enumerate(p['lines'])) + '</div>')
                io(f'#{i}', p['s'], p['e'], f'y: {150 * u:.0f}', 'power3.out', 0.4)
                for n, (x, t) in enumerate(p['lines']):
                    tl.append(f'tl.fromTo("#{i}-{n}", {{clipPath: "inset(0 100% 0 0)"}}, {{clipPath: "inset(0 0% 0 0)", duration: {min(0.9, 0.25 + 0.05 * len(x)):.2f}, ease: "none"}}, {max(t, 0.05):.2f});')
            elif k == 'lower':
                role = f'<span style="padding:{30 * u:.0f}px {36 * u:.0f}px;background:#fff;color:{ink};font-weight:700">{esc(p["role"])}</span>' if p['role'] else ''
                html.append(f'<div id="{i}" style="position:absolute;left:0;top:{y}px;opacity:0;display:flex;white-space:nowrap;font:{J.format(p["fs"], 1)}"><b style="padding:{30 * u:.0f}px {34 * u:.0f}px {30 * u:.0f}px {side * 0.6:.0f}px;background:#c2410c;color:#fff">{esc(p["name"])}</b>{role}</div>')
                io(f'#{i}', max(p['s'], 0.05), p['e'], f'x: {-840 * u:.0f}', 'power4.out', 0.5)
            elif k == 'badge':
                dot = f'<b id="{i}-d" style="width:{26 * u:.0f}px;height:{26 * u:.0f}px;border-radius:50%;background:#fff"></b>' if p['live'] else ''
                html.append(f'<div id="{i}" style="position:absolute;left:{side * 0.6:.0f}px;top:{y}px;display:flex;align-items:center;gap:{20 * u:.0f}px;height:{p["h"]:.0f}px;padding:0 {36 * u:.0f}px;border-radius:99px;background:#d92d20;color:#fff;font:{J.format(44 * u, 1)}">{dot}{esc(p["text"])}</div>')
                if p['live']:
                    n = int(self.total)
                    tl += [f'tl.to("#{i}-d", {{opacity: {0.2 if j % 2 == 0 else 1}, duration: 0.5}}, {j});' for j in range(n)]
        u, y = self.u, int(self.under_y)
        if self._wave:
            step, pitch, hgt = 0.06, 17 * u, 116 * u
            env = self._envelope(step)
            d = ''.join(f'M{j * pitch:.1f} {hgt / 2 - max(0.05, v) * hgt * 0.44:.1f}V{hgt / 2 + max(0.05, v) * hgt * 0.44:.1f}' for j, v in enumerate(env))
            long = int(len(env) * pitch + 20)
            col = self.S['accent']
            for n, (x0, c) in enumerate(((0, col), (room / 2, 'rgba(255,255,255,.5)'))):
                html.append(f'<div data-layout-ignore style="position:absolute;left:{side + x0:.0f}px;top:{y}px;width:{room / 2:.0f}px;height:{hgt:.0f}px;overflow:hidden"><div id="wave{n}" style="position:absolute;left:0;top:0">'
                            f'<svg width="{long}" height="{hgt:.0f}" style="display:block;overflow:visible"><path d="{d}" stroke="{c}" stroke-width="{9 * u:.1f}" stroke-linecap="round" fill="none"/></svg></div></div>')
                a = room / 2 - x0
                tl.append(f'tl.fromTo("#wave{n}", {{x: {a:.1f}}}, {{x: {a - self.total / step * pitch:.1f}, duration: {self.total}, ease: "none"}}, 0);')
        if self._progress:
            y += int(134 * u) if self._wave else 0
            html.append(f'<div style="position:absolute;left:{side:.0f}px;top:{y}px;width:{room:.0f}px;height:{14 * u:.0f}px;border-radius:9px;background:rgba(255,255,255,.35);overflow:hidden"><div id="bar" style="width:100%;height:100%;background:#fff;transform-origin:0 50%"></div></div>')
            tl.append(f'tl.fromTo("#bar", {{scaleX: 0}}, {{scaleX: 1, duration: {self.total}, ease: "none"}}, 0);')
        open(f'{comp}/parts.html', 'w', encoding='utf-8').write(f"""<template>
<style>#root {{ position: absolute; inset: 0; overflow: hidden; }}</style>
<div id="root" data-composition-id="parts" data-width="{self.W}" data-height="{self.H}">
{chr(10).join(html)}
</div>
<script>
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join(tl)}
  tl.set({{}}, {{}}, {self.total});
  window.__timelines["parts"] = tl;
</script>
</template>
""")
        return (f'  <div id="parts" data-composition-id="parts" data-composition-src="compositions/parts.html" data-start="0" data-duration="{self.total}" '
                f'data-track-index="6" data-track-kind="graphics" data-width="{self.W}" data-height="{self.H}" style="z-index:3"></div>')

    def write(self):
        self.notes = []
        if self._cap is None:
            self._groups = []
        self._place()
        self._steady()
        self._dim()
        self._under_parts()
        used = {self.L['font'], 'jakarta', 'anton'} | {'serif' for p in self.parts if p['kind'] == 'list'} | {'caveat' for p in self.parts if p['kind'] == 'board'}
        overlay_kit.FONTS['short'] = font_css(used)
        self._captions = self._cap if self._groups else None
        self._shown = []
        super().write()
        if self._shown:
            print('captions (proofread these; correct with fix={}):')
        for s, e, t in self._shown:
            print(f'  {s:6.2f}-{e:6.2f}  {t}')
        if self._shown:
            t = max(g['h'] for g in self._groups)
            print(f'  captions: y {self.cap_y - t / 2:.0f}-{self.cap_y + t / 2:.0f} of {self.H}')
        for p in self.parts:
            print(f'  {p["id"]}: {p["spot"]}, y {p["y"]}-{int(p["y"] + p["h"])} of {self.H}')
