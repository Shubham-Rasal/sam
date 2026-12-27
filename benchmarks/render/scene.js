/** Draws a film at time t. The same file runs inside HyperFrames and Remotion, so both paint the same DOM. */
export const CSS = `
.stage{position:absolute;inset:0;overflow:hidden;background:#07070c;color:#fff;font-family:BenchSans,sans-serif}
.stage *{box-sizing:border-box}
.vw{position:absolute;overflow:hidden;will-change:transform}
.vw video,.vw img{width:100%;height:100%;object-fit:cover;display:block}
.over{position:absolute;inset:0}
.p{position:absolute;left:0;top:0;border-radius:50%}
.blob{position:absolute;width:900px;height:900px;border-radius:50%;filter:blur(90px);mix-blend-mode:screen}
.big{position:absolute;left:0;right:0;top:390px;text-align:center;font-size:190px;font-weight:800;letter-spacing:-8px;white-space:pre}
.big span{display:inline-block}
.ring{position:absolute;left:960px;top:560px;transform-style:preserve-3d}
.card{position:absolute;left:-150px;top:-100px;width:300px;height:200px;border-radius:26px;background:linear-gradient(140deg,#ffffff38,#ffffff0a);border:2px solid #ffffff55;box-shadow:0 30px 80px #000a;font-size:64px;font-weight:700;padding:26px}
.cap{position:absolute;left:0;right:0;bottom:110px;text-align:center;font-size:74px;font-weight:800;letter-spacing:-1px}
.cap span{display:inline-block;margin:0 10px;padding:4px 16px;border-radius:16px;text-shadow:0 6px 22px #000c}
.l3{position:absolute;left:90px;top:90px;padding:20px 34px;border-radius:20px;background:#0b0f1ad9;font-size:38px;font-weight:700}
.vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 45%,#000c 100%)}
.grain{position:absolute;inset:-200px;opacity:.16;mix-blend-mode:overlay;background-size:256px 256px}
.ttl{position:absolute;left:110px;bottom:120px;font-size:150px;font-weight:800;letter-spacing:-6px;mix-blend-mode:difference;white-space:pre}
`;

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ramp = (t, a, b) => clamp((t - a) / (b - a));
const out = (x) => 1 - (1 - x) ** 4;
const io = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const el = (parent, cls, text) => {
  const e = document.createElement('div');
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
};
const letters = (parent, text) => [...text].map((c) => {
  const s = document.createElement('span');
  s.textContent = c === ' ' ? '\u00a0' : c;
  parent.appendChild(s);
  return s;
});

/** Grain is a small tile made once, moved every frame. */
function grainTile() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const d = g.createImageData(256, 256);
  const r = rng(7);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = r() * 255; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return `url(${c.toDataURL()})`;
}

const SCENES = {
  plain: () => () => {},

  launch(film, over) {
    const r = rng(42);
    const blobs = ['#5b2cff', '#ff2c7d', '#00b3ff'].map((c) => {
      const e = el(over, 'blob');
      e.style.background = c;
      return e;
    });
    const parts = Array.from({ length: 260 }, () => {
      const e = el(over, 'p');
      const size = 4 + r() * 14;
      Object.assign(e.style, { width: `${size}px`, height: `${size}px`, background: `hsl(${200 + r() * 140} 95% 70%)`, boxShadow: `0 0 ${size * 2}px hsl(${200 + r() * 140} 95% 60%)` });
      return { e, x: r() * 2 - 1, y: r() * 2 - 1, z: r(), v: 0.05 + r() * 0.12 };
    });
    const ring = el(over, 'ring');
    const cards = Array.from({ length: 14 }, (_, i) => el(ring, 'card', `${i + 1}`));
    const lines = ['Hard to draw', 'Every frame', 'Six hundred', 'times over'].map((text) => { const e = el(over, 'big'); return { e, ls: letters(e, text) }; });
    return (t) => {
      blobs.forEach((b, i) => (b.style.transform = `translate(${500 + 620 * Math.sin(t * 0.7 + i * 2.1)}px,${90 + 330 * Math.cos(t * 0.6 + i * 1.7)}px) scale(${1 + 0.25 * Math.sin(t + i)})`));
      for (const p of parts) {
        const z = (((p.z - t * p.v) % 1) + 1) % 1 + 0.08;
        const k = 1 / z;
        p.e.style.transform = `translate(${960 + p.x * 620 * k}px,${540 + p.y * 360 * k}px) scale(${Math.min(5, k * 0.6)})`;
        p.e.style.opacity = clamp((1.08 - z) * 1.6);
      }
      const spin = t * 34;
      const grow = out(ramp(t, 0.3, 2));
      ring.style.transform = `perspective(1500px) translateZ(${-900 + 250 * Math.sin(t * 0.5)}px) rotateX(${-14 + 8 * Math.sin(t * 0.8)}deg) rotateY(${spin}deg)`;
      cards.forEach((c, i) => (c.style.transform = `rotateY(${(i * 360) / cards.length}deg) translateZ(${820 * grow}px) rotateZ(${6 * Math.sin(t * 2 + i)}deg)`));
      lines.forEach(({ e, ls }, i) => {
        const a = i * 5;
        e.style.opacity = t >= a && t < a + 5 ? 1 : 0;
        ls.forEach((s, j) => {
          const inn = out(ramp(t, a + j * 0.05, a + 0.8 + j * 0.05));
          const off = io(ramp(t, a + 4.2 + j * 0.03, a + 4.8 + j * 0.03));
          s.style.transform = `translateY(${(1 - inn) * 160 - off * 160}px) rotate(${(1 - inn) * 18}deg)`;
          s.style.opacity = inn * (1 - off);
          s.style.filter = `blur(${((1 - inn) * 24 + off * 24).toFixed(2)}px)`;
        });
      });
    };
  },

  talk(film, over) {
    const l3 = el(over, 'l3', 'Reid Wiseman  /  Artemis II');
    const caps = film.groups.map((g) => { const e = el(over, 'cap'); return { ...g, e, ls: g.words.map((w) => { const s = document.createElement('span'); s.textContent = w.w; e.appendChild(s); return s; }) }; });
    return (t) => {
      const k = out(ramp(t, 0.5, 1.2)) * (1 - io(ramp(t, 6, 6.6)));
      l3.style.transform = `translateX(${(k - 1) * 900}px)`;
      for (const c of caps) {
        const on = t >= c.start && t < c.end;
        c.e.style.opacity = on ? 1 : 0;
        if (!on) continue;
        c.words.forEach((w, i) => {
          const now = t >= w.s && t < (c.words[i + 1]?.s ?? c.end);
          c.ls[i].style.background = now ? '#ffd60a' : 'transparent';
          c.ls[i].style.color = now ? '#101010' : '#fff';
          c.ls[i].style.transform = `scale(${now ? 1 + 0.12 * Math.sin(Math.PI * ramp(t, w.s, w.s + 0.25)) : 1})`;
        });
      }
    };
  },

  grade4k(film, over, wraps) {
    el(over, 'vig');
    const grain = el(over, 'grain');
    grain.style.backgroundImage = grainTile();
    const titles = ['Four K', 'Graded', 'Stacked', 'Finished'].map((x) => { const e = el(over, 'ttl'); return { e, ls: letters(e, x) }; });
    wraps.forEach((w, i) => { if (film.videos[i].role === 'pip') Object.assign(w.style, { left: '1080px', top: '180px', width: '720px', height: '405px', borderRadius: '34px', boxShadow: '0 50px 120px #000c' }); });
    return (t) => {
      film.videos.forEach((v, i) => {
        const k = t - v.start;
        const s = wraps[i].style;
        if (v.role === 'shot') {
          s.opacity = i ? ramp(k, 0, 0.5) : 1;
          s.filter = `contrast(1.45) saturate(1.8) brightness(${(0.86 + 0.04 * Math.sin(t)).toFixed(3)}) sepia(.12)`;
          s.transform = `scale(${1.04 + 0.03 * k}) rotate(${0.4 * Math.sin(k)}deg)`;
        } else {
          const a = out(ramp(k, 0, 0.8)) * (1 - io(ramp(k, 3.3, 3.95)));
          s.opacity = a;
          s.filter = 'contrast(1.4) saturate(1.5)';
          s.transform = `perspective(1400px) translateY(${(1 - a) * 300}px) rotateY(${-26 + 12 * k}deg) rotateX(${8 - 3 * k}deg)`;
        }
      });
      const n = Math.round(t * 30);
      grain.style.transform = `translate(${(n * 73) % 190}px,${(n * 131) % 190}px)`;
      titles.forEach(({ e, ls }, i) => {
        const a = i * 4.5 + 0.4;
        e.style.opacity = t >= a && t < a + 4.1 ? 1 : 0;
        ls.forEach((x, j) => (x.style.cssText = `display:inline-block;transform:translateY(${(1 - out(ramp(t, a + j * 0.05, a + 0.7 + j * 0.05))) * 190}px)`));
      });
    };
  },

  wall(film, over, wraps, layer) {
    const g = 14;
    const w = (1920 - g * 5) / 4, h = (1080 - g * 5) / 4;
    wraps.forEach((x, i) => Object.assign(x.style, { left: `${g + (i % 4) * (w + g)}px`, top: `${g + Math.floor(i / 4) * (h + g)}px`, width: `${w}px`, height: `${h}px`, borderRadius: '18px' }));
    el(over, 'vig');
    return (t) => {
      const k = io(ramp(t, 1, 9));
      layer.style.transformOrigin = `${g + 1.5 * w + g}px ${g + 1.5 * h + g}px`;
      layer.style.transform = `perspective(2200px) scale(${(4.05 - 3.12 * k).toFixed(4)}) rotateX(${(16 * Math.sin(Math.PI * k)).toFixed(3)}deg) rotateY(${(-20 * Math.sin(Math.PI * k)).toFixed(3)}deg)`;
      wraps.forEach((x, i) => (x.style.filter = `grayscale(${(1 - ramp(t, 3 + (i % 5) * 0.5, 5 + (i % 5) * 0.5)).toFixed(3)}) contrast(1.1)`));
    };
  },
};

/** wraps: one element per film.videos entry, already holding its video. Returns draw(t). */
export function createScene(film, { over, layer, wraps }) {
  wraps.forEach((w, i) => {
    Object.assign(w.style, { left: '0', top: '0', width: '1920px', height: '1080px' });
    const z = film.videos[i].zoom;
    if (z && z !== 1) Object.assign(w.style, { transformOrigin: '50% 40%', transform: `scale(${z})` });
  });
  return SCENES[film.scene](film, over, wraps, layer);
}
