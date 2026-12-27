#!/usr/bin/env python3
"""Build every task's source media, with known ground truth, into fixtures/media/<task>/ (what an agent sees)
and fixtures/truth/<task>.json (what only the graders see).

Footage: the Pexels clips and photos already in apps/site/public. Voices: macOS `say`. Everything else is drawn here.
"""
import json, os, subprocess, sys, shutil, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
PUB = HERE.parent.parent / 'apps/site/public'
OUT, TRUTH, TMP = HERE / 'media', HERE / 'truth', HERE / 'media' / '.tmp'
SR = 48000
BOLD = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
WOMAN, MAN, BIZ, COFFEE = PUB/'samples/clean-vlog.mp4', PUB/'samples/clean-podcast.mp4', PUB/'samples/clean-business.mp4', PUB/'media/take.mp4'
FIELD, DUSK, NIGHT = (PUB/f'landscapes/{n}.webp' for n in ('field', 'dusk', 'night'))

def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, a)], check=True)
def font(s): return ImageFont.truetype(BOLD, s)
def d(t):
    p = OUT / t; p.mkdir(parents=True, exist_ok=True); return p
def truth(t, **k):
    TRUTH.mkdir(exist_ok=True); (TRUTH / f'{t}.json').write_text(json.dumps(k, indent=1))

# ---------------------------------------------------------------- sound
def say(text, voice='Samantha', rate=175):
    p = TMP / f'say_{abs(hash((text, voice, rate)))}'
    subprocess.run(['say', '-v', voice, '-r', str(rate), '-o', f'{p}.aiff', text], check=True)
    ff('-i', f'{p}.aiff', '-ar', SR, '-ac', 1, f'{p}.wav')
    x = rd(f'{p}.wav'); a = np.where(np.abs(x) > .01)[0]
    return x[max(0, a[0]-480):a[-1]+960]
def rd(p):
    with wave.open(str(p)) as w: x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768; return x.reshape(-1, w.getnchannels()).mean(1)
def wr(p, x):
    x = np.clip(x, -1, 1)
    with wave.open(str(p), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes())
def speech(parts, lead=.4, tail=.6, voice='Samantha', rate=175):
    """parts: [(text, gap_after[, voice])] -> samples, [{t, s, e}]"""
    out, times, t = [np.zeros(int(lead*SR), np.float32)], [], lead
    for i, p in enumerate(parts):
        x = say(p[0], p[2] if len(p) > 2 else voice, rate); x = x / np.abs(x).max() * .6
        times.append(dict(t=p[0], s=round(t, 3), e=round(t + len(x)/SR, 3)))
        g = p[1] if i < len(parts)-1 else tail
        out += [x, np.zeros(int(g*SR), np.float32)]; t += len(x)/SR + int(g*SR)/SR
    return np.concatenate(out), times
def music(dur, bpm=100, gain=.25, pilot=False, beat=True):
    """A soft chord loop with a kick each beat and a louder clap-kick on each bar line."""
    n = int(dur*SR); t = np.arange(n)/SR; x = np.zeros(n, np.float32); b = 60/bpm
    chords = [(220, 261.6, 329.6), (174.6, 220, 261.6), (261.6, 329.6, 392), (196, 246.9, 293.7)]
    for i in range(int(dur/(4*b))+1):
        s, e = int(i*4*b*SR), min(n, int((i+1)*4*b*SR))
        if s < n: x[s:e] += sum(np.sin(2*np.pi*f*t[s:e]) for f in chords[i % 4]).astype(np.float32) * .12
    if beat:
        rng = np.random.default_rng(1)
        for i in range(int(dur/b)+1):
            s = int(i*b*SR); m = min(n-s, int(.18*SR))
            if m <= 0: break
            k = np.arange(m)/SR; hit = np.sin(2*np.pi*(55*k+18*(1-np.exp(-k*30)))) * np.exp(-k*18) * (.9 if i % 4 == 0 else .4)
            if i % 4 == 0: hit += rng.normal(0, .35, m)*np.exp(-k*30)
            x[s:s+m] += hit.astype(np.float32)
    if pilot: x += (.02*np.sin(2*np.pi*12500*t)).astype(np.float32)/gain   # inaudible marker: lets the grader measure the music under a voice
    return x*gain

# ---------------------------------------------------------------- picture
def loop(src, dur, vf, out, audio=None, fps=30, extra=()):
    """src played forwards then backwards, so a 6 s clip runs as long as needed without a visible cut"""
    b = TMP / f'pp_{Path(src).stem}.mp4'
    if not b.exists():
        q = TMP / f'pp_{Path(src).stem}_{os.getpid()}_{np.random.randint(1e9)}.mp4'
        ff('-i', src, '-filter_complex', f'[0:v]fps={fps},split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1[v]', '-map', '[v]', '-an', '-crf', 14, '-pix_fmt', 'yuv420p', q); q.rename(b)
    a = ['-i', audio] if audio else []
    ff('-stream_loop', -1, '-i', b, *a, '-t', dur, '-vf', vf, *extra, '-map', '0:v', *(['-map', '1:a', '-c:a', 'aac', '-b:a', '160k'] if audio else []), '-c:v', 'libx264', '-crf', 19, '-pix_fmt', 'yuv420p', '-r', fps, out)
def frames(out, w, h, dur, draw, fps=30, audio=None):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
        *(['-i', str(audio)] if audio else []), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', *(['-c:a', 'aac', '-b:a', '160k', '-shortest'] if audio else []), str(out)], stdin=subprocess.PIPE)
    for i in range(int(round(dur*fps))): p.stdin.write(draw(i/fps).tobytes())
    p.stdin.close(); assert p.wait() == 0
def pil2cv(im): return cv2.cvtColor(np.array(im.convert('RGB')), cv2.COLOR_RGB2BGR)
def photo(src, w, h, out):
    im = Image.open(src).convert('RGB'); r = max(w/im.width, h/im.height); im = im.resize((round(im.width*r), round(im.height*r)), Image.LANCZOS)
    im.crop(((im.width-w)//2, (im.height-h)//2, (im.width-w)//2+w, (im.height-h)//2+h)).save(out, quality=90)
V = 'scale=540:960'
PAIR = 1280, 720
def two_shot(dur, out, audio, vf=''):
    """a 16:9 podcast frame: man on the left, woman on the right"""
    for s in (MAN, WOMAN): loop(s, 1, V, TMP/f'w_{out.parent.name}_{Path(s).stem}.mp4') if not (TMP/f'pp_{Path(s).stem}.mp4').exists() else None
    ff('-stream_loop', -1, '-i', TMP/f'pp_{MAN.stem}.mp4', '-stream_loop', -1, '-i', TMP/f'pp_{WOMAN.stem}.mp4', '-i', audio, '-t', dur, '-filter_complex',
       f'[0:v]crop=540:608:0:60,scale=640:720[a];[1:v]crop=540:608:0:100,scale=640:720[b];[a][b]hstack{vf}[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-crf', 19, '-pix_fmt', 'yuv420p', '-r', 30, '-c:a', 'aac', '-b:a', '160k', out)

# ---------------------------------------------------------------- the tasks
def t01():
    a, w = speech([('Here is the biggest mistake new founders make.', .4), ('They build for six months before, uh, wait, let me start that again.', .8),
                   ('They build for six months before talking to a single customer.', .4), ('Talk to ten customers first. Then write the code.', .5)], voice='Daniel')
    o = d('01-talking-head-retake'); wr(TMP/'01.wav', a); loop(BIZ, len(a)/SR, V, o/'take.mp4', TMP/'01.wav')
    truth(o.name, phrases=w, cut=[w[1]['s'], w[2]['s']], dur=len(a)/SR)
def t02():
    a, w = speech([('I moved to Lisbon with one suitcase.', 2.2), ('The first week was honestly terrible.', 1.7), ('Then I found a tiny bakery on my street.', 2.6),
                   ('The owner taught me one new word every morning.', 1.9), ('A year later, this place feels like home.', .5)])
    o = d('02-vlog-tighten-pauses'); wr(TMP/'02.wav', a); n = len(a)/SR
    on = '+'.join(f'between(t,{p["s"]:.3f},{p["e"]:.3f})' for p in w)   # a red light in the corner while she speaks: shows if picture and sound stay together
    loop(WOMAN, n, f"{V},drawbox=x=490:y=20:w=30:h=30:c=gray:t=fill,drawbox=x=490:y=20:w=30:h=30:c=red:t=fill:enable='{on}'", o/'vlog.mp4', TMP/'02.wav')
    truth(o.name, phrases=w, dur=n, speech=sum(p['e']-p['s'] for p in w))
def t03():
    a, w = speech([('Nobody feels ready the first time.', .5), ('Start before the plan is perfect.', .5), ('Small steps beat big promises.', .5), ('Show up again tomorrow.', .5)], voice='Daniel', lead=1.0)
    o = d('03-social-captions'); wr(TMP/'03.wav', a); loop(MAN, len(a)/SR, V, o/'coach.mp4', TMP/'03.wav'); truth(o.name, phrases=w, dur=len(a)/SR)
def t04():
    a, w = speech([('So how should a freelancer set a price?', .6, 'Daniel'), ('Charge for the result, not for your hours.', .35), ('If you save a client ten thousand dollars, two thousand is a bargain.', .7), ('That is a great way to look at it. Let us take a short break.', .5, 'Daniel')])
    o = d('04-podcast-to-short'); wr(TMP/'04.wav', a); two_shot(len(a)/SR, o/'podcast.mp4', TMP/'04.wav'); truth(o.name, phrases=w, keep=[w[1]['s'], w[2]['e']], dur=len(a)/SR)
def t05():
    a, w = speech([('We measured the same river for twelve years.', .5), ('What surprised us was how quickly it recovered.', .5), ('Nature does not need much. It needs a chance.', .6)], voice='Daniel')
    o = d('05-interview-lower-third'); wr(TMP/'05.wav', a); loop(BIZ, len(a)/SR, V, o/'interview.mp4', TMP/'05.wav'); truth(o.name, phrases=w, dur=len(a)/SR)
def t06():
    o = d('06-product-ad')
    for i, (bg, c) in enumerate([((244, 211, 196), (196, 92, 60)), ((203, 226, 214), (54, 112, 88)), ((214, 214, 240), (76, 74, 150))], 1):
        im = Image.new('RGB', (1080, 1080), bg); g = ImageDraw.Draw(im)
        g.ellipse((240, 860, 840, 960), fill=tuple(int(v*.86) for v in bg))
        x = 400 + (i-2)*60; g.rounded_rectangle((x, 380, x+280, 910), 46, fill=c); g.rounded_rectangle((x+90, 250, x+190, 390), 14, fill=(40, 40, 44)); g.rounded_rectangle((x+30, 560, x+250, 760), 12, fill=(250, 248, 244))
        g.rectangle((x+24, 410, x+44, 880), fill=tuple(min(255, int(v*1.35)) for v in c)); g.ellipse((x+105, 600, x+175, 670), fill=c)
        im.save(o/f'product-{i}.png')
    wr(TMP/'06.wav', music(20, 104)); ff('-i', TMP/'06.wav', '-b:a', '160k', o/'music.m4a'); truth(o.name, dur=12)
def t07():
    o = d('07-recipe-steps'); wr(TMP/'07.wav', music(15.7, 84, .15)); ff('-i', COFFEE, '-i', TMP/'07.wav', '-t', 15.5, '-map', '0:v', '-map', '1:a', '-vf', 'scale=540:960,fps=30', '-crf', 19, '-pix_fmt', 'yuv420p', '-c:a', 'aac', o/'pour-over.mp4'); truth(o.name, dur=15.5)
def t08():
    ev, n = [8.0, 21.0, 33.0], 40; a = music(n, 90, .05, beat=False); rng = np.random.default_rng(2)
    for e in ev: k = np.arange(int(.7*SR))/SR; s = int(e*SR); a[s:s+len(k)] += (rng.normal(0, .5, len(k))*np.exp(-k*6)).astype(np.float32)
    o = d('08-gaming-highlights'); wr(TMP/'08.wav', a); stars = rng.random((60, 2))
    def draw(t):
        im = Image.new('RGB', (1280, 720), (18, 14, 38)); g = ImageDraw.Draw(im)
        for x, y in stars: X = ((x - t*.05) % 1)*1280; g.rectangle((X, y*600, X+3, y*600+3), fill=(120, 110, 190))
        for i in range(12): X = (i*140 - t*220) % 1680 - 200; g.rectangle((X, 600, X+120, 720), fill=(52, 40, 110))
        py = 480 - abs(np.sin(t*2.2))*160; g.rounded_rectangle((300, py, 370, py+90), 12, fill=(80, 220, 190))
        ex = 900 + np.sin(t*1.3)*120; hit = next((e for e in ev if 0 <= t-e < .7), None)
        if hit is None: g.ellipse((ex, 380, ex+110, 490), fill=(230, 80, 90))
        else:
            r = (t-hit)*700+80; g.ellipse((950-r, 430-r, 950+r, 430+r), fill=(255, 226, 120)); g.text((840, 200), '+100', font=font(110), fill=(255, 255, 255))
        g.text((40, 30), f'SCORE {100*sum(t >= e for e in ev)}', font=font(44), fill=(255, 255, 255)); g.text((1080, 30), f'T{t:04.1f}', font=font(44), fill=(255, 255, 255))
        return pil2cv(im)
    frames(o/'gameplay.mp4', 1280, 720, n, draw, audio=TMP/'08.wav'); truth(o.name, events=ev, dur=n)
def t09():
    o = d('09-music-video-beat-cuts'); bpm = 110
    for s, n in ((WOMAN, 'a'), (MAN, 'b'), (BIZ, 'c'), (COFFEE, 'd')): loop(s, 6, V, o/f'clip-{n}.mp4')
    n = 6*4*60/bpm; x = music(n, bpm, .5); wr(TMP/'09.wav', x); ff('-i', TMP/'09.wav', '-b:a', '192k', o/'track.m4a'); truth(o.name, bpm=bpm, bars=[round(i*240/bpm, 3) for i in range(1, 6)], dur=n)
def t10():
    o = d('10-travel-montage')
    for s, n in ((FIELD, 'day'), (DUSK, 'dusk'), (NIGHT, 'night')): photo(s, 1920, 1080, o/f'{n}.jpg')
    wr(TMP/'10.wav', music(25, 80, .3, beat=False)); ff('-i', TMP/'10.wav', '-b:a', '160k', o/'music.m4a'); truth(o.name, dur=12)
def ui(t, click=5.0):
    im = Image.new('RGB', (1280, 720), (244, 245, 248)); g = ImageDraw.Draw(im); T = lambda x, y, s, z, c=(40, 44, 56): g.text((x, y), s, font=font(z), fill=c)
    g.rectangle((0, 0, 1280, 56), fill=(255, 255, 255)); T(24, 16, 'Ledger', 22); g.rectangle((0, 56, 220, 720), fill=(34, 38, 52))
    for i, s in enumerate(('Overview', 'Invoices', 'Clients', 'Reports')): T(28, 90+i*46, s, 17, (220, 224, 236))
    T(260, 90, 'Invoices', 30)
    for i in range(7): y = 160+i*64; g.rounded_rectangle((260, y, 1240, y+52), 8, fill=(255, 255, 255)); T(284, y+17, f'INV-10{i+21}', 16); T(560, y+17, ('Acme Co', 'Birch Ltd', 'Cobalt', 'Dune Labs', 'Elm Street', 'Fable', 'Grove')[i], 16); T(1120, y+17, f'${(i*37+12)*10}', 16)
    on = t >= click; g.rounded_rectangle((1110, 84, 1240, 126), 8, fill=(24, 120, 80) if on else (52, 92, 246)); T(1138, 95, 'Export', 19, (255, 255, 255))
    if on and t > click+.4: g.rounded_rectangle((930, 640, 1240, 696), 10, fill=(30, 34, 46)); T(955, 657, 'invoices.csv saved', 18, (255, 255, 255))
    k = np.clip((t-2)/2.6, 0, 1); k = k*k*(3-2*k); x, y = 500+(1180-500)*k, 560+(112-560)*k
    g.polygon([(x, y), (x, y+26), (x+7, y+20), (x+13, y+31), (x+18, y+28), (x+12, y+18), (x+20, y+17)], fill=(0, 0, 0), outline=(255, 255, 255)); return pil2cv(im)
def t11():
    o = d('11-screen-tutorial-zoom'); frames(o/'screen.mp4', 1280, 720, 12, ui); truth(o.name, dur=12, button=[1175/1280, 105/720])
def t12():
    o = d('12-documentary-ducking')
    a, w = speech([('Every winter, the river freezes from the edges in.', 2.2), ('For twelve weeks, nothing seems to move.', 2.2), ('But under the ice, the water never stops.', .3)], lead=.1, voice='Moira')
    wr(o/'voiceover.wav', a); wr(TMP/'12.wav', music(40, 70, .35, pilot=True, beat=False)); ff('-i', TMP/'12.wav', '-c:a', 'aac', '-b:a', '256k', '-cutoff', 20000, o/'music.m4a')
    for s, n in ((FIELD, 1), (DUSK, 2), (NIGHT, 3)): photo(s, 1920, 1080, o/f'river-{n}.jpg')
    truth(o.name, phrases=w, vo=len(a)/SR)
def t13(): d('13-explainer-bar-chart'); (OUT/'13-explainer-bar-chart/data.csv').write_text('month,active_users\nJan,12000\nFeb,19000\nMar,31000\nApr,54000\n'); truth('13-explainer-bar-chart', dur=8)
def t14():
    o = d('14-kinetic-typography'); a, w = speech([('Simple is hard.', .5), ('Hard is worth it.', .6), ('So start small.', .4), ('And keep going.', .6)], voice='Daniel', rate=160); wr(o/'quote.wav', a); truth(o.name, phrases=w, dur=len(a)/SR)
def t15():
    o = d('15-logo-sting'); im = Image.new('RGBA', (900, 300), (0, 0, 0, 0)); g = ImageDraw.Draw(im); g.polygon([(20, 250), (130, 40), (240, 250), (130, 190)], fill=(255, 107, 53, 255)); g.text((280, 105), 'NORTHWIND', font=font(92), fill=(255, 255, 255, 255)); im.save(o/'logo.png'); truth(o.name, dur=4, aspect=[20, 40, 240, 250])
def t16():
    a, w = speech([('The council voted eight to one last night.', .4), ('Work on the new park starts in March.', .4), ('Neighbours have waited nine years for this.', .5)], voice='Karen'); o = d('16-news-package'); wr(TMP/'16.wav', a); two_shot(len(a)/SR, o/'report.mp4', TMP/'16.wav'); truth(o.name, phrases=w, dur=len(a)/SR)
def pitch(t):
    im = Image.new('RGB', (1280, 720), (38, 120, 62)); g = ImageDraw.Draw(im)
    for i in range(0, 1280, 160): g.rectangle((i, 0, i+80, 720), fill=(44, 132, 70))
    g.rectangle((1130, 220, 1260, 500), outline=(255, 255, 255), width=8); k = np.clip((t-5)/1.5, 0, 1); bx, by = 200+t*60 if t < 5 else 500+k*690, 420+np.sin(t*5)*30 if t < 5 else 420-np.sin(k*np.pi)*200-k*60
    for j in range(4): px, py = 220+j*190+np.sin(t+j)*50, 260+j*70; g.ellipse((px, py, px+46, py+46), fill=(230, 60, 60) if j % 2 else (60, 90, 230))
    g.ellipse((bx-20, by-20, bx+20, by+20), fill=(255, 255, 255))
    if t > 6.5: g.text((480, 70), 'GOAL!', font=font(120), fill=(255, 235, 90))
    g.rectangle((30, 620, 250, 700), fill=(10, 10, 14)); g.text((50, 630), f'{t:04.1f}', font=font(60), fill=(255, 255, 255)); return pil2cv(im)
def t17():
    a = music(10, 90, .02, beat=False); rng = np.random.default_rng(3); a += rng.normal(0, .02, len(a)).astype(np.float32); s = int(6.5*SR); a[s:] += (rng.normal(0, .12, len(a)-s)*np.minimum(1, np.arange(len(a)-s)/SR*4)).astype(np.float32)
    o = d('17-sports-replay'); wr(TMP/'17.wav', a); frames(o/'match.mp4', 1280, 720, 10, pitch, audio=TMP/'17.wav'); truth(o.name, dur=10, moment=[5, 7])
def t18():
    a, w = speech([('We said yes before the question was finished.', .6), ('It rained the whole day, and nobody cared.', .7)], voice='Moira'); o = d('18-cinematic-grade'); wr(TMP/'18.wav', a); n = len(a)/SR; two_shot(n, TMP/'18-clean.mp4', TMP/'18.wav')
    ff('-i', TMP/'18-clean.mp4', '-vf', 'lutrgb=r=val*0.42+14:g=val*0.48+16:b=val*0.62+26', '-crf', 17, '-pix_fmt', 'yuv420p', '-c:a', 'copy', o/'flat.mp4'); (HERE/'ref').mkdir(exist_ok=True); shutil.copy(TMP/'18-clean.mp4', HERE/'ref/18-clean.mp4'); truth(o.name, phrases=w, dur=n)
def t19():
    a, w = speech([('Welcome back to the garden show.', 1.1), ('Today we plant tomatoes, the easy way.', 1.1), ('You need one pot, good soil, and patience.', .8)], lead=1.0); t = np.arange(len(a))/SR; rng = np.random.default_rng(4)
    x = a*.16 + (.02*np.sin(2*np.pi*60*t)+.012*np.sin(2*np.pi*120*t)+.008*np.sin(2*np.pi*180*t)+rng.normal(0, .006, len(a))).astype(np.float32)
    o = d('19-audio-cleanup'); wr(TMP/'19.wav', x); loop(WOMAN, len(a)/SR, V, o/'garden.mp4', TMP/'19.wav'); truth(o.name, phrases=w, dur=len(a)/SR)
def t20():
    a, w = speech([('Okay, watch this next jump.', .8), ('No way. He actually made it!', .8), ('That is the best run I have seen all year.', .6)]); n = len(a)/SR; o = d('20-reaction-pip'); wr(TMP/'20.wav', a); loop(WOMAN, n, V, o/'webcam.mp4', TMP/'20.wav')
    wr(TMP/'20g.wav', music(n+.1, 128, .4, pilot=True)); g = OUT/'08-gaming-highlights/gameplay.mp4'
    while not (TMP/'08.done').exists(): import time; time.sleep(.3)
    ff('-ss', 5, '-i', g, '-i', TMP/'20g.wav', '-t', n, '-map', '0:v', '-map', '1:a', '-crf', 19, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-cutoff', 20000, o/'game.mp4'); truth(o.name, phrases=w, dur=n)
def t21():
    o = d('21-before-after-wipe'); wr(TMP/'21.wav', np.zeros(8*SR, np.float32)); two_shot(8, TMP/'21-after.mp4', TMP/'21.wav'); ff('-i', TMP/'21-after.mp4', '-an', '-crf', 18, o/'after.mp4'); ff('-i', TMP/'21-after.mp4', '-an', '-vf', 'hue=s=0.05,eq=contrast=0.75:brightness=-0.12', '-crf', 18, '-pix_fmt', 'yuv420p', o/'before.mp4'); truth(o.name, dur=8)
def t22():
    a, w = speech([('Good morning from the mountains.', .5), ('Expect clear skies and a light breeze.', .5), ('Bring a jacket for the evening.', .6)]); n = len(a)/SR; o = d('22-green-screen'); wr(TMP/'22.wav', a)
    m = TMP/'22-matte.mov'
    if not m.exists(): subprocess.run(['hyperframes', 'remove-background', str(WOMAN), '-o', str(m)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ff('-i', m, '-filter_complex', '[0:v]fps=30,format=yuva444p,split[a][b];[b]reverse[r];[a][r]concat=n=2:v=1,format=rgba,split[c][k];color=0x00B140:s=540x960:r=30[g];[g][c]overlay=shortest=1,format=yuv444p[v];[k]alphaextract,format=gray[ka]', '-map', '[v]', '-crf', 12, TMP/'22-g.mp4', '-map', '[ka]', '-crf', 12, TMP/'22-k.mp4')
    ff('-stream_loop', -1, '-i', TMP/'22-g.mp4', '-i', TMP/'22.wav', '-t', n, '-map', '0:v', '-map', '1:a', '-crf', 16, '-pix_fmt', 'yuv420p', '-c:a', 'aac', o/'presenter.mp4'); (HERE/'ref').mkdir(exist_ok=True); ff('-stream_loop', -1, '-i', TMP/'22-k.mp4', '-t', n, '-crf', 16, '-pix_fmt', 'yuv420p', HERE/'ref/22-matte.mp4')
    photo(FIELD, 1080, 1920, o/'mountains.jpg'); truth(o.name, phrases=w, dur=n)
def t23():
    o = d('23-privacy-blur'); bg = cv2.resize(cv2.imread(str(OUT/'10-travel-montage/dusk.jpg')) if (OUT/'10-travel-montage/dusk.jpg').exists() else pil2cv(Image.open(DUSK).convert('RGB')), (1280, 720)); n = 8
    def pos(t): return 60+t*105, 330+np.sin(t*1.7)*24, 1+.05*t
    def draw(t):
        im = Image.fromarray(cv2.cvtColor(bg, cv2.COLOR_BGR2RGB)); g = ImageDraw.Draw(im); g.rectangle((0, 560, 1280, 720), fill=(58, 58, 64)); x, y, s = pos(t); R = lambda a, b, c, e: (x+a*s, y+b*s, x+c*s, y+e*s)
        g.rounded_rectangle(R(40, 0, 280, 120), 40*s, fill=(170, 40, 44)); g.rounded_rectangle(R(66, 18, 254, 90), 18*s, fill=(150, 190, 210)); g.rounded_rectangle(R(0, 90, 320, 230), 26*s, fill=(196, 48, 52)); g.ellipse(R(20, 120, 66, 160), fill=(255, 226, 160)); g.ellipse(R(254, 120, 300, 160), fill=(255, 226, 160)); g.rectangle(R(20, 225, 70, 262), fill=(20, 20, 22)); g.rectangle(R(250, 225, 300, 262), fill=(20, 20, 22))
        g.rounded_rectangle(R(85, 168, 235, 212), 5*s, fill=(250, 250, 246)); g.text((x+97*s, y+174*s), 'KXR 4829', font=font(int(27*s)), fill=(20, 24, 60)); g.text((900, 60), 'MAIN STREET', font=font(40), fill=(255, 255, 255)); return pil2cv(im)
    frames(o/'street.mp4', 1280, 720, n, draw); truth(o.name, dur=n, plate=[[round(t/10, 1), *[round(v, 1) for v in (pos(t/10)[0]+85*pos(t/10)[2], pos(t/10)[1]+168*pos(t/10)[2], pos(t/10)[0]+235*pos(t/10)[2], pos(t/10)[1]+212*pos(t/10)[2])]] for t in range(0, n*10)])
def t24():
    a, w = speech([('The best ideas arrive on a walk.', 1.2), ('Your desk is where you write them down.', 1.2), ('So leave the phone, and go outside.', .8)], voice='Moira'); o = d('24-audiogram'); wr(TMP/'24.wav', a); ff('-i', TMP/'24.wav', '-b:a', '160k', o/'clip.m4a')
    im = Image.new('RGB', (800, 800), (28, 52, 78)); g = ImageDraw.Draw(im); g.ellipse((150, 150, 650, 650), fill=(240, 176, 72)); g.ellipse((260, 260, 540, 540), fill=(28, 52, 78)); im.save(o/'cover.png'); truth(o.name, phrases=w, dur=len(a)/SR)

if __name__ == '__main__':
    TMP.mkdir(parents=True, exist_ok=True)
    for s in (WOMAN, MAN, BIZ, COFFEE): loop(s, .1, V, TMP/'x.mp4')
    todo = sys.argv[1:] or [f'{i:02d}' for i in range(1, 25)]
    if '08' not in todo: (TMP/'08.done').touch()
    def one(k):
        try: globals()[f't{k}'](); (TMP/f'{k}.done').touch(); return k, 'ok'
        except Exception as e: (TMP/f'{k}.done').touch(); return k, repr(e)[:300]
    with ThreadPoolExecutor(6) as ex:
        bad = [r for r in ex.map(one, sorted(todo, key=lambda k: k in ('08', '20', '23') and -1 or 0)) if r[1] != 'ok']
    print('built', len(todo)-len(bad), 'tasks', bad or ''); sys.exit(bool(bad))
