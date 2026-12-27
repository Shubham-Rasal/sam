"""Measurements the checks are built from. Nothing here asks a model for an opinion."""
import json, os, re, subprocess, tempfile, difflib, functools
from pathlib import Path
import numpy as np, cv2
np.seterr(all='ignore')   # Accelerate's matmul raises false alarms on macOS
EV = Path(__file__).resolve().parent.parent
MODEL = os.environ.get('EVAL_WHISPER', str(Path.home()/'.sam/models/ggml-large-v3-turbo-q5_0.bin'))
SR = 48000

_N = 'ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE THIRTEEN FOURTEEN FIFTEEN SIXTEEN SEVENTEEN EIGHTEEN NINETEEN'.split()
_T = 'x x TWENTY THIRTY FORTY FIFTY SIXTY SEVENTY EIGHTY NINETY'.split()
def spell(n): return _N[n] if n < 20 else (_T[n//10]+(' '+_N[n%10] if n % 10 else '')) if n < 100 else (_N[n//100]+' HUNDRED'+(' '+spell(n%100) if n % 100 else '')) if n < 1000 else spell(n//1000)+' THOUSAND'+(' '+spell(n%1000) if n % 1000 else '')
def heard(s):
    """spoken text, with numbers written out the way they are said"""
    s = re.sub(r'\$\s*([\d,]+)', r'\1 dollars', s); return ' '.join(norm(re.sub(r'\d[\d,]*', lambda m: ' '+spell(int(m[0].replace(',', '')))+' ' if int(m[0].replace(',', '') or 0) < 100000 else m[0], s)))
def norm(s): return re.sub(r'[^A-Z0-9 ]', '', s.upper().replace('-', ' ')).split()
def near(a, b): return a == b or (len(a) > 2 and len(b) > 2 and difflib.SequenceMatcher(None, a, b).ratio() >= .8)
def unglue(y, w):
    """OCR reads 'HARD is' as 'HARDIS': split a token that is made up entirely of wanted words"""
    if y in w: return [y]
    for x in w:
        if y.startswith(x) and len(y) > len(x) and (r := unglue(y[len(x):], w)): return [x]+r
    return None
def recall(want, got):
    w, g = norm(want), norm(got) if isinstance(got, str) else got; g = [z for y in g for z in (unglue(y, set(w)) or [y])]
    j = ''.join(g); return sum(any(near(x, y) for y in g) or len(x) > 2 and x in j for x in w) / max(1, len(w))   # `in j`: OCR sometimes runs two words together

class Video:
    def __init__(s, path):
        s.path = str(path)
        p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', s.path], capture_output=True, text=True).stdout or '{}')
        st = p.get('streams', []); v = next((x for x in st if x['codec_type'] == 'video' and not x.get('disposition', {}).get('attached_pic')), None)
        s.has_audio = any(x['codec_type'] == 'audio' for x in st); s.ok = bool(v)
        if not v: return
        s.codec, s.pix = v['codec_name'], v.get('pix_fmt'); s.w, s.h = v['width'], v['height']; n, dn = map(int, v['avg_frame_rate'].split('/')); s.fps = n/max(1, dn)
        s.dur = float(v.get('duration') or p['format']['duration']); s.adur = next((float(x.get('duration', 0)) for x in st if x['codec_type'] == 'audio'), 0)
    def frame(s, t, size=None):
        c = cv2.VideoCapture(s.path); n = c.get(cv2.CAP_PROP_FRAME_COUNT); c.set(cv2.CAP_PROP_POS_FRAMES, int(np.clip(round(t*s.fps), 0, max(0, n-2)))); ok, f = c.read(); c.release()
        if not ok: f = np.zeros((s.h, s.w, 3), np.uint8)
        return cv2.resize(f, size, interpolation=cv2.INTER_AREA) if size else f
    @functools.cached_property
    def small(s):
        """every frame, 96 px wide, colour"""
        c = cv2.VideoCapture(s.path); o = []; h = max(2, round(96*s.h/s.w))
        while True:
            ok, f = c.read()
            if not ok: break
            o.append(cv2.resize(f, (96, h), interpolation=cv2.INTER_AREA))
        return np.array(o).astype(np.float32)
    @functools.cached_property
    def diffs(s): return np.abs(np.diff(s.small, axis=0)).mean((1, 2, 3))
    def cuts(s, k=6):
        """hard cuts: frames that change far more than their neighbours"""
        d = s.diffs; o = []
        for i in range(len(d)):
            nb = np.r_[d[max(0, i-14):i], d[i+1:i+15]]; nb = nb[nb > .3]   # skip repeated frames, or 30 fps footage in a 60 fps render reads as all cuts
            if d[i] > k and d[i] > (3.0*np.median(nb)+2 if len(nb) else 0) and d[i] == d[max(0, i-3):i+4].max(): o.append(round((i+1)/s.fps, 3))
        return o
    def jumps(s, k=5):
        """one-frame leaps in an otherwise smooth move: far bigger than every frame around them, not the start of a move"""
        d = s.diffs; return [round((i+1)/s.fps, 3) for i in range(len(d)) if d[i] > k and d[i] > 2.5*np.sort(np.r_[d[max(0, i-6):i], d[i+1:i+7]])[-2]]
    def text(s, ts):
        """OCR at each time -> list of lists of {t,x,y,w,h}"""
        with tempfile.TemporaryDirectory() as td:
            ps = []
            for i, t in enumerate(ts):
                f = s.frame(t); m = max(f.shape[:2]); f = cv2.resize(f, None, fx=1280/m, fy=1280/m) if m < 1280 else f
                p = f'{td}/{i}.png'; cv2.imwrite(p, f); ps.append(p)
            r = subprocess.run([str(EV/'bin/ocr'), *ps], capture_output=True, text=True).stdout.splitlines()
        return [json.loads(x) for x in r]
    def said_on_screen(s, ts): return [' '.join(i['t'] for i in r) for r in s.text(ts)]
    @functools.cached_property
    def audio(s):
        if not s.has_audio: return np.zeros(1, np.float32)
        return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', s.path, '-map', '0:a:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
    def db(s, a, b):
        x = s.audio[int(max(0, a)*SR):int(b*SR)]; return 20*np.log10(np.sqrt((x**2).mean())+1e-7) if len(x) else -140
    def env(s, hop=.02):
        n = int(hop*SR); x = s.audio[:len(s.audio)//n*n].reshape(-1, n); return 20*np.log10(np.sqrt((x**2).mean(1))+1e-7) if len(x) else np.array([-140.])
    def gaps(s, below=25):
        """pauses inside the speech: [(start, end)], anything `below` dB under the loud parts"""
        e = s.env(); th = np.percentile(e, 95)-below; q = e < th; i = np.where(~q)[0]
        if not len(i): return [(0, s.dur)]
        o, st = [], None
        for k in range(i[0], i[-1]+1):
            if q[k] and st is None: st = k
            if not q[k] and st is not None: o.append((st*.02, k*.02)); st = None
        return o
    def band(s, a, b, lo, hi):
        x = s.audio[int(a*SR):int(b*SR)]
        if len(x) < 2048: return -140
        X = np.abs(np.fft.rfft(x*np.hanning(len(x))))/len(x); f = np.fft.rfftfreq(len(x), 1/SR); return 20*np.log10(np.sqrt((X[(f >= lo) & (f <= hi)]**2).sum())+1e-9)
    @functools.cached_property
    def words(s):
        """[{w,s,e}] from whisper.cpp"""
        if not s.has_audio: return []
        with tempfile.TemporaryDirectory() as td:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', s.path, '-map', '0:a:0', '-ac', '1', '-ar', '16000', f'{td}/a.wav'])
            subprocess.run(['whisper-cli', '-m', MODEL, '-l', 'en', '-t', '4', '-ml', '1', '-sow', '-oj', '-of', f'{td}/o', '-np', f'{td}/a.wav'], capture_output=True)
            try: j = json.loads(Path(f'{td}/o.json').read_text(errors='replace'))
            except Exception: return []
        return [dict(w=x['text'].strip(), s=x['offsets']['from']/1000, e=x['offsets']['to']/1000) for x in j['transcription'] if x['text'].strip()]
    @property
    def said(s): return heard(' '.join(w['w'] for w in s.words))
    def starts(s, wav):
        """when this recording starts in the video's sound: (seconds, how well it matches), by lining the two waveforms up"""
        from scipy.signal import correlate, resample_poly
        f = lambda x: resample_poly(x, 1, 12); a, b = f(s.audio), f(Video.sound(wav)); c = correlate(a, b, 'full', 'fft'); i = int(np.argmax(np.abs(c))); lag = i-(len(b)-1)
        x = a[max(0, lag):max(0, lag)+len(b)]; y = b[max(0, -lag):max(0, -lag)+len(x)]; x = x[:len(y)]; return lag*12/SR, float(abs(x@y)/(np.linalg.norm(x)*np.linalg.norm(y)+1e-9))
    @staticmethod
    def sound(p): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
    def loudness(s):
        r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', s.path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr.split('Summary:')[-1]
        g = lambda k: float((re.search(k+r':\s+(-?[\d.]+|-inf)', r) or [0, '-99'])[1].replace('-inf', '-99')); return g('I'), g('Peak')

def match(a, b):
    """how alike two pictures are, ignoring size: correlation of small blurred colour versions, 1 = same"""
    f = lambda x: cv2.GaussianBlur(cv2.resize(x, (48, 48), interpolation=cv2.INTER_AREA).astype(np.float32), (5, 5), 0).ravel()
    a, b = f(a), f(b); a, b = a-a.mean(), b-b.mean(); return float((a@b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-6))
def hist(a, b):
    """colour histogram similarity 0..1, which ignores framing"""
    h = lambda x: cv2.normalize(cv2.calcHist([cv2.cvtColor(x, cv2.COLOR_BGR2HSV)], [0, 1, 2], None, [12, 6, 6], [0, 180, 0, 256, 0, 256]), None, 1, 0, cv2.NORM_L1); return 1-cv2.compareHist(h(a), h(b), cv2.HISTCMP_BHATTACHARYYA)
def find(img, tpl, scales):
    """best place and scale of tpl in img -> (score, x, y, w, h) as fractions"""
    k = 480/max(img.shape[:2]); I = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); best = (-1, 0, 0, 0, 0); H, W = I.shape[:2]
    for sc in scales:
        w = int(W*sc); h = int(w*tpl.shape[0]/tpl.shape[1])
        if w < 12 or h < 12 or w > W or h > H: continue
        r = cv2.matchTemplate(I, cv2.resize(tpl, (w, h), interpolation=cv2.INTER_AREA), cv2.TM_CCOEFF_NORMED); _, m, _, p = cv2.minMaxLoc(r)
        if m > best[0]: best = (float(m), p[0]/W, p[1]/H, w/W, h/H)
    return best
def shows(img, photo):
    """does this frame show this photo, at any zoom or pan? keypoint matches kept by a geometric check"""
    g = lambda x: cv2.cvtColor(cv2.resize(x, (800, round(800*x.shape[0]/x.shape[1]))), cv2.COLOR_BGR2GRAY); o = cv2.SIFT_create(900); ka, da = o.detectAndCompute(g(img), None); kb, db = o.detectAndCompute(g(photo), None)
    if da is None or db is None or len(ka) < 8 or len(kb) < 8: return 0
    m = [p[0] for p in cv2.BFMatcher().knnMatch(da, db, k=2) if len(p) == 2 and p[0].distance < .72*p[1].distance]
    if len(m) < 8: return 0
    H, k = cv2.findHomography(np.float32([ka[x.queryIdx].pt for x in m]), np.float32([kb[x.trainIdx].pt for x in m]), cv2.RANSAC, 6); return int(k.sum()) if k is not None else 0
