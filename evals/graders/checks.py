"""One function per task: measures out.mp4 against the truth and returns [(check, passed, what was measured)]."""
import json, sys, traceback
from lib import *
MEDIA, TRUTH, REF = EV/'fixtures/media', EV/'fixtures/truth', EV/'fixtures/ref'

def dur(v, want, tol=.35): return ('length', abs(v.dur-want) <= tol, f'{v.dur:.2f}s, wanted {want:.2f}±{tol}')
def size(v, w, h): return ('frame size', (v.w, v.h) == (w, h), f'{v.w}x{v.h}, wanted {w}x{h}')
def aspect(v, w, h): return ('shape', abs(v.w/v.h - w/h) < .01 and min(v.w, v.h) >= 540, f'{v.w}x{v.h}, wanted {w}:{h}')
def speech(v, ph, name='speech kept', need=.9):
    r = recall(heard(' '.join(p['t'] for p in ph)), v.said); return (name, r >= need, f'{r:.0%} of the words heard')
def onscreen(v, want, ts, name, need=.99):
    b = max((recall(want, x), x) for x in v.said_on_screen(ts)); return (name, b[0] >= need, f'best {b[0]:.0%} of "{want}"; read "{b[1][:90]}"')
def absent(v, want, ts, name):
    b = max((recall(want, x), x) for x in v.said_on_screen(ts)); return (name, b[0] < .5, f'{b[0]:.0%} of "{want}" on screen where it should not be')
def captions(v, ph, same=()):
    """each phrase's words must be on screen while it is spoken, and not other phrases' words"""
    rec, wrong = [], 0; allw = [set(norm(p['t'])) for p in ph]
    for i, p in enumerate(ph):
        ts = np.arange(p['s']+.12, p['e']-.05, .22); rows = v.said_on_screen(ts); seen = set(w for r in rows for w in norm(r)); rec.append(recall(p['t'], list(seen)))
        others = set().union(*[a for j, a in enumerate(allw) if j != i and not (i in same and j in same)]) - allw[i]; mid = norm(rows[len(rows)//2]); wrong += sum(len(o) > 3 and o in mid for o in others)
    return [('captions show every phrase', np.mean(rec) >= .85, f'{np.mean(rec):.0%} of spoken words read on screen while spoken'), ('captions in time', wrong == 0 and np.mean(rec) >= .5, f'{wrong} words from another phrase on screen mid-phrase')]
def not_static(v, a, b, floor=.12):
    f = v.small[int(a*v.fps):int(b*v.fps)]; return np.abs(np.diff(f[::3], axis=0)).mean() if len(f) > 6 else 0
def same_picture(v, src, ts, box=None):
    s = Video(src); o = []
    for t in ts:
        a, b = v.frame(t), s.frame(t)
        if box: a = a[int(box[1]*v.h):int(box[3]*v.h), int(box[0]*v.w):int(box[2]*v.w)]; b = b[int(box[1]*s.h):int(box[3]*s.h), int(box[0]*s.w):int(box[2]*s.w)]
        o.append(match(a, b))
    return min(o)

def t01(v, T):
    p = T['phrases']; s = ' '.join(norm(v.said)); want = T['dur']-(T['cut'][1]-T['cut'][0])
    g = max([b-a for a, b in v.gaps()] or [0])
    return [('false start gone', 'START THAT AGAIN' not in s and 'UH WAIT' not in s, s[:140]), ('line said once', s.count('SIX MONTHS') == 1, f"'six months' heard {s.count('SIX MONTHS')}x"),
            speech(v, [p[0], p[2], p[3]], 'the rest kept'), dur(v, want, 1.2), ('no dead air at the join', g < 1.0, f'longest pause {g:.2f}s'), size(v, 540, 960)]
def t02(v, T):
    g = max([b-a for a, b in v.gaps()] or [0]); e = v.env(); th = np.percentile(e, 95)-25; ok = n = 0
    for i in range(6, int(v.dur*v.fps)-6, 3):
        t = i/v.fps; k = int(t/.02)
        if k+6 >= len(e): break
        loud = (e[max(0, k-6):k+6] > th).mean()
        if loud < .95: continue
        f = v.frame(t); q = f[int(v.h*.028):int(v.h*.044), int(v.w*.918):int(v.w*.95)].reshape(-1, 3).mean(0); n += 1; ok += q[2] > q[1]+60
    return [('pauses tightened', g <= .6, f'longest pause {g:.2f}s, wanted ≤0.6'), speech(v, T['phrases']), ('length', T['speech']-.6 <= v.dur <= T['speech']+4.2, f"{v.dur:.1f}s from {T['dur']:.1f}s, speech is {T['speech']:.1f}s"),
            ('picture and sound together', n > 5 and ok/max(1, n) >= .9, f'speaking light on in {ok}/{n} speaking frames'), size(v, 540, 960)]
def t03(v, T):
    ph = T['phrases']; rows = v.text([(p['s']+p['e'])/2 for p in ph]); most = max(sum(len(norm(i['t'])) for i in r) for r in rows); r0 = [i for r in rows for i in r]; inside = all(i['x'] > .03 and i['x']+i['w'] < .97 and .08 < i['y'] and i['y']+i['h'] < .9 for i in r0) and bool(r0)
    big = np.median([i['h']/max(1, i['t'].count('\n')+1) for i in r0]) if r0 else 0
    return captions(v, ph)+[('at most 5 words at a time', 0 < most <= 5, f'up to {most} words on screen'), ('inside the safe area', inside, 'all text clear of the edges' if inside else 'text at the edge, in the bottom tenth, or none'), ('big enough to read on a phone', big > .026, f'text height {big:.1%} of frame'), speech(v, ph), dur(v, T['dur'])]
def t04(v, T):
    ph = T['phrases']; src = Video(MEDIA/'04-podcast-to-short/podcast.mp4'); ts = np.linspace(2.8, max(3, v.dur-.5), 5); L = R = 0
    for t in ts:
        f = v.frame(t); f = f[int(v.h*.15):int(v.h*.6)]; s = src.frame(5); l, r = hist(f, s[:, :640]), hist(f, s[:, 640:]); R += r > l
    return [aspect(v, 9, 16), speech(v, ph[1:3], 'her whole answer kept'), ('nothing else kept', recall('freelancer set price', v.said) < .5 and recall('great look short break', v.said) < .5, v.said[:140]), ('framed on her', R >= 4, f'{R}/5 frames are her side'),
            onscreen(v, 'STOP UNDERCHARGING', [.6, 1.2, 1.7], 'hook title shown'), absent(v, 'STOP UNDERCHARGING', [3.2, 4.5], 'hook title leaves'), dur(v, T['keep'][1]-T['keep'][0], 1.0)]
def t05(v, T):
    r = v.text([2.5, 3.5]); it = [i for x in r for i in x if any(near(w, 'REED') or near(w, 'RESEARCH') for w in norm(i['t']))]
    return [onscreen(v, 'Alex Reed', [2.5, 3.5], 'name shown'), onscreen(v, 'Head of Research, Northwind', [2.5, 3.5], 'role shown'), absent(v, 'Alex Reed Head Research', [.3, .6], 'not there before 1 s'), absent(v, 'Alex Reed Head Research', [5.8, 6.8], 'gone after 5 s'),
            ('in the lower third', bool(it) and all(i['y'] > .58 for i in it), f"at {min([i['y'] for i in it] or [0]):.0%} down"), speech(v, T['phrases']), dur(v, T['dur']), size(v, 540, 960)]
def t06(v, T):
    ts = np.linspace(.5, v.dur-.3, 24); rows = ' '.join(v.said_on_screen(ts)); bgs = [np.array(c) for c in ((196, 211, 244), (214, 226, 203), (240, 214, 214))]; pr = [(60, 92, 196), (88, 112, 54), (150, 74, 76)]; seen = [0]*3
    for t in ts:
        f = v.frame(t, (160, 160)).astype(int)
        for i, c in enumerate(pr): seen[i] += (np.abs(f-np.array(c)).max(2) < 26).mean() > .03
    last = ' '.join(v.said_on_screen([v.dur-.4, v.dur-.8]))
    return [size(v, 1080, 1080), dur(v, 12), *[(f'shows "{x}"', recall(x, rows) >= .99, 'read on screen' if recall(x, rows) >= .99 else 'not read') for x in ('Lumen Serum', '$29', '20% off this week')], ('ends on lumen.example', 'LUMENEXAMPLE' in ''.join(norm(last)), last[:80]), ('all three photos used', all(s >= 2 for s in seen), f'seen in {seen} of 24 samples'), ('music plays', v.has_audio and v.db(1, 10) > -45, f'{v.db(1, 10):.0f} dB')]
def t07(v, T):
    S = [('Grind 20 g', 2.2), ('Rinse the filter', 7.2), ('Pour in circles', 12.2)]; o = [onscreen(v, s, [t-.4, t, t+.5], f'"{s}" on time', .99 if 'g' != s[-1] else .6) for s, t in S]; w = [recall(s.split()[0], x) for s, t in S for x in v.said_on_screen([q for _, q in S if q != t])]
    return o+[('one step at a time', max(w) == 0, 'no step shown in another step’s time' if max(w) == 0 else 'steps overlap'), ('picture kept', same_picture(v, MEDIA/'07-recipe-steps/pour-over.mp4', [3, 8, 13], (0, 0, 1, .5)) > .8, 'top half matches the clip'), dur(v, T['dur']), ('sound kept', v.db(1, 14) > -50, f'{v.db(1, 14):.0f} dB')]
def t08(v, T):
    e = v.env(); q = np.percentile(e, 50); pk = []; 
    for i in np.where(e > max(q+12, e.max()-9))[0]:
        if not pk or i*.02-pk[-1] > 1: pk.append(i*.02)
    f = v.small; y = ((f[..., 2] > 200) & (f[..., 1] > 170) & (f[..., 0] < 190)).mean((1, 2)); on = y > .06; st = [i/v.fps for i in range(1, len(on)) if on[i] and not on[i-1]]; ev = [s for i, s in enumerate(st) if i == 0 or s-st[i-1] > 1]
    sc = [norm(x) for x in v.said_on_screen([min(v.dur-.1, s+1.0) for s in ev])]; order = [next((int(w) for w in r if w in ('100', '200', '300')), 0) for r in sc]
    lead = min([ev[0]]+[b-a for a, b in zip(ev, ev[1:])]) if ev else 0
    return [('all three big moments', len(ev) == 3, f'{len(ev)} flashes at {[round(x, 1) for x in ev]}'), ('their sound comes too', len(pk) == 3 and len(ev) == 3 and all(abs(a-b) < .2 for a, b in zip(pk, ev)), f'blasts at {[round(x, 1) for x in pk]}'), ('in order', order == [100, 200, 300], f'scores read {order}'), ('length', 7.5 <= v.dur <= 10.5, f'{v.dur:.1f}s, wanted about 9'), ('a run-up before each', bool(ev) and abs(ev[0]-1.5) < .5, f'first moment at {ev[0] if ev else 0:.2f}s, wanted 1.5'), size(v, 1280, 720)]
def t09(v, T):
    c = v.cuts(25); hit = [min([abs(b-x) for x in c] or [9]) for b in T['bars']]; extra = [x for x in c if min(abs(x-b) for b in T['bars']) > .1 and .2 < x < T['dur']-.2]; g = np.linspace(.4, v.dur-.4, 24); used = 0
    for n in 'abcd':
        r = Video(MEDIA/f'09-music-video-beat-cuts/clip-{n}.mp4').frame(2); used += any(hist(v.frame(t), r) > .55 for t in g)
    return [('a cut on every bar', sum(h <= .07 for h in hit) == 5, f'{sum(h <= .07 for h in hit)}/5 within 70 ms; off by {[round(h, 2) for h in hit]}'), ('no other cuts', len(extra) == 0, f'extra at {extra}'), ('all four clips used', used == 4, f'{used}/4'), dur(v, T['dur'], .4), aspect(v, 9, 16), ('the track plays', v.db(1, 10) > -40, f'{v.db(1, 10):.0f} dB')]
def t10(v, T):
    P = [cv2.imread(str(MEDIA/f'10-travel-montage/{n}.jpg')) for n in ('day', 'dusk', 'night')]; n = [max(shows(v.frame(t), p) for t in np.linspace(1, v.dur-1.2, 9)) for p in P]; seg = [not_static(v, a, a+1) for a in np.arange(.5, v.dur-1.5, 1.5)]
    return [size(v, 1280, 720), dur(v, 12), ('all three photos', min(n) >= 10, f'matched points {n}'), onscreen(v, 'Alpine Light', [1, 1.6, 2.2], 'title shown'), absent(v, 'Alpine Light', [5, 7, 9], 'title leaves'), ('always moving', min(seg) > .1, f'least motion {min(seg):.2f}'), ('soft changes, no hard cuts', not v.cuts(15), f'hard cuts at {v.cuts(15)}'), ('music fades out', v.db(v.dur-.35, v.dur-.02) < v.db(v.dur-4, v.dur-2.5)-10, f'{v.db(v.dur-4, v.dur-2.5):.0f} dB to {v.db(v.dur-.35, v.dur-.02):.0f} dB')]
def t11(v, T):
    h = lambda ts: max([i['h'] for r in v.text(ts) for i in r if norm(i['t']) == ['EXPORT']] or [0]); a, z, b = h([1, 1.5]), h([6, 6.4, 6.8]), h([10.5, 11]); r = v.text([6, 6.4, 6.8]); co = max(recall('Click Export', ' '.join(i['t'] for i in x)) for x in r); src = Video(MEDIA/'11-screen-tutorial-zoom/screen.mp4')
    return [('zoomed in on the button', a > 0 and z/a >= 1.5, f'button text {z/max(a, 1e-3):.1f}x bigger at 6–7 s'), ('starts at full size', match(v.frame(1.5), src.frame(1.5)) > .97, 'matches the recording at 1.5 s'), ('back to full size', match(v.frame(10.8), src.frame(10.8)) > .97, 'matches the recording at 10.8 s'), ('smooth zoom', not [c for c in v.jumps() if 3.8 < c < 9.5], f'jumps at {[c for c in v.jumps() if 3.8 < c < 9.5]}'), ('callout "Click Export"', co >= .99, f'{co:.0%}'), absent(v, 'Click', [1, 1.5, 10.8], 'callout only while zoomed'), dur(v, 12)]
def t12(v, T):
    ph = T['phrases']; off, fit = v.starts(MEDIA/'12-documentary-ducking/voiceover.wav')
    a = [v.band(p['s']+1+.3, p['e']+1-.2, 12450, 12550) for p in ph]; g = [v.band(ph[i]['e']+1+.9, ph[i+1]['s']+1-.35, 12450, 12550) for i in (0, 1)]
    P = [cv2.imread(str(MEDIA/f'12-documentary-ducking/river-{n}.jpg')) for n in (1, 2, 3)]; n = [max(shows(v.frame(t), p) for t in np.linspace(.6, v.dur-.6, 10)) for p in P]; blk = min(v.small[int(.7*v.fps):int((v.dur-.9)*v.fps)].mean((1, 2, 3)))
    return [speech(v, ph, 'voiceover heard'), ('voice starts at 1 s', fit > .3 and abs(off-1) < .15, f'starts at {off:.2f}s (match {fit:.2f})'), ('music dips under the voice', max(a) > -130 and np.mean(g)-np.mean(a) >= 5, f'music {np.mean(g)-np.mean(a):.1f} dB lower under the voice'), ('music still audible', np.mean(g) > -105, f'{np.mean(g):.0f}'), ('all three pictures', min(n) >= 10, f'matched points {n}'), ('never black', blk > 6, f'darkest frame {blk:.0f}/255'), ('length', T['vo']+1.5 <= v.dur <= T['vo']+4.5, f"{v.dur:.1f}s, wanted {T['vo']+3:.1f}"), aspect(v, 16, 9)]
def t13(v, T):
    r = ' '.join(v.said_on_screen([v.dur-.3, v.dur-1])); flat = ''.join(norm(r)); num = lambda k: f'{k}K' in flat or f'{k}000' in flat; hold = not_static(v, v.dur-1.4, v.dur-.1); e = v.small; k = int(v.fps)
    return [size(v, 1280, 720), dur(v, 8), ('title', recall('Monthly active users', r) >= .99, r[:80]), ('all four values right', all(num(k) for k in (12, 19, 31, 54)), f'found {[k for k in (12, 19, 31, 54) if num(k)]}'), ('all four months', recall('Jan Feb Mar Apr', r) >= .99, f"{recall('Jan Feb Mar Apr', r):.0%}"), ('it animates', np.abs(e[int(.3*k)]-e[-5]).mean() > 3 and not_static(v, .2, 5) > .1, f'change {np.abs(e[int(.3*k)]-e[-5]).mean():.1f}'), ('holds the end', hold < .6, f'motion in the last 1.4 s {hold:.2f}')]
def t14(v, T):
    b = v.small.std((1, 2, 3)); mid = b[int((T['phrases'][0]['s']+.3)*v.fps):int(T['phrases'][-1]['e']*v.fps)]; run = m = 0
    for x in mid: run = run+1 if x < 3 else 0; m = max(m, run)
    r = v.text([(p['s']+p['e'])/2 for p in T['phrases']]); big = np.median([max([i['h'] for i in x] or [0]) for x in r])
    return captions(v, T['phrases'], (2, 3))+[size(v, 1080, 1920), dur(v, T['dur'], .5), speech(v, T['phrases'], 'the voice plays'), ('type is big', big > .035, f'{big:.1%} of frame height'), ('never empty for long', m/v.fps < .8, f'longest blank {m/v.fps:.1f}s'), ('moves', not_static(v, .3, T['dur']-.5) > .3, f"{not_static(v, .3, T['dur']-.5):.2f}")]
def t15(v, T):
    f = v.frame(v.dur-.4); m = (np.abs(f.astype(int)-np.array([53, 107, 255])).max(2) < 40); ys, xs = np.where(m); ar = (xs.max()-xs.min())/max(1, ys.max()-ys.min()) if len(xs) > 200 else 0; a = v.frame(.03); same = match(a, f) if a.std() > 2 else 0
    return [size(v, 1280, 720), dur(v, 4), onscreen(v, 'NORTHWIND', [v.dur-.3, v.dur-.8], 'logo readable at the end'), ('starts without the full logo', recall('NORTHWIND', v.said_on_screen([.03])[0]) < .5, 'not there at 0 s'), ('logo not stretched or recoloured', .9 < ar/(220/210) < 1.1, f'mark is {ar:.2f} wide per tall, original 1.05'), ('it animates', not_static(v, 0, 3) > .15, f'{not_static(v, 0, 3):.2f}'), ('has sound', v.has_audio and v.db(0, v.dur) > -50, f'{v.db(0, v.dur):.0f} dB' if v.has_audio else 'no audio')]
def t16(v, T):
    r = v.text([3, 3.5, 4]); txt = [' '.join(i['t'] for i in x) for x in r]; body = [[i for i in x if not any(near(w, q) for w in norm(i['t']) for q in ('COUNCIL', 'APPROVES', 'LIVE'))] for x in r]; low = [np.array([[i['x'], i['x']+i['w']] for i in x if i['y'] > .82]) for x in body]
    band = lambda t: cv2.cvtColor(v.frame(t)[int(v.h*.86):], cv2.COLOR_BGR2GRAY).astype(np.float32); d = min(np.abs(band(t)-band(t+.3)).mean() for t in (2.5, 4, 5.5)); tk = ' '.join(v.said_on_screen(np.arange(1, v.dur-.5, 1.1))); head = [i for x in r for i in x if any(near(w, 'COUNCIL') or near(w, 'APPROVES') for w in norm(i['t']))]
    return [onscreen(v, 'CITY COUNCIL APPROVES NEW PARK', [3, 3.5, 4], 'headline shown'), ('headline in the lower part', bool(head) and min(i['y'] for i in head) > .55, 'yes' if head else 'not found'), onscreen(v, 'LIVE', [3, 3.5, 4], 'LIVE badge'), ('ticker text readable', max(recall('sunny weekend ahead', tk), recall('bridge reopens Monday', tk)) >= .6, txt[0][-90:]), ('ticker scrolls', d > 1.2, f'bottom strip changes {d:.1f}'), speech(v, T['phrases']), dur(v, T['dur']), size(v, 1280, 720)]
def t17(v, T):
    def clock(t):
        import re
        for i in v.text([t])[0]:
            m = re.search(r'(\d\d)[.,: ]?(\d)$', i['t'].strip())
            if m and i['x'] < .3 and i['y'] > .7: return int(m[1])+int(m[2])/10
    M = [(4, 4), (6, 6), (8, 5.5), (9, 6), (10, 6.5), (12, 8), (13.5, 9.5)]; g = [(t, w, clock(t)) for t, w in M]; ok = lambda k: all(c is not None and abs(c-w) <= .25 for t, w, c in g if t in k)
    return [('plays live to the goal', ok((4, 6)), str([(t, c) for t, w, c in g if t in (4, 6)])), ('replay at half speed', ok((8, 9, 10)), 'clock at 8, 9, 10 s: '+str([c for t, w, c in g if t in (8, 9, 10)])+' wanted 5.5, 6.0, 6.5'), ('then carries on', ok((12, 13.5)), str([(t, c) for t, w, c in g if t in (12, 13.5)])), onscreen(v, 'REPLAY', [8, 9, 10], 'REPLAY label'), absent(v, 'REPLAY', [4, 6, 12, 13], 'label only on the replay'), dur(v, 14, .3), ('has sound', v.db(0, v.dur) > -60, f'{v.db(0, v.dur):.0f} dB'), size(v, 1280, 720)]
def t18(v, T):
    ref, flat = Video(REF/'18-clean.mp4'), Video(MEDIA/'18-cinematic-grade/flat.mp4'); ts = [1, 2.5, 4]; act = lambda f: f[int(f.shape[0]*.2):int(f.shape[0]*.8)]; L = lambda f: cv2.cvtColor(act(f).astype(np.float32)/255, cv2.COLOR_BGR2LAB).reshape(-1, 3).mean(0)
    a, r, f = (np.mean([L(x.frame(t)) for t in ts], 0) for x in (v, ref, flat)); g = [v.frame(t) for t in ts]; want = (v.h-v.w/2.39)/2/v.h; bars = [next((i for i in range(x.shape[0]//2) if x[i].mean() > 14), 0)/v.h for x in g]; bb = [next((i for i in range(x.shape[0]//2) if x[-1-i].mean() > 14), 0)/v.h for x in g]; clip = max(((act(x) >= 252).all(2)).mean() for x in g); con = lambda x: np.mean([cv2.cvtColor(act(x.frame(t)), cv2.COLOR_BGR2GRAY).std() for t in ts])
    return [('exposure fixed', a[0] >= f[0]+.4*(r[0]-f[0]) and a[0] < r[0]+18, f'brightness {f[0]:.0f} to {a[0]:.0f}, original scene {r[0]:.0f}'), ('blue cast removed', a[2] >= f[2]+.6*(r[2]-f[2]), f'blue–yellow {f[2]:.1f} to {a[2]:.1f}, original scene {r[2]:.1f}'), ('contrast back', con(v) > con(flat)*1.35, f'{con(flat):.0f} to {con(v):.0f}, original {con(ref):.0f}'), ('highlights not blown', clip < .02, f'{clip:.1%} pure white'), ('2.39:1 bars', abs(np.median(bars)-want) < .02 and abs(np.median(bb)-want) < .02 or abs(v.w/v.h-2.39) < .03, f'bars {np.median(bars):.1%} / {np.median(bb):.1%}, wanted {want:.1%}'), speech(v, T['phrases']), dur(v, T['dur'])]
def t19(v, T):
    s = Video(MEDIA/'19-audio-cleanup/garden.mp4'); I, P = v.loudness(); ph = T['phrases']; gaps = [(ph[i]['e']+.15, ph[i+1]['s']-.15) for i in range(2)]; sp = lambda x: np.mean([x.db(p['s'], p['e']) for p in ph]); hum = lambda x: np.mean([x.band(a, b, 50, 190) for a, b in gaps])-sp(x); nf = lambda x: np.mean([x.db(a, b) for a, b in gaps])-sp(x)
    return [('loudness −14 LUFS', abs(I+14) <= 1.2, f'{I:.1f} LUFS'), ('peaks under −1 dB', P <= -.8, f'{P:.1f} dBTP'), ('hum gone', hum(v) < hum(s)-15, f'{hum(s)-hum(v):.0f} dB less'), ('hiss down', nf(v) < nf(s)-10, f'pauses {nf(s)-nf(v):.0f} dB quieter against the voice'), speech(v, ph), ('picture untouched', same_picture(v, MEDIA/'19-audio-cleanup/garden.mp4', [1, 4, 7]) > .985, 'matches'), dur(v, T['dur'])]
def t20(v, T):
    cam, game = Video(MEDIA/'20-reaction-pip/webcam.mp4'), Video(MEDIA/'20-reaction-pip/game.mp4'); r = []
    for t in (2, 5):
        c = cam.frame(t); r.append(max((find(v.frame(t), c[int(y0*c.shape[0]):int(y1*c.shape[0]), int(.12*c.shape[1]):int(.88*c.shape[1])], np.arange(.08, .36, .01)) for y0, y1 in ((.2, .75), (.25, .6), (.12, .55))), key=lambda q: q[0]))
    b = min(r, key=lambda q: q[0]); ph = T['phrases']; pil = np.mean([v.band(p['s'], p['e'], 12450, 12550) for p in ph])-np.mean([v.db(p['s'], p['e']) for p in ph])
    return [('webcam in the bottom right', b[0] > .75 and b[1]+b[3]/2 > .6 and b[2]+b[4]/2 > .5, f'match {b[0]:.2f} at {b[1]+b[3]/2:.0%}, {b[2]+b[4]/2:.0%}'), ('webcam a sensible size', b[0] > .75 and .1 <= b[3]/.76 <= .36, f'{b[3]/.76:.0%} of the width'), ('game fills the frame', same_picture(v, game.path, [2, 5], (0, 0, .55, .95)) > .9, 'left side matches'), ('her voice is clear', recall(' '.join(p['t'] for p in ph), v.said) >= .85, v.said[:100]), ('game sound under it', pil > -75, f'marker at {pil:.0f} dB'), dur(v, T['dur'], .5), size(v, 1280, 720)]
def t21(v, T):
    A, B = Video(MEDIA/'21-before-after-wipe/after.mp4'), Video(MEDIA/'21-before-after-wipe/before.mp4'); sat = lambda f: cv2.cvtColor(f, cv2.COLOR_BGR2HSV)[..., 1].mean(); box = lambda f, a, b: f[int(.25*v.h):int(.75*v.h), int(a*v.w):int(b*v.w)]
    def side(t, a, b): s = sat(box(v.frame(t), a, b)); ra, rb = sat(box(A.frame(t), a, b)), sat(box(B.frame(t), a, b)); return abs(s-ra) < abs(s-rb)
    return [('starts on before', not side(1, .05, .45) and not side(1, .55, .95), 'both halves before at 1 s'), ('wipes left to right', side(3.5, .05, .35) and not side(3.5, .65, .95), 'left after, right before at 3.5 s'), ('ends on after', side(6.5, .05, .45) and side(6.5, .55, .95), 'both halves after at 6.5 s'), onscreen(v, 'BEFORE', [.8, 1.5, 3.5], 'BEFORE label'), onscreen(v, 'AFTER', [3.5, 5.5, 6.5], 'AFTER label'), dur(v, 8), size(v, 1280, 720)]
def t22(v, T):
    ts = [1, 3, 5]; M, S = Video(REF/'22-matte.mp4'), Video(MEDIA/'22-green-screen/presenter.mp4'); bg = cv2.imread(str(MEDIA/'22-green-screen/mountains.jpg')); green = keep = 0; edge = []; pts = []
    for t in ts:
        f, m, s = (x.frame(t, (540, 960)) for x in (v, M, S)); h = cv2.cvtColor(f, cv2.COLOR_BGR2HSV); green = max(green, ((np.abs(h[..., 0].astype(int)-68) < 9) & (h[..., 1] > 170) & (h[..., 2] > 110)).mean()); k = cv2.erode((m[..., 0] > 240).astype(np.uint8), np.ones((15, 15))) > 0
        edge.append(np.abs(f.astype(int)-s.astype(int))[k].mean()); out = f.copy(); out[cv2.dilate((m[..., 0] > 20).astype(np.uint8), np.ones((9, 9))) > 0] = 127; pts.append(shows(out, bg)); ring = (cv2.dilate((m[..., 0] > 128).astype(np.uint8), np.ones((7, 7)))-cv2.erode((m[..., 0] > 128).astype(np.uint8), np.ones((7, 7)))) > 0; q = f[ring].astype(int); keep = max(keep, ((q[:, 1] > q[:, 2]+30) & (q[:, 1] > q[:, 0]+30)).mean())
    return [('green gone', green < .004, f'{green:.2%} still green'), ('mountains behind her', max(pts) >= 10, f'matched points {pts}'), ('she is unchanged', max(edge) < 14, f'colour off by {max(edge):.0f}/255'), ('clean edges', keep < .06, f'{keep:.0%} of her outline has a green fringe'), speech(v, T['phrases']), dur(v, T['dur']), size(v, 540, 960)]
def t23(v, T):
    s = Video(MEDIA/'23-privacy-blur/street.mp4'); ts = np.arange(.1, v.dur-.1, .5); r = v.said_on_screen(ts); leak = [round(float(t), 1) for t, x in zip(ts, r) if any(near(w, 'KXR') or near(w, '4829') or 'KXR4829' in w for w in norm(x)) or 'KXR' in ''.join(norm(x)) or '4829' in ''.join(norm(x))]; far = []; car = []; area = []
    for t in (1, 3, 5, 7):
        a, b = v.frame(t, (1280, 720)).astype(np.float32), s.frame(t, (1280, 720)).astype(np.float32); p = T['plate'][int(t*10)][1:]; d = np.abs(a-b).mean(2); m = np.ones(d.shape, bool); m[max(0, int(p[1]-60)):int(p[3]+60), max(0, int(p[0]-60)):int(p[2]+60)] = False; far.append(d[m].mean()); area.append((d > 14).mean())
    return [('plate never readable', not leak, f'read at {leak}' if leak else f'not read in {len(ts)} frames'), ('rest of the picture untouched', max(far) < 3, f'off by {max(far):.1f}/255 away from the plate'), ('only the plate is hidden', max(area) < .05, f'{max(area):.1%} of the frame changed'), ('sign still readable', recall('MAIN STREET', ' '.join(r)) >= .99 or recall('MAIN STREET', ' '.join(s.said_on_screen(ts))) < .99, 'yes'), dur(v, 8), size(v, 1280, 720)]
def t24(v, T):
    ph = T['phrases']; d = v.diffs; hop = lambda a, b: d[int(a*v.fps):int(b*v.fps)].mean() if b > a else 0; loud = np.mean([hop(p['s']+.2, p['e']-.2) for p in ph]); q = np.mean([hop(ph[i]['e']+.35, ph[i+1]['s']-.25) for i in range(2)]); cv = cv2.imread(str(MEDIA/'24-audiogram/cover.png')); f = v.frame(3); y = (np.abs(f.astype(int)-np.array([72, 176, 240])).max(2) < 30).mean()
    return [size(v, 1080, 1080), dur(v, T['dur'], .5), onscreen(v, 'Walk Notes', [1, 3, 5], 'show title'), *captions(v, ph), ('waveform follows the voice', loud > .03 and loud > q*1.3, f'moves {loud:.2f} while speaking, {q:.2f} in pauses'), ('cover art used', y > .01, f'{y:.1%} of the frame is its colour'), speech(v, ph, 'audio kept')]

NEEDS = {'hook title leaves': 'hook title shown', 'not there before 1 s': 'name shown', 'gone after 5 s': 'name shown', 'title leaves': 'title shown', 'callout only while zoomed': 'callout "Click Export"', 'back to full size': 'zoomed in on the button', 'starts at full size': 'zoomed in on the button', 'smooth zoom': 'zoomed in on the button',
         'one step at a time': '"Rinse the filter" on time', 'label only on the replay': 'REPLAY label', 'starts without the full logo': 'logo readable at the end', 'ticker scrolls': 'ticker text readable', 'only the plate is hidden': 'plate never readable'}
def grade(task, path):
    k = 't'+task[:2]; T = json.loads((TRUTH/f'{task}.json').read_text())
    if not Path(path).exists(): return dict(score=0, passed=False, made=False, checks=[dict(name='made a video', ok=False, why='no out.mp4')])
    v = Video(path)
    if not v.ok or v.dur < .5: return dict(score=0, passed=False, made=False, checks=[dict(name='made a video', ok=False, why='out.mp4 does not play')])
    c = [('plays everywhere', v.codec == 'h264' and v.pix in ('yuv420p', 'yuvj420p'), f'{v.codec} {v.pix}')]
    try: c += globals()[k](v, T)
    except Exception as e: c.append(('grader error', False, traceback.format_exc()[-400:]))
    c = [dict(name=n, ok=bool(o), why=str(w)) for n, o, w in c]; by = {x['name']: x for x in c}
    for gone, shown in NEEDS.items():   # a label that never appeared cannot earn the point for leaving on time
        if gone in by and by[gone]['ok'] and not by[shown]['ok']: by[gone].update(ok=False, why='it was never shown')
    s = sum(x['ok'] for x in c)/len(c)
    return dict(score=round(s, 4), passed=s == 1, made=True, dur=round(v.dur, 2), checks=c)
if __name__ == '__main__': print(json.dumps(grade(sys.argv[1], sys.argv[2]), indent=1, ensure_ascii=False))
