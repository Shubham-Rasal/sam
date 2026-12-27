"""Sam overlay kit: motion graphics, b-roll, web-reference cards, captions and sound effects
placed on the spoken words of a cut, written out as a HyperFrames project.

Copy this file into <project>/work/, then write a short build script:

    from overlay_kit import Film
    f = Film('work/base.edit.json', 'work/hf', style='edge')   # or 'news'
    t = f.at('the one thing')
    f.headline('why', t - 0.1, f.at('the buyer', t, end=True), 'YOU KNOW WHY?', sub='VALUE TO THE BUYER')
    f.number('cost', f.at('cost'), '$400K', 'to factor RSA-260')
    f.doc('blog', f.at('the blog says'), 'record', marks=[('state-of-the-art', f.at('keys'))])
    f.broll('nyse', f.at('trading floor'), label='THE TRADING FLOOR')
    f.captions()
    f.write()            # then: check_composition + render_composition on work/hf

Every beat is keyed to a phrase on the export clock (edit.json from cut_video), so a re-cut
only needs the build script run again. Python 3 standard library only.
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys

# Windows writes to a pipe in an old code page, which has no emoji and few accents.
for _out in (sys.stdout, sys.stderr):
    if hasattr(_out, 'reconfigure'):
        _out.reconfigure(encoding='utf-8', errors='replace')

STYLES = {
    # Square-edged, high-contrast, moving grounds: the default for talking-head explainers.
    'edge': dict(bg='#CFE8F7', accent='#FFD400', ink='#111111', paper='#FFFFFF', alert='#FF3B30', good='#12B76A',
                 display="'Archivo Black', 'Arial Black', sans-serif", body="Inter, 'Helvetica Neue', Arial, sans-serif",
                 radius=0, shadow='14px 14px 0 #111111', border='5px solid #111111', dark='#111111'),
    # Documentary / news explainer: navy ground, yellow highlighter, soft depth.
    'news': dict(bg='#0B1220', accent='#FFD400', ink='#0B1220', paper='#F7F6F3', alert='#E5383B', good='#2EC27E',
                 display="Montserrat, 'Arial Black', sans-serif", body="Inter, 'Helvetica Neue', Arial, sans-serif",
                 radius=12, shadow='0 40px 90px rgba(0,0,0,.55)', border='0', dark='#0B1220'),
}

FONTS = {
    'edge': 'https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@500;800&display=block',
    'news': 'https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800;900&family=Inter:wght@500;800&display=block',
}

GSAP = 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js'


def esc(s):
    return html.escape(str(s), quote=False)


def _norm(t):
    return re.sub(r"[^a-z0-9$%']", '', t.lower())


class Film:
    def __init__(self, edit_json, hf_dir, style='edge', base_video=None, width=None, height=None,
                 min_hold=3.0, max_hold=5.0, sfx_kit=None, analysis=None, brand=None):
        """sfx_kit: optional {'whoosh': path, 'click': path, 'pop': path, 'impact': path} placed automatically on
        wipes, highlights, list items and numbers.
        analysis: the JSON analyze_clip wrote for the base video (head boxes, spoken numbers, target effect count):
        panels, titles and captions then keep clear of the speaker's head, and write() checks the pacing.
        brand: optional overrides {'accent','ink','paper','bg','dark','alert','good','display','body','font_css','logo'}."""
        self.sfx_kit = sfx_kit or {}
        self.E = json.load(open(edit_json, encoding='utf-8'))
        self.dir = os.path.abspath(hf_dir)
        self.S = dict(STYLES[style])
        self.brand = brand or {}
        self.S.update({k: v for k, v in self.brand.items() if k in self.S})
        self.A = json.load(open(analysis, encoding='utf-8')) if analysis else {}
        self.punches, self.behinds = [], []
        self.style = style
        self.W = width or self.E.get('width', 1920)
        self.H = height or self.E.get('height', 1080)
        self.total = round(self.E['total'], 2)
        self.base = base_video or self.E['out']
        self.words = self.E['words']
        self.min_hold, self.max_hold = min_hold, max_hold
        self.scenes, self.sfx_list, self.brolls, self.assets = [], [], [], []
        self._captions = None
        os.makedirs(f'{self.dir}/assets', exist_ok=True)

    # ------------------------------------------------------------ timing
    def at(self, phrase, after=0.0, end=False):
        """Start of the first word of `phrase` (or end of its last word) at or after `after` seconds."""
        toks = [_norm(t) for t in phrase.split() if _norm(t)]
        ws = [_norm(w['w']) for w in self.words]
        for i in range(len(ws) - len(toks) + 1):
            if self.words[i]['s'] < after - 0.01:
                continue
            if ws[i:i + len(toks)] == toks:
                return self.words[i + len(toks) - 1]['e'] if end else self.words[i]['s']
        sys.exit(f'phrase not found after {after:.1f}s: {phrase!r}  (check the words in edit.json; numbers may be spelled out)')

    # ------------------------------------------------------------ the speaker
    def head(self, t):
        """The speaker's head box at t as fractions of the frame (x, y, w, h), or None without analysis."""
        hs = self.A.get('heads') or []
        if not hs:
            return None
        return min(hs, key=lambda h: abs(h['t'] - t))['box']

    def free_side(self, t):
        """'left' or 'right': the side of the frame with more room beside the head at t."""
        h = self.head(t)
        if not h:
            return 'right'
        return 'left' if h[0] > 1 - (h[0] + h[2]) else 'right'

    def logo_html(self, height=90):
        """An <img> of the brand logo (brand={'logo': path}), or '' when there is none."""
        if not self.brand.get('logo'):
            return ''
        return f'<img src="../{self.asset(self.brand["logo"], "brand")}" style="height:{height}px;display:block" />'

    def hold(self, s, e=None, text=''):
        """Clamp a graphic to the readable window: long enough to read (0.5 s + 0.3 s a word), never past max_hold."""
        need = 0.5 + 0.3 * len(re.sub('<[^>]+>', ' ', text).split())
        e = max(e or s, s + need, s + self.min_hold)
        return min(e, s + self.max_hold, self.total)

    def snap(self, t, direction=-1, gap=0.15):
        """Move t to the nearest pause between words (direction -1 earlier, +1 later)."""
        cands = [(self.words[i]['e'] + self.words[i + 1]['s']) / 2 for i in range(len(self.words) - 1)
                 if self.words[i + 1]['s'] - self.words[i]['e'] >= gap]
        side = [c for c in cands if (c <= t if direction < 0 else c >= t)]
        return min(side, key=lambda c: abs(c - t)) if side and abs(min(side, key=lambda c: abs(c - t)) - t) < 0.6 else t

    # ------------------------------------------------------------ registry
    def _scene(self, sid, s, e, kind, body, tl):
        if any(x['id'] == sid for x in self.scenes):
            sys.exit(f'duplicate scene id {sid}')
        self.scenes.append(dict(id=sid, s=round(max(0, s), 2), e=round(e, 2), kind=kind, body=body, tl=tl))

    def sfx(self, path, t, vol=0.3):
        """A sound effect file (licensed for use) placed at t seconds."""
        self.sfx_list.append((os.path.abspath(path), round(max(0, t), 2), vol))

    def asset(self, path, sub=''):
        """Copy a file into the project's assets and return its project-relative path."""
        d = f'{self.dir}/assets/{sub}' if sub else f'{self.dir}/assets'
        os.makedirs(d, exist_ok=True)
        dst = f'{d}/{os.path.basename(path)}'
        if os.path.abspath(path) != os.path.abspath(dst):
            shutil.copy2(path, dst)
        return self._rel(dst)

    def _rel(self, path):
        """A path as the HTML writes it: from the project folder, with forward slashes on every system."""
        return os.path.relpath(path, self.dir).replace(os.sep, '/')

    # ------------------------------------------------------------ shared motion
    def slam(self, sel, t, frm='x', dist=120):
        """A GSAP line: `sel` slams in at local time t from x/y offset `dist` or from a bigger scale."""
        return self._slam(sel, t, frm, dist)

    def tag_css(self, bg=None, fg=None, size=34):
        """Inline style for a label block in the style (bordered, square or rounded)."""
        S = self.S
        return (f'display:inline-block;background:{bg or S["accent"]};color:{fg or S["ink"]};border:{S["border"] if S["border"] != "0" else "0"};'
                f'border-radius:{S["radius"] // 2}px;padding:8px 18px;font:400 {size}px/1 {S["display"]};letter-spacing:.04em')

    def _auto(self, kind, t, vol):
        if self.sfx_kit and self.sfx_kit.get(kind):
            self.sfx(self.sfx_kit[kind], t, vol)

    def _slam(self, sel, t, frm='x', dist=120):
        a = {'x': f'x: {dist}', 'y': f'y: {dist}', 'scale': 'scale: 1.5'}[frm]
        end = 'scale: 1' if frm == 'scale' else f'{frm}: 0'
        return f'tl.fromTo("{sel}", {{opacity: 0, {a}, skewX: -6}}, {{opacity: 1, {end}, skewX: 0, duration: 0.38, ease: "expo.out"}}, {max(0.1, t):.2f});'

    def _ground(self, kind='light'):
        """Moving grounds. light: the style's ground with a grid; accent: diagonal stripes on the accent colour;
        dark: a dot field on the dark colour."""
        S = self.S
        if kind == 'accent':
            return (f'background-color:{S["accent"]};background-image:repeating-linear-gradient(45deg,rgba(17,17,17,.07) 0 20px,transparent 20px 40px);'
                    f'background-size:113px 113px')
        if kind == 'dark':
            return f'background-color:{S["dark"]};background-image:radial-gradient(rgba(255,212,0,.16) 2px,transparent 2px);background-size:40px 40px'
        if self.style == 'edge':
            return (f'background-color:{S["bg"]};background-image:linear-gradient(rgba(17,17,17,.08) 2px,transparent 2px),'
                    f'linear-gradient(90deg,rgba(17,17,17,.08) 2px,transparent 2px);background-size:80px 80px')
        return f'background:radial-gradient(1300px 800px at 50% 55%, #1c2a40 0%, {S["bg"]} 70%)'

    def full(self, sid, s, e, inner, tl, ground='light', sweep='right'):
        """A custom full-frame card: your inner HTML and GSAP lines (times local to the card) on a moving ground
        that wipes in and out. Covers the speaker. Clamped to the readable window (3-5 s by default)."""
        e = self.hold(s, e) if e < self.total - 0.01 else e
        self._full(sid, s, e, inner, tl, sweep, ground)

    def panel(self, sid, s, e, inner, tl, side='auto'):
        """A custom panel beside the speaker (inner HTML + GSAP lines)."""
        self._panel(sid, s, self.hold(s, e), inner, tl, side)

    def _full(self, sid, s, e, inner, tl, sweep='right', ground='light'):
        d = e - s
        cin = {'right': 'inset(0 0 0 100%)', 'left': 'inset(0 100% 0 0)', 'up': 'inset(100% 0 0 0)'}[sweep]
        cout = {'right': 'inset(0 100% 0 0)', 'left': 'inset(0 0 0 100%)', 'up': 'inset(0 0 100% 0)'}[sweep]
        body = (f'<div id="{sid}-g" style="position:absolute;inset:0;{self._ground(ground)}"></div>'
                f'<div id="{sid}-c" style="position:absolute;inset:0">{inner}</div>')
        edge = [f'tl.fromTo("#{sid}-all", {{clipPath: "{cin}"}}, {{clipPath: "inset(0 0 0 0)", duration: 0.32, ease: "power3.out"}}, 0);',
                f'tl.fromTo("#{sid}-g", {{backgroundPosition: "0px 0px"}}, {{backgroundPosition: "160px 80px", duration: {d:.2f}, ease: "none"}}, 0);',
                f'tl.fromTo("#{sid}-c", {{x: 0}}, {{x: -24, duration: {d:.2f}, ease: "none"}}, 0);',
                f'tl.to("#{sid}-all", {{clipPath: "{cout}", duration: 0.28, ease: "power3.in"}}, {d - 0.28:.2f});']
        self._scene(sid, s, e, 'full', body, edge + tl)
        self._auto('whoosh', s - 0.05, 0.25)

    def _tall(self, inner, k=1.25):
        """Built-in cards are drawn for a wide frame: in a vertical one, enlarge them about the centre."""
        if self.W >= self.H:
            return inner
        return f'<div style="position:absolute;inset:0;transform:scale({k});transform-origin:50% 50%">{inner}</div>'

    def _panel(self, sid, s, e, inner, tl, side='auto'):
        """A panel beside the speaker; slides in, drifts, slides out. The speaker stays visible.
        side='auto' takes the side with more room beside the head (needs analysis); in a vertical frame the panel
        sits above the head, or under the chin when the head is high."""
        d = e - s
        S = self.S
        mid = (s + e) / 2
        if side == 'auto':
            side = self.free_side(mid)
        x = self.W - 760 if side == 'right' else 100
        top = 150
        h = self.head(mid)
        if self.W < self.H:
            x = (self.W - 660) // 2
            top = 150 if not h or h[1] * self.H > 520 else int(min((h[1] + h[3] + 0.06) * self.H, self.H - 700))
        sign = 1 if side == 'right' else -1
        body = (f'<div id="{sid}-p" style="position:absolute;left:{x}px;top:{top}px;width:660px;border:{S["border"]};'
                f'border-radius:{S["radius"]}px;background:{S["paper"]};box-shadow:{S["shadow"]};padding:34px 38px;color:{S["ink"]}">{inner}</div>')
        edge = [f'tl.fromTo("#{sid}-p", {{x: {760 * sign}, rotation: {3 * sign}}}, {{x: 0, rotation: 0, duration: 0.45, ease: "expo.out"}}, 0);',
                f'tl.to("#{sid}-p", {{y: -14, duration: {max(0.1, d - 0.8):.2f}, ease: "none"}}, 0.45);',
                f'tl.to("#{sid}-p", {{x: {760 * sign}, rotation: {-2 * sign}, duration: 0.3, ease: "power3.in"}}, {d - 0.3:.2f});']
        self._scene(sid, s, e, 'panel', body, edge + tl)
        self._auto('whoosh', s - 0.05, 0.22)

    def _tag(self, text, bg=None, fg=None, size=34):
        S = self.S
        return (f'<span style="display:inline-block;background:{bg or S["accent"]};color:{fg or S["ink"]};border:{S["border"] if S["border"] != "0" else "0"};'
                f'border-radius:{S["radius"] // 2}px;padding:10px 20px;font:400 {size}px/1 {S["display"]};letter-spacing:.04em">{esc(text)}</span>')

    # ------------------------------------------------------------ scene types
    def headline(self, sid, s, e, title, sub=None, sub_at=None, kicker=None):
        """Big words that slam in; an optional answer line lands when it is said (sub_at)."""
        S = self.S
        e = self.hold(s, e, f'{title} {sub or ""}')
        fg = S['ink'] if self.style == 'edge' else '#fff'
        inner = f"""<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px;padding:0 140px;text-align:center">
  {f'<div id="{sid}-k">{self._tag(kicker, S["dark"], S["accent"], 30)}</div>' if kicker else ''}
  <div id="{sid}-t" style="font:400 {120 if len(title) < 18 else 92}px/1.02 {S['display']};color:{fg};text-transform:uppercase">{esc(title)}</div>
  {f'<div id="{sid}-s">{self._tag(sub, S["dark"], S["accent"], 60)}</div>' if sub else ''}
</div>"""
        tl = [self._slam(f'#{sid}-t', 0.15, 'scale')]
        if kicker:
            tl.append(self._slam(f'#{sid}-k', 0.05, 'y', 40))
        if sub:
            tl.append(self._slam(f'#{sid}-s', (sub_at - s + 0.05) if sub_at else 0.7, 'x', 200))
            self._auto('impact', (sub_at + 0.05) if sub_at else s + 0.7, 0.28)
        self._full(sid, s, e, self._tall(inner), tl)

    def number(self, sid, s, value, label, e=None, prefix='', suffix='', count=True):
        """A big number that counts up (or slams in), with a label under it."""
        S = self.S
        e = self.hold(s, e, f'{value} {label}')
        m = re.match(r'^([^\d-]*)(-?[\d,.]+)(.*)$', str(value))
        fg = S['ink'] if self.style == 'edge' else '#fff'
        if count and m:
            pre, num, post = m.groups()
            target = float(num.replace(',', ''))
            dec = len(num.split('.')[1]) if '.' in num else 0
            shown = f'{esc(prefix + pre)}<span id="{sid}-n">0</span>{esc(post + suffix)}'
            tl = [f'tl.fromTo({{n: 0}}, {{n: 0}}, {{n: {target}, duration: 1.1, ease: "power2.out", onUpdate: function () {{ '
                  f'document.getElementById("{sid}-n").textContent = this.targets()[0].n.toLocaleString("en-US", {{minimumFractionDigits: {dec}, maximumFractionDigits: {dec}}}); }}}}, 0.2);']
        else:
            shown, tl = esc(f'{prefix}{value}{suffix}'), []
        inner = f"""<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px">
  <div id="{sid}-v" style="font:400 230px/1 {S['display']};color:{fg};-webkit-text-stroke:{'0' if self.style == 'edge' else '0'};letter-spacing:-.02em">{shown}</div>
  <div id="{sid}-l">{self._tag(label, S['accent'], S['ink'], 48)}</div>
</div>"""
        tl = [self._slam(f'#{sid}-v', 0.1, 'scale'), self._slam(f'#{sid}-l', 0.55, 'y', 60)] + tl
        self._auto('impact', s + 0.1, 0.3)
        self._full(sid, s, e, self._tall(inner), tl, sweep='up')

    def bullets(self, sid, s, title, items, e=None, side=None):
        """A list whose items land when each is said. items: [(text, t_said)]. side='right' keeps the speaker visible."""
        S = self.S
        e = self.hold(s, e or (items[-1][1] + 1.2), title + ' ' + ' '.join(t for t, _ in items))
        rows = ''.join(f'<div id="{sid}-i{k}" style="display:flex;gap:18px;align-items:center;margin-top:18px">'
                       f'<span style="flex:none;width:44px;height:44px;background:{S["accent"]};border:{S["border"] if S["border"] != "0" else "0"};'
                       f'border-radius:{S["radius"] // 2}px;font:400 26px/44px {S["display"]};text-align:center;color:{S["ink"]}">{k + 1}</span>'
                       f'<span style="font:800 {40 if side else 52}px/1.15 {S["body"]}">{esc(t)}</span></div>' for k, (t, _) in enumerate(items))
        head = f'<div id="{sid}-h" style="font:400 {44 if side else 72}px/1 {S["display"]};text-transform:uppercase;margin-bottom:8px">{esc(title)}</div>'
        tl = [self._slam(f'#{sid}-h', 0.1)] + [self._slam(f'#{sid}-i{k}', max(0.4, t - s), 'x', 80) for k, (_, t) in enumerate(items)]
        for _, t in items:
            self._auto('pop', max(s + 0.4, t), 0.22)
        if side:
            self._panel(sid, s, e, head + rows, tl, side)
        else:
            fg = S['ink'] if self.style == 'edge' else '#fff'
            self._full(sid, s, e, f'<div style="position:absolute;left:180px;top:170px;right:180px;color:{fg}">{head}{rows}</div>', tl)

    def compare(self, sid, s, title, bars, e=None):
        """Bars that race to their values. bars: [(label, value, t_said or None)]."""
        S = self.S
        e = self.hold(s, e, title + ' ' + ' '.join(str(b[0]) for b in bars))
        top = max(b[1] for b in bars) or 1
        cols = [S['accent'], S['alert'], S['good'], S['paper']]
        fg = S['ink'] if self.style == 'edge' else '#fff'
        rows, tl = '', [self._slam(f'#{sid}-h', 0.1)]
        for k, (label, v, t) in enumerate(bars):
            rows += (f'<div style="display:flex;align-items:center;gap:24px;margin-top:34px"><div style="width:330px;font:800 40px/1.1 {S["body"]};color:{fg}">{esc(label)}</div>'
                     f'<div style="flex:1;height:84px;position:relative"><div id="{sid}-b{k}" style="position:absolute;left:0;top:0;bottom:0;width:{100 * v / top:.1f}%;'
                     f'background:{cols[k % len(cols)]};border:{S["border"] if S["border"] != "0" else "0"};border-radius:{S["radius"] // 2}px;transform-origin:0 50%"></div></div></div>')
            tl.append(f'tl.fromTo("#{sid}-b{k}", {{scaleX: 0}}, {{scaleX: 1, duration: 0.9, ease: "power3.out"}}, {max(0.35, (t - s) if t else 0.35 + 0.25 * k):.2f});')
        inner = f'<div style="position:absolute;left:180px;right:180px;top:200px"><div id="{sid}-h" style="font:400 76px/1 {S["display"]};color:{fg};text-transform:uppercase">{esc(title)}</div>{rows}</div>'
        self._full(sid, s, e, inner, tl, sweep='left')

    def doc(self, sid, s, image_key, marks, manifest, e=None, label=None, source=None, zoom=1.32):
        """A screenshot of a web page (from capture_page) on a ground, zooming to each highlighted line as it is
        said, with a highlighter sweeping across it. marks: [(mark_index_or_text, t_said)]."""
        S = self.S
        man = json.load(open(manifest, encoding='utf-8')) if isinstance(manifest, str) else manifest
        m = man['sections'][image_key]
        img = self.asset(m['file'], 'refs')
        sc = min((self.W - 460) / m['w'], (self.H - 280) / m['h'])
        Wd, Hd = m['w'] * sc, m['h'] * sc
        left, top = (self.W - Wd) / 2, 140 + (self.H - 220 - Hd) / 2
        hl, tl = [], [f'tl.fromTo("#{sid}-paper", {{opacity: 0, rotation: -1.6, scale: 0.94}}, {{opacity: 1, rotation: -1.2, scale: 1, duration: 0.7, ease: "expo.out"}}, 0.05);']
        last = s
        for k, (mi, tt) in enumerate(marks):
            mk = m['marks'][mi] if isinstance(mi, int) else next((x for x in m['marks'] if x['text'] == mi), None)
            if not mk or mk.get('missing'):
                sys.exit(f'{sid}: highlight {mi!r} was not found on the captured page')
            for li, L in enumerate(mk['lines']):
                hid = f'{sid}-h{k}-{li}'
                hl.append(f'<div id="{hid}" style="position:absolute;left:{(L["x"] - 2) * sc:.1f}px;top:{(L["y"] + 1) * sc:.1f}px;width:{(L["w"] + 4) * sc:.1f}px;'
                          f'height:{(L["h"] - 1) * sc:.1f}px;background:{S["accent"]};mix-blend-mode:multiply;transform-origin:0 50%;transform:scaleX(0)"></div>')
                tl.append(f'tl.to("#{hid}", {{scaleX: 1, duration: {min(0.55, 0.12 + L["w"] / 900):.2f}, ease: "power2.inOut"}}, {max(0.5, tt - s) + li * 0.3:.2f});')
            cx = sum(L['x'] + L['w'] / 2 for L in mk['lines']) / len(mk['lines']) * sc
            cy = sum(L['y'] + L['h'] / 2 for L in mk['lines']) / len(mk['lines']) * sc
            tl.append(f'tl.to("#{sid}-zoom", {{scale: {zoom}, x: {(Wd / 2 - cx) * zoom:.0f}, y: {(Hd / 2 - cy) * zoom:.0f}, duration: 0.8, ease: "power2.inOut"}}, {max(0.25, tt - s - 0.45):.2f});')
            last = max(last, tt + 0.6 + 0.25 * len(mk['text'].split()))
            self._auto('click', max(s + 0.5, tt) - 0.05, 0.22)
        e = min(max(e or last, s + self.min_hold), s + max(self.max_hold, last - s), self.total)
        lab = f'<div id="{sid}-lab" style="position:absolute;z-index:5;left:90px;top:60px">{self._tag(label, S["alert"], "#fff", 32)}</div>' if label else ''
        src = (f'<div style="position:absolute;right:60px;bottom:40px;font:800 28px/1 {S["body"]};color:#fff;background:rgba(0,0,0,.55);padding:10px 16px">'
               f'COURTESY: {esc(source)}</div>') if source else ''
        inner = f"""{lab}
<div id="{sid}-paper" style="position:absolute;left:{left:.0f}px;top:{top:.0f}px;width:{Wd:.0f}px;height:{Hd:.0f}px">
  <div id="{sid}-zoom" style="position:absolute;inset:0;transform-origin:50% 50%">
    <div style="position:absolute;inset:0;background:#fff;border-radius:{S['radius']}px;overflow:hidden;box-shadow:{S['shadow']}">
      <img src="{img}" style="display:block;width:100%;height:100%" alt="">{''.join(hl)}</div>
  </div>
</div>{src}"""
        self._full(sid, s, e, inner, tl, sweep='up')

    def broll(self, key, s, path, e=None, media_start=0.0, label=None):
        """Full-frame stock footage over the voice, with a blur-in and a slow push. 2.5-4.5 s."""
        e = min(max(e or s, s + 2.5), s + 4.5, self.total)
        src = self.asset(path, 'broll')
        self.brolls.append(dict(k=key, s=round(s, 2), e=round(e, 2), ms=media_start, label=label, src=src))
        self._auto('whoosh', s - 0.05, 0.22)

    def punch(self, s, e=None, scale=1.12):
        """A quick push in on the speaker (towards the head when analysis is loaded) for emphasis; 1.5-3 s.
        The cheapest effect: use it on a key word where no graphic fits."""
        e = min(max(e or s + 2.2, s + 1.2), s + 3.0, self.total)
        h = self.head((s + e) / 2)
        ox, oy = ((h[0] + h[2] / 2) * 100, (h[1] + h[3] / 2) * 100) if h else (50, 40)
        self.punches.append(dict(k=f'punch{len(self.punches)}', s=round(s, 2), e=round(e, 2), scale=scale, ox=round(ox, 1), oy=round(oy, 1)))

    def title(self, sid, s, text, e=None, bg=None, fg=None):
        """A key-word title (1-4 words) that slams in clear of the head: beside it in a wide frame, above it in a
        vertical one. The speaker stays visible."""
        S = self.S
        e = min(max(e or s + 2.0, s + 1.5), s + 3.5, self.total)
        mid = (s + e) / 2
        h = self.head(mid) or [0.4, 0.25, 0.2, 0.35]
        if self.W >= self.H:
            side = self.free_side(mid)
            room = (h[0] if side == 'left' else 1 - h[0] - h[2]) * self.W - 150
            x = 80 if side == 'left' else int((h[0] + h[2]) * self.W + 70)
            y = int((h[1] + h[3] * 0.25) * self.H)
            frm = -1 if side == 'left' else 1
        else:
            room = self.W - 160
            x = 80
            y = None
            frm = -1
        words = text.split()
        lines = [' '.join(words[:2]), ' '.join(words[2:])] if len(words) > 2 else [text]
        size = int(max(54, min(130, room / (0.8 * max(len(x_) for x_ in lines)))))
        capoff = False
        if y is None:
            # Vertical: above the hair when there is room for the lines, else under the chin with captions off.
            need = len(lines) * (size * 1.3 + 12) + 40
            above = h[1] * self.H - 0.3 * h[3] * self.H
            if above - need >= 90:
                y = int(above - need)
            else:
                y, capoff = int(min((h[1] + h[3] + 0.07) * self.H, self.H * 0.66)), True
        rows = ''.join(f'<div id="{sid}-l{i}" style="margin-bottom:12px"><span style="{self.tag_css(bg if i == 0 else S["paper"], fg if i == 0 else S["ink"], size)};'
                       f'box-shadow:{S["shadow"] if S["border"] != "0" else "none"}">{esc(l)}</span></div>' for i, l in enumerate(lines) if l)
        body = f'<div style="position:absolute;left:{x}px;top:{y}px;width:{int(room)}px;text-align:{"left" if self.W >= self.H else "center"}">{rows}</div>'
        tl = [f'tl.fromTo("#{sid}-l{i}", {{opacity: 0, x: {160 * frm}, skewX: {-8 * frm}}}, {{opacity: 1, x: 0, skewX: 0, duration: 0.3, ease: "expo.out"}}, {0.02 + i * 0.12:.2f});'
              for i, l in enumerate(lines) if l]
        tl.append(f'tl.to("#{sid}-all", {{opacity: 0, y: -30, duration: 0.2, ease: "power2.in"}}, {e - s - 0.2:.2f});')
        self._scene(sid, s, e, 'title', body, tl)
        self.scenes[-1]['capoff'] = capoff
        self._auto('pop', s, 0.22)

    def behind(self, sid, s, text, e=None, color=None):
        """Huge words BEHIND the speaker: the speaker is cut out of these seconds (local model, about 6 s of work per
        second of video, cached) and laid back over the text. 2-4 s; use once or twice a video, on the big idea."""
        e = min(max(e or s + 2.6, s + 1.8), s + 4.0, self.total)
        self.behinds.append(dict(k=sid, s=round(s, 2), e=round(e, 2), text=text, color=color))
        self._auto('impact', s + 0.05, 0.28)

    def _matte(self, b):
        """The speaker cut out of [s, e] of the base, frame for frame, as a WebM with alpha."""
        d = f'{self.dir}/assets/matte'
        os.makedirs(d, exist_ok=True)
        fps = self.E.get('fps', 30)
        n0 = round(b['s'] * fps)
        frames = round((b['e'] - b['s']) * fps)
        key = f"{b['k']}-{n0}-{frames}-{int(os.path.getmtime(self.base))}"
        out = f'{d}/{key}.webm'
        if not os.path.exists(out):
            tmp = f'{d}/{key}.mp4'
            sc = 'scale=-2:720' if self.W >= self.H else 'scale=720:-2'
            subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{n0 / fps:.4f}', '-i', self.base, '-frames:v', str(frames),
                            '-an', '-vf', sc, '-r', str(fps), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', tmp], check=True)
            print(f'cutting out the speaker for {b["k"]} ({frames / fps:.1f} s) ...')
            r = subprocess.run([shutil.which('hyperframes') or 'hyperframes', 'remove-background', tmp, '-o', out, '--quality', 'best'], capture_output=True, text=True, encoding='utf-8', errors='replace')
            os.remove(tmp)
            if r.returncode != 0 or not os.path.exists(out):
                sys.exit(f'behind {b["k"]}: the cut-out failed: {(r.stderr or r.stdout)[-400:]}')
        b['start'], b['d'] = round(n0 / fps, 3), round(frames / fps, 3)
        return self._rel(out)

    def effects(self):
        """Everything placed so far, in order: (start, end, kind, id)."""
        xs = [(x['s'], x['e'], x['kind'], x['id']) for x in self.scenes]
        xs += [(x['s'], x['e'], 'broll', x['k']) for x in self.brolls]
        xs += [(x['s'], x['e'], 'punch', x['k']) for x in self.punches]
        xs += [(x['s'], x['e'], 'behind', x['k']) for x in self.behinds]
        return sorted(xs)

    def gaps(self, max_gap=5.0):
        """Stretches longer than max_gap with nothing on the speaker."""
        out, t = [], 0.0
        for s, e, _, _ in self.effects() + [(self.total, self.total, 'end', 'end')]:
            if s - t > max_gap:
                out.append((round(t, 2), round(s, 2)))
            t = max(t, e)
        return out

    STOP = set('the a an and or but so of to in on at for with from that this these those is are was were be been it its you your i we they he she '
               'not no do does did have has had will would can could just like very really about into than then there here what when which who how why '
               'because also only even more most much many some any all if as by up out me my our their them us'.split())

    def fill_gaps(self, max_gap=5.0, titles=True):
        """Fill every stretch longer than max_gap that has nothing on it: a push in on the speaker at the strongest
        word, alternating with a key-word title taken from what is said. Call after placing your own effects."""
        n = 0
        for _ in range(200):
            g = self.gaps(max_gap)
            if not g:
                break
            a, z = g[0]
            lo, hi = a + min(2.0, (z - a) / 3), z - 2.4
            cands = [w for w in self.words if lo <= w['s'] <= max(lo, hi)]
            if not cands:
                cands = [w for w in self.words if a <= w['s'] <= z - 1.3] or [dict(w='', s=a + 0.5, e=a + 1)]
            strong = [w for w in cands if _norm(w['w']) not in self.STOP and len(_norm(w['w'])) >= 4]
            target = a + min(4.0, (z - a) / 2)
            w = min(strong or cands, key=lambda w: abs(w['s'] - target) - 0.15 * len(_norm(w['w'])))
            if titles and n % 2 == 1 and strong and w in strong:
                i = self.words.index(w)
                nxt = self.words[i + 1] if i + 1 < len(self.words) else None
                text = w['w']
                if nxt and nxt['s'] - w['e'] < 0.25 and _norm(nxt['w']) not in self.STOP:
                    text += ' ' + nxt['w']
                self.title(f'fill{n}', max(a + 0.05, w['s'] - 0.05), re.sub(r'[.,;:!?]', '', text).upper(), e=min(z - 0.1, w['s'] + 2.2))
            else:
                self.punch(max(a + 0.05, w['s'] - 0.1), min(z - 0.1, w['s'] + 2.2))
            n += 1
        return n

    def captions(self, max_words=3, size=None, upper=None, keys=None):
        """Word-by-word captions: each word pops in when said; the word being said sits on the accent colour.
        Hidden while a full-frame graphic is up. With analysis loaded they sit just under the speaker's chin.
        keys: phrases (1-3 words each) shown bigger, on their own line: the words that carry the point,
        about one word in seven."""
        self._captions = dict(size=size or (66 if self.W >= self.H else 78), upper=self.style == 'edge' if upper is None else upper,
                              max_words=max_words, keys=keys or [])

    # ------------------------------------------------------------ output
    def _covered(self, x):
        # Full cards hide captions; in a vertical frame so does a panel (it sits where the captions do).
        return any(sc['s'] <= x < sc['e'] for sc in self.scenes if self._hides(sc))

    def _hides(self, sc):
        return sc['kind'] == 'full' or sc.get('capoff') or (self.W < self.H and sc['kind'] == 'panel')

    def _resolve_overlaps(self):
        items = sorted(self.scenes + self.brolls, key=lambda x: x['s'])
        for a, b in zip(items, items[1:]):
            if a['e'] > b['s'] - 0.02:
                a['e'] = round(b['s'] - 0.02, 2)
        for x in items:
            if x['e'] - x['s'] < 1.0:
                sys.exit(f'{x.get("id", x.get("k"))}: only {x["e"] - x["s"]:.2f} s after overlaps were trimmed; move it')

    def _extras(self, comp):
        """For kits built on this one (short_kit): write more compositions into comp and return their host elements."""
        return ''

    def _dur(self, path):
        try:
            out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, encoding='utf-8', errors='replace').stdout
            return round(float(out.strip()), 2)
        except Exception:
            return 1.0

    def write(self):
        S, W, H = self.S, self.W, self.H
        self._resolve_overlaps()
        comp = f'{self.dir}/compositions'
        os.makedirs(comp, exist_ok=True)
        for f in os.listdir(comp):
            os.remove(f'{comp}/{f}')
        rad = '' if S['radius'] else ' #root * { border-radius: 0 !important; }'
        for sc in self.scenes:
            open(f"{comp}/{sc['id']}.html", 'w', encoding='utf-8').write(f"""<template>
<style>#root {{ position: absolute; inset: 0; overflow: hidden; }}{rad}</style>
<div id="root" data-composition-id="{sc['id']}" data-width="{W}" data-height="{H}"><div id="{sc['id']}-all" style="position:absolute;inset:0">{sc['body']}
</div></div>
<script>
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join('  ' + x for x in sc['tl'])}
  window.__timelines["{sc['id']}"] = tl;
</script>
</template>
""")
        extras = self._extras(comp)
        cap_host = ''
        if self._captions:
            self._write_captions(comp)
            cap_host = (f'  <div id="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" '
                        f'data-duration="{self.total}" data-track-index="2" data-track-kind="captions" data-width="{W}" data-height="{H}" style="z-index:5"></div>')
        hosts = '\n'.join(f'  <div id="{sc["id"]}" data-composition-id="{sc["id"]}" data-composition-src="compositions/{sc["id"]}.html" data-start="{sc["s"]}" '
                          f'data-duration="{round(sc["e"] - sc["s"], 2)}" data-track-index="3" data-track-kind="graphics" data-width="{W}" data-height="{H}" '
                          f'style="z-index:{4 if sc["kind"] == "full" else 3}"></div>' for sc in self.scenes)
        bvid, btl = [], []
        for i, b in enumerate(self.brolls):
            d = round(b['e'] - b['s'], 2)
            bvid.append(f'  <div id="bw{i}" class="bw"><video id="bv{i}" class="clip" src="{b["src"]}" data-start="{b["s"]}" data-duration="{d}" '
                        f'data-media-start="{b["ms"]}" data-track-index="1" muted></video>' + (f'<div id="bl{i}" class="bl">{esc(b["label"])}</div>' if b['label'] else '') + '</div>')
            btl += [f'tl.set("#bw{i}", {{opacity: 1}}, {b["s"]:.2f}); tl.set("#bw{i}", {{opacity: 0}}, {b["e"]:.2f});',
                    f'tl.fromTo("#bv{i}", {{scale: 1.18, filter: "blur(14px)"}}, {{scale: 1.06, filter: "blur(0px)", duration: 0.25, ease: "power3.out"}}, {b["s"]:.2f});',
                    f'tl.to("#bv{i}", {{scale: 1.0, duration: {max(0.1, d - 0.25):.2f}, ease: "none"}}, {b["s"] + 0.25:.2f});']
            if b['label']:
                btl.append(f'tl.fromTo("#bl{i}", {{x: -600}}, {{x: 0, duration: 0.4, ease: "expo.out"}}, {b["s"] + 0.15:.2f});')
        for p_ in self.punches:
            org = f'{p_["ox"]}% {p_["oy"]}%'
            btl += [f'tl.set("#base", {{transformOrigin: "{org}"}}, {p_["s"]:.2f});',
                    f'tl.to("#base", {{scale: {p_["scale"]}, duration: 0.28, ease: "power3.out"}}, {p_["s"]:.2f});',
                    f'tl.to("#base", {{scale: {p_["scale"] + 0.03:.2f}, duration: {max(0.1, p_["e"] - p_["s"] - 0.5):.2f}, ease: "none"}}, {p_["s"] + 0.28:.2f});',
                    f'tl.to("#base", {{scale: 1, duration: 0.22, ease: "power2.inOut"}}, {p_["e"] - 0.22:.2f});']
        bh = []
        for i, x in enumerate(self.behinds):
            src = self._matte(x)
            hd = self.head((x['s'] + x['e']) / 2) or [0.4, 0.22, 0.2, 0.35]
            lines = x['text'].split('|') if '|' in x['text'] else [x['text']]
            size = int(min(self.H * 0.2, self.W * 0.92 / (0.8 * max(len(l) for l in lines))))
            # The last line straddles the top of the hair: its upper half reads across the frame, the head hides the rest.
            top = int(max(50, (hd[1] - hd[3] * 0.35) * H - size * 0.95 * (len(lines) - 0.5)))
            rows = ''.join(f'<div id="bht{i}-{k}" style="white-space:nowrap">{esc(l)}</div>' for k, l in enumerate(lines))
            bh.append(f'  <div id="bh{i}" class="bh"><div class="bht" style="top:{top}px;font-size:{size}px;color:{x["color"] or S["accent"]}">{rows}</div>'
                      f'<video id="bhv{i}" class="clip" src="{src}" data-start="{x["start"]}" data-duration="{x["d"]}" data-track-index="4" muted></video></div>')
            btl.append(f'tl.set("#bh{i}", {{opacity: 1}}, {x["start"]:.3f}); tl.set("#bh{i}", {{opacity: 0}}, {x["start"] + x["d"]:.3f});')
            for k, _ in enumerate(lines):
                btl.append(f'tl.fromTo("#bht{i}-{k}", {{opacity: 0, scale: 1.5, y: 60}}, {{opacity: 1, scale: 1, y: 0, duration: 0.32, ease: "expo.out"}}, {x["start"] + 0.04 + k * 0.14:.2f});')
            btl.append(f'tl.to("#bh{i} .bht", {{opacity: 0, scale: 0.92, duration: 0.2, ease: "power2.in"}}, {x["start"] + x["d"] - 0.24:.2f});')
        lanes, audio = [], []
        for n, (path, t0, vol) in enumerate(sorted(self.sfx_list, key=lambda x: x[1])):
            src = self.asset(path, 'sfx')
            d = round(min(self._dur(path), self.total - t0), 2)
            if d <= 0:  # starts past the end; short effects (a 0.05 s click) are kept
                continue
            lane = next((i for i, end in enumerate(lanes) if end <= t0), None)
            if lane is None:
                lanes.append(0)
                lane = len(lanes) - 1
            lanes[lane] = t0 + d
            audio.append(f'  <audio id="sfx{n}" src="{src}" data-start="{t0}" data-duration="{d}" data-volume="{vol}" data-track-index="{10 + lane}"></audio>')
        base = self.asset(self.base)
        open(f'{self.dir}/index.html', 'w', encoding='utf-8').write(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width={W}, height={H}" />
<link rel="stylesheet" href="{self.brand.get('font_css') or FONTS[self.style]}" />
<script src="{GSAP}"></script>
<style>
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {W}px; height: {H}px; overflow: hidden; background: #000; }}
  #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; }}
  #base {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }}
  .bw {{ position: absolute; inset: 0; z-index: 2; opacity: 0; overflow: hidden; }}
  .bw video {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }}
  .bh {{ position: absolute; inset: 0; z-index: 2; opacity: 0; overflow: hidden; }}
  .bh video {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }}
  .bht {{ position: absolute; left: 0; width: 100%; text-align: center; font-family: {S['display']}; font-weight: 400; line-height: .95; text-transform: uppercase;
          letter-spacing: -.01em; text-shadow: 0 10px 40px rgba(0,0,0,.35); }}
  .bl {{ position: absolute; left: 0; top: 70px; background: {S['accent']}; color: {S['ink']}; border: {S['border']}; border-left: 0; padding: 14px 30px 14px 60px;
         font: 400 40px/1 {S['display']}; letter-spacing: .04em; box-shadow: {S['shadow']}; }}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{self.total}" data-width="{W}" data-height="{H}">
  <video id="base" class="clip" src="{base}" data-start="0" data-duration="{self.total}" data-track-index="0" data-has-audio="true"></video>
{chr(10).join(bvid)}
{chr(10).join(bh)}
{extras}
{hosts}
{cap_host}
{chr(10).join(audio)}
</div>
<script>
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join('  ' + x for x in btl)}
  tl.set({{}}, {{}}, {self.total});
  window.__timelines["main"] = tl;
  tl.seek(0);
</script>
</body>
</html>
""")
        timing = [dict(id=i_, s=s_, e=e_, kind=k_) for s_, e_, k_, i_ in self.effects()]
        json.dump(sorted(timing, key=lambda x: x['s']), open(f'{self.dir}/timing.json', 'w', encoding='utf-8'), indent=1)
        for x in sorted(timing, key=lambda x: x['s']):
            print(f"{x['s']:7.2f}-{x['e']:7.2f} ({x['e'] - x['s']:.1f}s) {x['kind']:<6} {x['id']}")
        cov = sum(x['e'] - x['s'] for x in timing)
        print(f'{len(self.scenes)} graphics, {len(self.brolls)} b-roll, {len(self.punches)} punch-ins, {len(self.behinds)} behind-speaker, '
              f'{cov:.0f}s of {self.total:.0f}s covered, {len(self.sfx_list)} sfx -> {self.dir}')
        for line in self.pacing():
            print('pacing:', line)

    def pacing(self, max_gap=5.0):
        """What an editor would flag about the rhythm. Empty when the plan is sound."""
        fx, out = self.effects(), []
        if not fx:
            return ['no effects placed']
        if fx[0][0] > 1.5:
            out.append(f'nothing happens until {fx[0][0]:.1f} s: put an effect inside the first 1.5 s (the hook)')
        for a, z in self.gaps(max_gap):
            if a > 0:
                out.append(f'{a:.1f}-{z:.1f} s: {z - a:.1f} s with nothing on screen but the speaker (fill_gaps() fixes this)')
        last = self.words[-1]['s'] if self.words else self.total
        if not any(e >= last - 1.0 for _, e, _, _ in fx):
            out.append('nothing plays on the last line: end on a card or a title')
        for (s1, e1, k1, i1), (s2, e2, k2, i2) in zip(fx, fx[1:]):
            if k1 == k2 == 'full' and s2 - e1 < 0.5:
                out.append(f'{i1} and {i2}: two full-frame cards back to back; put the speaker, b-roll or a panel between them')
        full = sum(e - s for s, e, k, _ in fx if k in ('full', 'broll'))
        if full > 0.6 * self.total:
            out.append(f'the speaker is covered {full / self.total:.0%} of the time: keep the face on screen for at least 40 %')
        target = self.A.get('target_effects')
        if target and len(fx) < 0.7 * target:
            out.append(f'{len(fx)} effects placed; this pace of speech wants about {target} (one every 4 s or so)')
        shown = ' '.join(re.sub('<[^>]+>', ' ', x['body']) for x in self.scenes)
        for n_ in self.A.get('numbers', []):
            if not any(s - 0.5 <= n_['t'] <= e + 0.5 for s, e, _, _ in fx) and str(n_['text']) not in shown:
                out.append(f'"{n_["text"]}" is said at {n_["t"]:.1f} s with nothing showing it: a number() or title() there lands well')
        return out

    def _write_captions(self, comp):
        S, c = self.S, self._captions
        key = set()
        ws_ = [_norm(w['w']) for w in self.words]
        for ph in c.get('keys', []):
            toks = [_norm(t) for t in ph.split() if _norm(t)]
            for i in range(len(ws_) - len(toks) + 1):
                if ws_[i:i + len(toks)] == toks:
                    key.update(range(i, i + len(toks)))
        groups, cur = [], []
        for wi, w in enumerate(self.words):
            w['_k'] = wi in key
            if cur and (len(cur) >= c['max_words'] or w['s'] - cur[-1]['e'] > 0.45 or cur[-1]['_k'] != w['_k']):
                groups.append(cur)
                cur = []
            cur.append(w)
            if re.search(r'[.!?,;:]$', w['w']):
                groups.append(cur)
                cur = []
        if cur:
            groups.append(cur)
        caps, ctl = [], []
        for gi, g in enumerate(groups):
            # A word's measured start can run late, leaving the last one a tenth of a second: keep it up long enough to read.
            s, e = max(g[0]['s'], 0.05), min(max(g[-1]['e'] + 0.15, g[-1]['s'] + 0.45), self.total)
            if gi + 1 < len(groups):
                e = min(e, groups[gi + 1][0]['s'] - 0.01)
            if self._covered(s):
                continue
            nxt = [sc['s'] for sc in self.scenes if self._hides(sc) and s < sc['s'] < e]
            if nxt:
                e = nxt[0] - 0.02
            spans = ''.join(f'<span id="c{gi}-{k}" class="w{" k" if w["_k"] else ""}">{esc(w["w"].strip(".,;:"))}</span>' for k, w in enumerate(g))
            pos = ''
            hd = self.head((s + e) / 2)
            if hd:
                lo, hi = (0.8, 0.87) if self.W >= self.H else (0.56, 0.8)
                y = min(max(hd[1] + hd[3] + 0.12, lo), hi)
                pos = f' style="bottom:auto;top:{int(y * self.H)}px;transform:translateY(-50%)"'
            caps.append(f'<div id="c{gi}" class="g"{pos}>{spans}</div>')
            ctl.append(f'tl.set("#c{gi}", {{opacity: 1, visibility: "visible"}}, {s:.3f}); tl.set("#c{gi}", {{opacity: 0, visibility: "hidden"}}, {e:.3f});')
            for k, w in enumerate(g):
                ws = max(s, w['s'])
                we = min(e, max(w['e'], ws + 0.12))
                ctl.append(f'tl.fromTo("#c{gi}-{k}", {{opacity: 0, y: 26, scale: 0.7}}, {{opacity: 1, y: 0, scale: 1, duration: 0.14, ease: "back.out(3)"}}, {ws:.3f});')
                if w['_k']:
                    continue
                ctl.append(f'tl.set("#c{gi}-{k}", {{backgroundColor: "{S["accent"]}", color: "{S["ink"]}"}}, {ws:.3f}); '
                           f'tl.set("#c{gi}-{k}", {{backgroundColor: "rgba(0,0,0,0)", color: "#ffffff"}}, {we:.3f});')
        bottom = 74 if self.W >= self.H else int(self.H * 0.28)
        open(f'{comp}/captions.html', 'w', encoding='utf-8').write(f"""<template>
<style>
  #root {{ position: absolute; inset: 0; pointer-events: none; }}
  .g {{ position: absolute; left: 6%; width: 88%; bottom: {bottom}px; text-align: center; opacity: 0; visibility: hidden; }}
  .w {{ display: inline-block; margin: 0 8px; padding: 2px 14px 6px; font: 400 {c['size']}px/1.12 {S['display']}; {'text-transform: uppercase;' if c['upper'] else ''}
        color: #fff; -webkit-text-stroke: 3px #111; paint-order: stroke fill; text-shadow: 5px 5px 0 #111; border-radius: {S['radius'] // 2}px; }}
  .w.k {{ font-size: {int(c['size'] * 1.45)}px; background: {S['accent']}; color: {S['ink']}; -webkit-text-stroke: 0; text-shadow: 6px 6px 0 #111; }}
</style>
<div id="root" data-composition-id="captions" data-width="{self.W}" data-height="{self.H}">
{chr(10).join(caps)}
</div>
<script>
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join(ctl)}
  window.__timelines["captions"] = tl;
</script>
</template>
""")
