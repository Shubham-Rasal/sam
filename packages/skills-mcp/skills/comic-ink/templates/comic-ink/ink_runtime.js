/* Comic-ink runtime: draws a film from window.INK_SPEC as a pure function of time, so every frame can be seeked. */
(function () {
  const S = window.INK_SPEC, C = S.colors, NS = 'http://www.w3.org/2000/svg', W = 1080, H = 1920;
  const FONT = { display: '"Luckiest Guy"', comic: '"Permanent Marker"', caption: '"Poppins"', tag: '"Courier Prime"', sticker: '"Inter"' };
  const WEIGHT = { display: 400, comic: 400, caption: 800, tag: 700, sticker: 560 };
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const el = (tag, attrs, parent, inner) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (inner != null) e.innerHTML = inner; if (parent) parent.appendChild(e); return e; };
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // ---------------------------------------------------------------- motion tokens
  const spring = (k, c) => { const w = Math.sqrt(k), z = c / (2 * w), d = w * Math.sqrt(1 - z * z); return (t) => (t <= 0 ? 0 : 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t))); };
  const pop = spring(260, 15), slap = spring(420, 20), slide = spring(220, 17);
  const outExpo = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(p)));
  const outCubic = (p) => 1 - Math.pow(1 - clamp(p), 3);
  const inBack = (p) => { p = clamp(p); return 2.70158 * p * p * p - 1.70158 * p * p; };
  const twos = (t) => Math.floor(t * 12 + 1e-3) / 12;
  const EASE = { pop, slap, slide, outExpo, outCubic, inBack, linear: (p) => clamp(p) };

  // ---------------------------------------------------------------- shapes that need measured text
  const ctx = document.createElement('canvas').getContext('2d');
  const width = (text, role, size) => { ctx.font = `${WEIGHT[role]} ${size}px ${FONT[role]}`; return ctx.measureText(text).width; };
  const torn = (w, h, seed, amp) => { // paper with a 3-5 px jagged edge
    const r = rng(seed), p = [], step = 15, j = () => (r() - 0.5) * 2 * amp;
    for (let x = -w / 2; x < w / 2; x += step) p.push([x, -h / 2 + j()]);
    for (let y = -h / 2; y < h / 2; y += step) p.push([w / 2 + j(), y]);
    for (let x = w / 2; x > -w / 2; x -= step) p.push([x, h / 2 + j()]);
    for (let y = h / 2; y > -h / 2; y -= step) p.push([-w / 2 + j(), y]);
    return 'M' + p.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
  };
  const textAttrs = (role, size) => `font-family='${FONT[role]}' font-weight="${WEIGHT[role]}" font-size="${size}" text-anchor="middle"`;

  let nodes = [], fields = [], caps = [], hooks = [], stage, boil, glitchG;

  function label(n, g) { // sticker or tag: paper (or an ellipse) cut to the words
    const role = n.role, tw = width(n.text, role, n.size) - (role === 'sticker' ? n.text.length : 0);
    const w = tw + n.size * (n.shape === 'ellipse' ? 1.05 : 0.5), h = n.size * (n.shape === 'ellipse' ? 1.55 : 1.22);
    const edge = role === 'tag' ? `stroke="${C.ink}" stroke-width="3.5" stroke-linejoin="round"` : '';
    const paper = n.shape === 'ellipse' ? `<ellipse rx="${w / 2}" ry="${h / 2}" fill="${n.fill}"/>` : `<path d="${torn(w, h, n.seed, role === 'tag' ? 3 : 4.5)}" fill="${n.fill}" ${edge}/>`;
    g.innerHTML = `${paper}<text ${textAttrs(role, n.size)} letter-spacing="${role === 'sticker' ? -1 : 0}" y="${n.size * (role === 'tag' ? 0.3 : 0.35)}" fill="${C.ink}">${esc(n.text)}</text>`;
  }

  function lettering(n, g) { // letters spring in one by one; every shadow sits under every face
    const r = rng(n.seed), track = n.font === 'display' ? 8 : 2;
    let size = n.size, adv = [...n.text].map((c) => width(c, n.font, size) + track), total = adv.reduce((a, b) => a + b, 0) - track;
    if (n.fit && total > n.fit) { const k = n.fit / total; size *= k; adv = adv.map((a) => a * k); total = n.fit; }
    const under = el('g', {}, g), over = el('g', {}, g), ow = Math.max(8, size * 0.075), steps = Math.max(2, Math.ceil(n.depth / 3));
    let x = -total / 2; n.letters = [];
    [...n.text].forEach((c, i) => {
      const cx = x + adv[i] / 2; x += adv[i];
      if (c === ' ') return;
      const a = `${textAttrs(n.font, size.toFixed(1))} y="${(size * 0.36).toFixed(1)}" stroke="${C.ink}" stroke-width="${(ow * 2).toFixed(1)}" stroke-linejoin="round" paint-order="stroke" data-layout-ignore`;
      let sh = '';
      for (let k = 1; k <= steps; k++) sh += `<text ${a} aria-hidden="true" transform="translate(${((n.depth * k) / steps).toFixed(1)} ${((n.depth * 1.15 * k) / steps).toFixed(1)})" fill="${C.ink}">${esc(c)}</text>`;
      const L = { x: cx, y: (r() - 0.5) * size * 0.07, rot: (r() - 0.5) * (n.font === 'display' ? 6 : 3), t: n.at + n.letters.length * n.stagger };
      L.a = el('g', {}, under, sh); L.b = el('g', {}, over, `<text ${a} fill="${n.fill}">${esc(c)}</text>`);
      n.letters.push(L);
    });
  }

  function gridPath(seed) { // ~74 px cells, hand-wobbly
    const r = rng(seed); let d = '';
    for (let v = -30; v < W + 60; v += 74) { d += `M${v} -40`; for (let y = 34; y <= H + 60; y += 74) d += `L${(v + (r() - 0.5) * 6).toFixed(1)} ${y}`; }
    for (let v = -30; v < H + 60; v += 74) { d += `M-40 ${v}`; for (let x = 34; x <= W + 60; x += 74) d += `L${x} ${(v + (r() - 0.5) * 6).toFixed(1)}`; }
    return d;
  }

  function texture() { // paper mottling and grain, drawn once from a seed
    const m = $('ink-mottle'), g = $('ink-grain'), r = rng(S.seed + 99);
    const mc = m.getContext('2d'), small = document.createElement('canvas'); mc.imageSmoothingQuality = 'high';
    mc.fillStyle = '#fff'; mc.fillRect(0, 0, m.width, m.height);
    [[14, 24, 0.75], [54, 96, 0.4]].forEach(([w, h, a]) => {
      small.width = w; small.height = h; const s = small.getContext('2d'), im = s.createImageData(w, h);
      for (let i = 0; i < w * h; i++) { const v = 140 + r() * 115; im.data.set([v, v, v, 255], i * 4); }
      s.putImageData(im, 0, 0); mc.globalAlpha = a; mc.drawImage(small, 0, 0, m.width, m.height);
    });
    const gc = g.getContext('2d'), im = gc.createImageData(g.width, g.height);
    for (let i = 0; i < g.width * g.height; i++) { const v = r() * 255; im.data.set([v, v, v, 255], i * 4); }
    gc.putImageData(im, 0, 0);
    const st = $('ink-static'); if (!st) return;
    const sc = st.getContext('2d'); sc.fillStyle = '#0a0a0a'; sc.fillRect(0, 0, st.width, st.height);
    for (let y = 0; y < st.height; y += 2) { // horizontal streaks of broken signal
      const n = r() < 0.25 ? 26 : 6;
      for (let i = 0; i < n; i++) { const v = 60 + r() * 190; sc.fillStyle = r() < 0.12 ? `rgba(80,${v | 0},60,.8)` : `rgba(${v | 0},${(v * 0.94) | 0},${(v * 0.92) | 0},${0.15 + r() * 0.7})`; sc.fillRect(r() * st.width, y, 4 + r() * 70, 2); }
    }
  }

  function build() {
    stage = $('ink-stage'); boil = $('ink-boil'); glitchG = $('ink-all');
    const defs = $('ink-defs');
    S.fields.forEach((f, i) => {
      const clip = el('clipPath', { id: `fc${i}` }, defs), rect = el('rect', { x: -40, y: -40, width: W + 80, height: H + 80 }, clip);
      const g = el('g', { 'clip-path': `url(#fc${i})` }, boil, `<rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="${f.fill}"/>` + (f.grid ? `<path d="${gridPath(S.seed + i)}" fill="none" stroke="${f.line}" stroke-width="3.5"/>` : ''));
      const edge = el('rect', { y: -40, width: 14, height: H + 80, fill: C.ink }, boil);
      fields.push({ ...f, g, rect, edge });
    });
    S.nodes.forEach((n) => {
      const g = el('g', { id: n.id }, n.layer === 'top' ? $('ink-top') : boil);
      if (n.type === 'svg') g.innerHTML = n.svg;
      if (n.type === 'label') label(n, g);
      if (n.type === 'lettering') lettering(n, g);
      if (n.type === 'draw') { // content revealed along a path
        const m = el('mask', { id: `m-${n.id}`, maskUnits: 'userSpaceOnUse', x: -1200, y: -2000, width: 3400, height: 5900 }, defs);
        n.path = el('path', { d: n.d, fill: 'none', stroke: '#fff', 'stroke-width': n.width, 'stroke-linecap': n.cap || 'round', 'stroke-linejoin': 'round' }, m);
        n.len = n.path.getTotalLength(); n.path.setAttribute('stroke-dasharray', `${n.len} ${n.len + 400}`);
        g.innerHTML = `<g mask="url(#m-${n.id})">${n.svg}</g>`;
      }
      nodes.push({ ...n, g });
    });
    S.captions.forEach((c) => {
      const role = 'caption', a = `${textAttrs(role, c.size)} letter-spacing="${-0.01 * c.size}" y="${c.size * 0.36}"`;
      const g = el('g', {}, $('ink-top'), `<text ${a} transform="translate(5 7)" aria-hidden="true" data-layout-ignore fill="${C.ink}" stroke="${C.ink}" stroke-width="5" stroke-linejoin="round">${esc(c.text)}</text><text ${a} fill="${c.fill}">${esc(c.text)}</text>`);
      const w = width(c.text, role, c.size); caps.push({ ...c, g, fit: Math.min(1, 940 / w) });
    });
    hooks = S.hooks.map((h) => new Function('t', 'K', h));
    texture();
  }

  const show = (n, on) => { if (n.shown !== on) { n.shown = on; n.g.style.display = on ? '' : 'none'; } };

  function place(n, T) {
    const t = n.twos ? twos(T) : T, dt = t - n.at;
    if (T < n.from - 1e-4 || T >= n.end - 1e-4) return show(n, false);
    show(n, true);
    let x = n.x, y = n.y, rot = n.rot, s = n.scale;
    // A pop drawn on its first frame would be nothing at all, so motion is read a frame ahead.
    const e = dt + (n.twos ? 1 / 12 : 1 / 24);
    if (n.enter === 'pop') s *= pop(e);
    if (n.enter === 'slap') { const p = slap(e); s *= 1.18 + (1 - 1.18) * p; rot += 5 * (1 - p); }
    if (n.enter === 'slide') y += n.travel * (1 - slide(e));
    if (n.enter === 'side') x += n.travel * (1 - slide(e));
    for (const m of n.moves || []) { // {at, d, ease, x, y, rot, s}: offsets added from then on
      if (t < m.at) continue;
      const p = ['pop', 'slap', 'slide'].includes(m.ease) ? EASE[m.ease](t - m.at) : EASE[m.ease || 'outCubic']((t - m.at) / (m.d || 0.4));
      x += (m.x || 0) * p; y += (m.y || 0) * p; rot += (m.rot || 0) * p; s *= 1 + ((m.s ?? 1) - 1) * p;
    }
    const L = n.loop || {};
    if (L.sway) rot += L.sway * Math.sin((t / (L.period || 2)) * 2 * Math.PI + (L.phase || 0));
    if (L.bob) y += L.bob * Math.sin((t / (L.period || 2)) * 2 * Math.PI + (L.phase || 0));
    if (L.spin) rot += L.spin * t;
    if (L.twinkle) { const p = (((t - n.at) / L.twinkle) % 1 + 1) % 1, u = clamp(p / 0.7); s *= Math.sin(u * Math.PI); rot += 90 * u; }
    if (n.exit && t >= n.exit_at) {
      const p = inBack((t - n.exit_at) / 0.35);
      if (n.exit === 'shrink') s *= 1 - p;
      if (n.exit === 'drop') { y += 1500 * p; rot += 14 * p; }
    }
    n.g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${Math.max(0, s).toFixed(4)})`);
    if (n.letters) for (const l of n.letters) {
      const q = pop(t - l.t + 1 / 12), tr = `translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${(l.rot + 18 * (1 - q)).toFixed(2)}) scale(${Math.max(0, q).toFixed(4)})`;
      l.a.setAttribute('transform', tr); l.b.setAttribute('transform', tr);
    }
    if (n.type === 'draw') n.path.setAttribute('stroke-dashoffset', (n.len * (1 - outCubic((e) / n.dur)) + 0.01).toFixed(1));
  }

  const K = { el: $, spring, pop, slap, slide, outExpo, outCubic, inBack, twos, rng, clamp, set: (id, tr) => $(id) && $(id).setAttribute('transform', tr) };
  let ready = false;
  function render(T) {
    if (!ready) return;
    const f = Math.floor(T * 24 + 1e-3), k = Math.floor(f / 2);
    boil.setAttribute('filter', `url(#boil${k % 4})`);
    fields.forEach((fd, i) => {
      const nx = fields[i + 1], on = T >= fd.at - 1e-4 && !(nx && T >= nx.at + (nx.wipe ? 0.45 : 0));
      fd.g.style.display = on ? '' : 'none';
      const p = fd.wipe ? outExpo((T - fd.at + 1 / 24) / 0.4) : 1, w = (W + 80) * p;
      fd.rect.setAttribute('width', w); fd.edge.setAttribute('x', w - 47); fd.edge.style.display = on && p < 1 ? '' : 'none';
    });
    nodes.forEach((n) => place(n, T));
    caps.forEach((c) => {
      const on = T >= c.at - 1e-4 && T < c.at + c.dur - 1e-4; c.g.style.display = on ? '' : 'none';
      if (on) { const n = Math.floor((T - c.at) * 24 + 1e-3), s = c.fit * [0.9, 0.95][n] || c.fit; c.g.setAttribute('transform', `translate(540 ${c.y}) scale(${s})`); }
    });
    hooks.forEach((h) => h(T, K));
    const jr = rng(k * 7919 + 13), gr = $('ink-grain'); gr.style.left = `${-160 + jr() * 150}px`; gr.style.top = `${-160 + jr() * 150}px`;
    // glitch: bands tear sideways, colours split, then the signal breaks into static
    let gl = -1; for (const g of S.glitches) { const n = Math.floor((T - g.at) * 24 + 1e-3); if (n >= 0 && n < g.frames) gl = n / Math.max(1, g.frames - 1); }
    const st = $('ink-static');
    if (gl < 0) glitchG.removeAttribute('filter'); else glitchG.setAttribute('filter', `url(#tear${Math.min(5, Math.floor(gl * 6))})`);
    if (st) { st.style.opacity = gl < 0.35 ? 0 : clamp((gl - 0.35) / 0.4) * 0.92; st.style.top = `${-300 + ((f * 137) % 300)}px`; }
  }
  window.INK_RENDER = render;

  const fonts = Object.keys(FONT).map((r) => document.fonts.load(`${WEIGHT[r]} 80px ${FONT[r]}`, 'ABCabc 0123'));
  Promise.all(fonts).then(() => document.fonts.ready).then(() => {
    build(); ready = true;
    const clock = { t: 0 }, tl = gsap.timeline({ paused: true });
    tl.to(clock, { t: S.duration, duration: S.duration, ease: 'none', onUpdate: () => render(clock.t) }, 0);
    render(0);
    window.__timelines = window.__timelines || {};
    window.__timelines.main = tl;
    if (window.__hfForceTimelineRebind) window.__hfForceTimelineRebind();
  });
})();
