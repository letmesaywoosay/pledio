// The film '오늘, 초대' drawn live in the browser, for pledio_royal.html.
// The scene times, positions and movements are the same as in the tool that makes the final file
// (film.py, text.py and gold.py), so change them in both places.
// After changing this file, raise ?v= in pledio_royal.html.
(function () {
  const ART = './assets/royal/film/', W = 1920, H = 1080, LENGTH = 144, TAU = Math.PI * 2;
  const SERIF = "'Noto Serif KR',serif", LATIN = "'Cormorant Garamond','Noto Serif KR',serif";
  const INK = '#2C2521', WHITE = '#FFFAED', NIGHT = '#30211A', GOLD = '#8A5A10';

  const SEASONS = [1, 2, 3, 4].flatMap(j => [`season${j}_1`, `season${j}_2`]);
  const SLOTS = ['groom', 'bride', 'couple', 'first1', 'first2', ...SEASONS, 'quiet1', 'quiet2', 'wed1', 'wed2', 'wed3'];
  // Until a customer adds a picture, its place shows a plain picture that says so.
  const tall = id => id === 'groom' || id === 'bride' || /^season\d_1$/.test(id), big = id => /^(couple|wed)/.test(id);
  const SAMPLES = Object.fromEntries(SLOTS.map(id => [id, { sample: true, ...(tall(id) ? { url: ART + 'empty_tall.webp', w: 900, h: 1200 } : big(id) ? { url: ART + 'empty_big.webp', w: 1920, h: 1080 } : { url: ART + 'empty.webp', w: 1200, h: 900 }) }]));
  // The openings of the picture frames in the backgrounds, in 1920x1080.
  const FRAMES = { groom: [280.5, 201, 408, 552.75], bride: [1231.5, 201, 408, 552.75], couple: [493.5, 253.5, 937.5, 548.25] };

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b), { sin, cos, exp, abs, hypot, min, max, round, floor } = Math;
  const ease = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const both = (a, b, t, d = .7) => ease(a, a + d, t) * (1 - ease(b - d, b, t));

  // Which picture is on screen when, and the size of its place. With fewer pictures the ones that are left stay longer.
  function shotList(media) {
    const out = [], up = id => { const m = media[id] || SAMPLES[id]; return m.w < m.h; };
    const own = (ids, least) => {
      const mine = ids.filter(id => media[id]);
      return !mine.length ? ids : ids.filter(id => media[id] || (mine.length < least && id === ids.find(x => !media[x])));
    };
    const print = (id, a, b, wide, high, x, y, rot) => { const [w, h] = up(id) ? high : wide; out.push({ id, a, b, w, h, x, y, rot, print: true }); };
    ['groom', 'bride', 'couple'].forEach((id, i) => out.push({ id, a: 24 + 8 * i, b: 32 + 8 * i, w: FRAMES[id][2], h: FRAMES[id][3] }));
    const first = own(['first1', 'first2'], 1);
    first.forEach((id, i) => print(id, first.length > 1 && i ? 56 : 52, 60, [690, 518], [500, 667], first.length > 1 ? (i ? 1470 : 1425) : 1448, first.length > 1 ? (i ? 640 : 430) : 530, i ? 1.8 : -2.2));
    for (let j = 0; j < 4; j++) {
      const g = own([`season${j + 1}_1`, `season${j + 1}_2`], 1), a = 64 + 4 * j, s = j % 2 ? -1 : 1;
      g.forEach((id, i) => print(id, a + 2 * i, a + 4, [800, 600], [540, 720], g.length < 2 ? 960 : i ? 960 + 400 * s : 960 - 330 * s, i ? 470 : 455, i ? 1.3 * s : -1.6 * s));
    }
    const quiet = own(['quiet1', 'quiet2'], 1);
    quiet.forEach((id, i) => { const [w, h] = up(id) ? [480, 640] : [900, 600]; out.push({ id, a: i ? 86 : 81, b: quiet.length > 1 && !i ? 87.1 : 92, w, h, x: 1300, y: up(id) ? 515 : 530, quiet: i + 1 }); });
    const wed = own(['wed1', 'wed2', 'wed3'], 2), n = 12 / wed.length;
    wed.forEach((id, i) => out.push({ id, a: 96 + n * i, b: 96 + n * (i + 1), w: W, h: H, full: true }));
    return out;
  }

  // Where a picture goes, from its size and the point to keep in view (0 to 1, both ways).
  // `x` and `y` are the ranges in which moving that point still changes something.
  function place(shot, m, focus) {
    const iw = m.w, ih = m.h, A = iw / ih, f = focus || [.5, .42], none = [.5, .5];
    let bw = shot.w, bh = shot.h, mode = 'box';
    if (shot.full && A < 1.15) { mode = 'card'; bh = 960; bw = 960 * max(A, .6); } // an upright picture stands in the middle
    const a = bw / bh, w = A > a ? ih * a : iw, h = A > a ? ih : iw / a, ty = m.sample ? .5 : .42;
    return {
      mode, w, h, bw, bh, x0: clamp(f[0] * iw - w / 2, 0, iw - w), y0: m.sample ? (ih - h) / 2 : clamp(f[1] * ih - h * ty, 0, ih - h),
      x: iw - w > 1 ? [w / 2 / iw, 1 - w / 2 / iw] : none, y: ih - h > 1 ? [h * ty / ih, (ih - h + h * ty) / ih] : none,
      seen: w, perX: w / iw / bw, perY: h / ih / bh
    };
  }
  const lowQuality = (shot, m) => { const p = place(shot, m); return p.seen < (shot.full && p.mode === 'box' ? 1200 : p.bw * .8); };

  // ---------- Golden confetti, like gold.py ----------
  function random(seed) { let a = seed * 0x9e3779b9 >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * cos(TAU * r());
  const COLOURS = [[250, 199, 122], [237, 153, 61], [247, 179, 87], [242, 168, 128], [255, 235, 194], [219, 133, 51]];
  const CELL = 60;
  const R1 = random(77), BITS = Array.from({ length: 170 }, () => ({ x: R1(), y: R1(), d: R1(), p: R1(), q: R1(), r: R1() }));
  const AMOUNT = [[0, 0], [1.5, 52], [12, 46], [16, 52], [24, 58], [40, 58], [44, 80], [48, 54], [60, 52], [80, 58], [92, 64], [93, 60], [94.5, 170], [96.5, 110], [108, 90], [120, 60], [132, 52], [134, 170], [142, 150], [144, 110]];
  const amount = t => { const i = AMOUNT.findIndex(x => x[0] > t), [a, v] = AMOUNT[i - 1], [b, w] = AMOUNT[i]; return v + (w - v) * (t - a) / (b - a); };
  const KEEP = [[24, 32, 485, 478, 215, 285], [32, 40, 1435, 478, 215, 285], [40, 48, 960, 527, 480, 285], [52, 60, 1455, 540, 400, 380], [64, 80, 985, 460, 780, 345], [81, 92, 1300, 530, 460, 310]];
  const burstOf = (seed, n) => { const r = random(seed); return Array.from({ length: n }, () => ({ a: r() * TAU, s: .25 + r() ** 1.5, l: 2.4 + r() * 3, v: r(), z: r() })); };
  const BURSTS = [[16.2, 941, 570, 215, 760, burstOf(1, 330), 1], [115.6, 956, 785, 62, 230, burstOf(2, 120), .7]];
  const streamOf = (seed, n, life) => { const r = random(seed); return Array.from({ length: n }, (_, i) => ({ k: (i + r()) / n, gx: normal(r), gy: normal(r), z: r(), p: r() * TAU, l: life * (.45 + .55 * r()), i: i + seed * 600 })); };
  const STREAMS = [
    [1.9, u => [330 + u * 900, 560 - 70 * u - 60 * sin(u * 3.1)], 200, 3, 44, 1.9], [25, u => [820 + u * 1010, 395 - 46 * sin(u * 3.14)], 210, 4, 42, 1.7], [33, u => [1100 - u * 1010, 395 - 46 * sin(u * 3.14)], 210, 5, 42, 1.7],
    [43.5, u => [-60 + u * 2040, 905 + 46 * sin(u * 6.28)], 520, 6, 54, 2.3], [60.6, u => [-60 + u * 2040, 620 - 190 * sin(u * 4.2)], 420, 7, 70, 2.4], [133.1, u => [-60 + u * 2040, 690 - 150 * sin(u * 3.14) + 40 * sin(u * 9)], 760, 8, 64, 2.4]
  ].map(([t0, path, n, seed, spread, span]) => ({ t0, path, spread, span, bits: streamOf(seed, n, 4.8) }));
  const R9 = random(9), SHOWER = Array.from({ length: 380 }, () => ({ k: R9() * 2.4, x: normal(R9), z: R9(), p: R9() * TAU, y: R9() }));

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = max(1, round(w)); c.height = max(1, round(h)); return c; };

  window.PledioRoyalFilm = function (frame) {
    const view = canvas(960, 540), main = view.getContext('2d', { alpha: false });
    view.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    view.setAttribute('role', 'img'); view.setAttribute('aria-label', '영상 미리보기');
    const clips = document.createElement('div'); // clips play here, unseen, and are drawn on the canvas
    clips.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0;pointer-events:none';
    frame.append(view, clips);

    const art = {}, NAMES = ['r01', 'r02', 'r02b', 'r03', 'r05', 'r06', 'r07', 'r08', 'r09', 'r10', 'r11', 'r12', 'wax', 'seal', 'logo', 'flakes'];
    let K = .5, now = 0, running = false, version = 0, media = {}, shots = [], v = () => ({ text: '' }), rows = [], look = {}, hits = [], loading = null;
    const holders = {}, layers = new Map(), shades = new Map();
    let buf, tmp, soft, softMask, softTop, golds = null, glow = null, glimmer = null, queued = false;

    const mx = (c, m) => c.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    const base = c => c.setTransform(K, 0, 0, K, 0, 0);
    const cam = (z = 1, cx = 960, cy = 540, dx = 0, dy = 0) => [z, 0, 0, z, cx - cx * z + dx, cy - cy * z + dy];
    const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const again = () => { if (!queued && !running) { queued = true; requestAnimationFrame(() => { queued = false; if (!running) render(now); }); } };

    function size() {
      const w = clamp(round(frame.clientWidth * (window.devicePixelRatio || 1)), 480, 1600);
      if (w === view.width && buf) return;
      view.width = w; view.height = round(w * 9 / 16); K = w / W;
      buf = canvas(view.width, view.height).getContext('2d', { alpha: false }); tmp = canvas(view.width, view.height).getContext('2d');
      layers.clear(); shades.clear(); golds = null;
      for (const h of Object.values(holders)) h.cut = null;
      render(now);
    }

    function load() {
      return loading ||= Promise.all(NAMES.map(n => {
        const i = new Image();
        i.src = `${ART}${n}.webp`;
        return i.decode().then(async () => {
          // Kept unpacked, so that no scene stalls when it first appears. A small screen keeps smaller copies.
          const k = ['logo', 'flakes', 'seal'].includes(n) ? 1 : clamp(frame.clientWidth * (window.devicePixelRatio || 1) * 1.1 / W, 2 / 3, 1);
          try { art[n] = await createImageBitmap(i, k < 1 ? { resizeWidth: round(i.naturalWidth * k), resizeHeight: round(i.naturalHeight * k), resizeQuality: 'high' } : undefined); } catch { art[n] = i; }
          layers.delete('logo'); if (!['wax', 'flakes'].includes(n)) again();
        }).catch(() => {});
      })).then(() => { if (NAMES.some(n => !art[n])) loading = null; letters(); prepare(); render(now); return warm(); });
    }

    // The first use of each effect makes the graphics card stop for a moment, so each is used once before playing.
    async function warm() {
      const g = canvas(2, 2).getContext('2d', { willReadFrequently: true });
      for (const t of [1.5, 5.6, 15.9, 19.5, 25.2, 41, 51, 65, 81.5, 86.5, 93.6, 96.2, 110, 114.4, 121, 134]) {
        if (running) return;
        const was = now; render(t); g.drawImage(view, 0, 0, 2, 2); g.getImageData(0, 0, 1, 1); render(was);
        await new Promise(ok => setTimeout(ok, 30));
      }
    }

    // ---------- Text ----------
    const plain = text => ({ text }), item = (x, y, s, value, key, o = {}) => ({ x, y, s, value, key, w: 500, gap: 0, max: 1500, font: SERIF, ...o });
    const LAYERS = {
      phone: () => [item(960, 1004, 44, plain('휴대폰은 진동으로 바꿔 주세요'), '', { w: 600 })],
      dear: () => [item(600, 300, 112, plain('소중한 분들께'), '', { w: 600, gap: .04 })],
      from: () => { const g = v('groom'), b = v('bride'); return [item(840, 640, 46, { text: `${g.text} · ${b.text} 드림`, example: g.example && b.example }, 'groom', { max: 640 })]; },
      ...Object.fromEntries([['g', 'groom', 1350], ['b', 'bride', 570]].flatMap(([k, who, x]) => [
        [k + '1', () => [item(x, 430, 118, v(who), who, { w: 600, gap: .16, max: 800 })]], [k + '2', () => [item(x, 548, 58, v(who + '_en'), who + '_en', { w: 600, font: LATIN, max: 800 })]], [k + '3', () => [item(x, 652, 44, v(k + 'l'), k + 'l', { max: 800 })]]
      ])),
      title: () => [item(960, 966, 92, v('title'), 'title', { w: 600, gap: .12 })],
      first: () => ['f1', 'f2'].map((k, i) => item(665, 430 + 92 * i, 58, v(k), k, { max: 660 })),
      ...Object.fromEntries([1, 2, 3, 4].map(j => ['s' + j, () => [item(960, 976, 56, v('s' + j), 's' + j, { w: 600 })]])),
      cq: () => [item(1300, 910, 50, v('cq'), 'cq', { max: 1000 })],
      cl: () => [item(960, 905, 68, v('cl'), 'cl', { w: 600 })],
      card1: () => [item(956, 345, 62, plain('예식에 초대합니다'), '', { w: 600, gap: .04 })],
      card2: () => { const d = v('date'), h = v('hall'), p = v('venue'); return [item(956, 455, 44, { text: `${d.text} ${v('time').text}`, example: d.example }, d.example ? 'date' : 'time', { max: 840 }), item(956, 528, 44, { text: `${p.text} ${h.text}`.trim(), example: p.example }, 'venue', { max: 840 })]; },
      come: () => [item(960, 530, 100, v('closing'), 'closing', { w: 700, gap: .03 })],
      close: () => [item(960, 664, 60, v('closing2'), 'closing2', { w: 600, gap: .03 })],
      thanks: () => {
        const out = []; let y = 60;
        for (const [a, b, key, example] of rows) {
          if (a) { y += 60; out.push(item(960, y, 38, plain(a), '', {})); y += 70; }
          out.push(item(960, y, 60, { text: b, example }, key, { w: 600, gap: .06 })); y += 96;
        }
        out.tall = y + 40;
        return out;
      }
    };
    function write(c, items, colour, mark = true) {
      c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      for (const i of items) {
        const chars = [...String(i.value.text)];
        let s = i.s, set = () => { c.font = `${i.w} ${s}px ${i.font}`; }, width = () => i.gap ? chars.reduce((a, x) => a + c.measureText(x).width, 0) + i.gap * s * (chars.length - 1) : c.measureText(i.value.text).width;
        if (!chars.length) { i.box = null; continue; }
        set();
        let w = width();
        if (w > i.max) { s *= i.max / w; set(); w = width(); }
        const y = i.y + s * (i.font === LATIN ? .318 : .4325); let x = i.x - w / 2;
        i.box = [x, i.y - s * .65, x + w, i.y + s * .65];
        c.globalAlpha = mark && look.edit && look.started && i.value.example ? .5 : 1;
        c.fillStyle = mark && look.edit && look.focus && look.focus === i.key ? (colour === WHITE ? '#E6C78A' : GOLD) : colour;
        if (i.gap) for (const ch of chars) { c.fillText(ch, x, y); x += c.measureText(ch).width + i.gap * s; } else c.fillText(i.value.text, x, y);
      }
      c.globalAlpha = 1;
    }
    // Each text is drawn once and kept until it changes. The glow behind it is a blurred shadow of the same text.
    function layer(k, colour, halo = '') {
      const old = layers.get(k);
      if (old) return old;
      const items = LAYERS[k](), probe = tmp; probe.save(); probe.setTransform(1, 0, 0, 1, 0, 0); probe.globalAlpha = 0; write(probe, items, colour); probe.restore(); tmp.clearRect(0, 0, tmp.canvas.width, tmp.canvas.height);
      const boxes = items.map(i => i.box).filter(Boolean), pad = halo ? 64 : 12;
      if (!boxes.length) { const none = { items, empty: true, tall: items.tall }; layers.set(k, none); return none; }
      const x = min(...boxes.map(b => b[0])) - pad, y = min(...boxes.map(b => b[1])) - pad, w = max(...boxes.map(b => b[2])) + pad - x, h = max(...boxes.map(b => b[3])) + pad - y;
      const paint = run => { const c = canvas(w * K, h * K).getContext('2d'); c.setTransform(K, 0, 0, K, -x * K, -y * K); run(c); return c.canvas; };
      const L = { items, x, y, w, h, tall: items.tall, pic: paint(c => write(c, items, colour)) };
      if (halo) L.halo = paint(c => { c.shadowColor = halo; c.shadowOffsetX = 6000; c.translate(-6000 / K, 0); for (const b of [36, 36, 9]) { c.shadowBlur = b * K; write(c, items, '#000', false); } });
      layers.set(k, L);
      return L;
    }
    const touch = (L, m = [1, 0, 0, 1, 0, 0]) => { for (const i of L.items) if (i.key && i.box) hits.push([i.key, ...at(m, i.box[0], i.box[1]), ...at(m, i.box[2], i.box[3])]); };
    function text(c, k, a, colour, halo, strength, dy = 0) {
      if (a <= .003) return;
      const L = layer(k, colour, halo);
      if (L.empty) return;
      if (L.halo) { c.globalAlpha = min(1, a * strength); c.drawImage(L.halo, L.x, L.y + dy, L.w, L.h); }
      c.globalAlpha = a; c.drawImage(L.pic, L.x, L.y + dy, L.w, L.h); c.globalAlpha = 1;
      if (a > .5) touch(L);
    }

    // Ink that soaks into the paper: cloudy spots grow until the whole line is there.
    const NOISE = (() => {
      const r = random(3), w = 240, h = 135, out = new Float32Array(w * h);
      for (const [cell, k] of [[22, .5], [8, .35], [2.5, .15]]) {
        const gw = Math.ceil(w / cell) + 2, g = Float32Array.from({ length: gw * (Math.ceil(h / cell) + 2) }, r);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const X = x / cell, Y = y / cell, i = floor(X), j = floor(Y), u = ease(0, 1, X - i), q = ease(0, 1, Y - j), n = j * gw + i;
          out[y * w + x] += k * ((g[n] * (1 - u) + g[n + 1] * u) * (1 - q) + (g[n + gw] * (1 - u) + g[n + gw + 1] * u) * q);
        }
      }
      const lo = out.reduce((a, b) => min(a, b)), hi = out.reduce((a, b) => max(a, b));
      return out.map(x => (x - lo) / (hi - lo));
    })();
    function ink(c, pic, x, y, w, h, a, m, soak = 1) {
      if (a <= .003 || soak <= 0) return;
      let from = pic, box = [x, y, w, h];
      if (soak < 1) {
        if (!soft) { soft = canvas(240, 135).getContext('2d'); softMask = soft.createImageData(240, 135); }
        for (let i = 0; i < NOISE.length; i++) softMask.data[i * 4 + 3] = clamp((soak * 1.35 - NOISE[i]) / .3, 0, 1) * 255;
        soft.putImageData(softMask, 0, 0);
        tmp.setTransform(1, 0, 0, 1, 0, 0); tmp.globalCompositeOperation = 'source-over'; tmp.clearRect(0, 0, tmp.canvas.width, tmp.canvas.height); base(tmp);
        tmp.drawImage(pic, x, y, w, h); tmp.globalCompositeOperation = 'destination-in'; tmp.drawImage(soft.canvas, 0, 0, W, H); tmp.globalCompositeOperation = 'source-over';
        from = tmp.canvas; box = [0, 0, W, H];
      }
      c.save(); mx(c, m); c.globalCompositeOperation = 'multiply'; c.globalAlpha = a * .92; c.drawImage(from, ...box); c.restore();
    }
    const inked = (c, k, a, m, soak) => { const L = layer(k, INK); if (L.empty || soak <= 0) return; ink(c, L.pic, L.x, L.y, L.w, L.h, a, m, soak); if (soak > .6 && a > .5) touch(L, m); };

    // The first sheet of paper lies at an angle, so its 1200x800 page is laid onto these four corners.
    const PAGE = [[297, 345], [1350, 250.5], [1740, 844.5], [345, 1021.5]];
    const HOMO = (() => {
      const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = PAGE, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, k = (dx1 * sy - sx * dy1) / d;
      const [a, b, c, e, f, h] = [(x1 - x0 + g * x1) / 1200, (x3 - x0 + k * x3) / 800, x0, (y1 - y0 + g * y1) / 1200, (y3 - y0 + k * y3) / 800, y0], G = g / 1200, J = k / 800;
      return { to: (x, y) => { const q = G * x + J * y + 1; return [(a * x + b * y + c) / q, (e * x + f * y + h) / q]; }, back: [f - h * J, c * J - b, b * h - c * f, h * G - e, a - c * G, c * e - a * h, e * J - f * G, b * G - a * J, a * f - b * e] };
    })();
    function page(k, box, paint) {
      const old = layers.get(k);
      if (old) return old;
      const src = canvas(1200, 800).getContext('2d', { willReadFrequently: true }), items = paint(src) || [], from = src.getImageData(0, 0, 1200, 800).data, s = max(K, .4);
      const c = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map(p => HOMO.to(...p)), x = min(...c.map(p => p[0])), y = min(...c.map(p => p[1])), w = max(...c.map(p => p[0])) - x, h = max(...c.map(p => p[1])) - y;
      const out = canvas(w * s, h * s), g = out.getContext('2d'), img = g.createImageData(out.width, out.height), [a, b, d, e, f, i, l, m, n] = HOMO.back;
      for (let Y = 0, o = 0; Y < out.height; Y++) for (let X = 0; X < out.width; X++, o += 4) {
        const px = x + (X + .5) / s, py = y + (Y + .5) / s, q = l * px + m * py + n, u = (a * px + b * py + d) / q - .5, z = (e * px + f * py + i) / q - .5, iu = floor(u), iz = floor(z);
        if (iu < 0 || iz < 0 || iu > 1198 || iz > 798) continue;
        const fu = u - iu, fz = z - iz, j = (iz * 1200 + iu) * 4 + 3, A = (from[j] * (1 - fu) + from[j + 4] * fu) * (1 - fz) + (from[j + 4800] * (1 - fu) + from[j + 4804] * fu) * fz;
        if (A) { const p = A > 200 ? j - 3 : ((iz + round(fz)) * 1200 + iu + round(fu)) * 4; img.data[o] = from[p] || 44; img.data[o + 1] = from[p + 1] || 37; img.data[o + 2] = from[p + 2] || 33; img.data[o + 3] = A; }
      }
      g.putImageData(img, 0, 0);
      const L = { pic: out, x, y, w, h, items: items.filter(q => q.box).map(q => { const p = [[q.box[0], q.box[1]], [q.box[2], q.box[1]], [q.box[2], q.box[3]], [q.box[0], q.box[3]]].map(r => HOMO.to(...r)); return { key: q.key, box: [min(...p.map(r => r[0])), min(...p.map(r => r[1])), max(...p.map(r => r[0])), max(...p.map(r => r[1]))] }; }) };
      layers.set(k, L);
      return L;
    }
    const written = k => c => { const items = LAYERS[k](); write(c, items, INK); return items; };

    // ---------- Pictures ----------
    function source(h) { return h.m.video && h.node.readyState >= 2 && !h.node.seeking ? h.node : h.still?.naturalWidth ? h.still : h.m.video && h.node.readyState >= 2 ? h.node : null; }
    // Draws the seen part of a picture into the box (x, y, w, h). A photo is made small once, so playing stays smooth.
    function photo(c, id, x, y, w, h) {
      const q = holders[id], p = q.p, src = source(q);
      if (!src) { c.fillStyle = '#CDBEA6'; c.fillRect(x, y, w, h); return; }
      const sw = src.videoWidth || src.naturalWidth, k = sw / q.m.w;
      if (src === q.node) { c.drawImage(src, p.x0 * k, p.y0 * k, p.w * k, p.h * k, x, y, w, h); return; }
      if (!q.cut) {
        const z = min(1, p.w * k / (w * K * 1.1)) * 1.1 * K, g = canvas(w * z, h * z);
        const d = g.getContext('2d'); d.imageSmoothingQuality = 'high'; d.drawImage(src, p.x0 * k, p.y0 * k, p.w * k, p.h * k, 0, 0, g.width, g.height);
        q.cut = g;
      }
      c.drawImage(q.cut, x, y, w, h);
    }
    // A soft shadow of a w x h print, made once.
    function shade(w, h, s, a) {
      const k = [w, h, s].join();
      if (!shades.has(k)) {
        const P = s * 3, q = .5, g = canvas((w + 2 * P) * q, (h + 2 * P) * q), c = g.getContext('2d');
        c.shadowColor = `rgba(38,24,12,${a})`; c.shadowBlur = s * 2 * q; c.shadowOffsetX = 5000; c.fillRect(P * q - 5000, P * q, w * q, h * q);
        shades.set(k, [g, P]);
      }
      return shades.get(k);
    }
    function print(c, s, t, m, out) {
      const a = ease(s.a - .05, s.a + .35, t) * (out ? 1 - ease(out - .45, out, t) : 1);
      if (a <= .003) return;
      const u = 1 - ease(s.a, s.a + .65, t), z = 1 + .07 * u, w = s.w + 28, h = s.h + 28, th = (s.rot + 1.6 * u) * Math.PI / 180;
      c.save(); mx(c, m); c.globalAlpha = a;
      for (const [sg, al, d] of [[16, .36, 14 + 34 * u], [5, .24, 4 + 10 * u]]) { const [g, P] = shade(w, h, sg, al); c.save(); c.translate(s.x + d * .7, s.y + d); c.rotate(th); c.scale(z, z); c.drawImage(g, -w / 2 - P, -h / 2 - P, w + 2 * P, h + 2 * P); c.restore(); }
      c.translate(s.x, s.y); c.rotate(th); c.scale(z, z);
      c.fillStyle = '#FBF6ED'; c.fillRect(-w / 2, -h / 2, w, h); photo(c, s.id, -s.w / 2, -s.h / 2, s.w, s.h);
      c.restore();
    }
    function framed(c, id, m) {
      const [x, y, w, h] = FRAMES[id];
      c.save(); mx(c, m); photo(c, id, x, y, w, h);
      for (const [dx, dy] of [[20, 0], [0, 23]]) { const g = c.createLinearGradient(x, y, x + dx, y + dy); g.addColorStop(0, 'rgba(30,18,8,.36)'); g.addColorStop(1, 'rgba(30,18,8,0)'); c.fillStyle = g; c.fillRect(x, y, dx || w, dy || h); }
      c.restore();
    }

    // ---------- The wax seal ----------
    // The letters are pressed into the wax: light comes from the upper left.
    function letters() {
      const old = layers.get('seal');
      if (old) return old;
      const N = 560, r = 294 * N / 880, c = canvas(N, N).getContext('2d', { willReadFrequently: true }), g = v('gi'), b = v('bi'), word = [g.text, b.text].filter(Boolean).join('·');
      c.fillStyle = c.strokeStyle = '#000'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      let s = r * .66; c.font = `${s}px Georgia,'Noto Serif KR',serif`;
      const w = c.measureText(word).width; if (w > r * 1.32) { s *= r * 1.32 / w; c.font = `${s}px Georgia,'Noto Serif KR',serif`; }
      if (word) { const q = c.measureText(word); c.fillText(word, N / 2, N / 2 + (q.actualBoundingBoxAscent - q.actualBoundingBoxDescent) / 2); }
      c.lineWidth = r * .026; c.beginPath(); c.arc(N / 2, N / 2, r * .80 - c.lineWidth / 2, 0, TAU); c.stroke();
      const d = c.getImageData(0, 0, N, N), m = Float32Array.from({ length: N * N }, (_, i) => d.data[i * 4 + 3] / 255);
      const blur = (a, n) => { // three box blurs are close to a gaussian
        let x = a; const y = new Float32Array(N * N);
        for (let pass = 0; pass < 3; pass++) for (const [step, line] of [[1, N], [N, 1]]) {
          const o = new Float32Array(N * N);
          for (let L = 0; L < N; L++) { let sum = 0; const at0 = L * line; for (let i = -n; i < N; i++) { if (i + n < N) sum += x[at0 + (i + n) * step]; if (i - n - 1 >= 0) sum -= x[at0 + (i - n - 1) * step]; if (i >= 0) o[at0 + i * step] = sum / (2 * n + 1); } }
          x = o;
        }
        y.set(x); return y;
      };
      const e1 = blur(m, 2), e2 = blur(m, 5), sh = blur(m, 5), off = round(r * .03), P = [.66, .45, .17], GL = [.95, .78, .42];
      for (let i = 0; i < N * N; i++) {
        const e = j => e1[j] * .6 + e2[j] * .4, x = i % N, y = floor(i / N);
        if (x < 9 || y < 9 || x > N - 10 || y > N - 10) { d.data[i * 4 + 3] = 0; continue; }
        const lit = ((e(i + 1) - e(i - 1)) * .75 + (e(i + N) - e(i - N)) * .66) * .5 * r * .11, pos = clamp(lit, 0, 1), dark = (1 - .75 * pos) * (1 - .33 * sh[i - off - off * N] * (1 - m[i])), A = 1 - dark;
        for (let k = 0; k < 3; k++) d.data[i * 4 + k] = A > .004 ? clamp((pos * .8 * GL[k] + P[k] * (dark - (1 - A))) / A, 0, 1) * 255 : 0;
        d.data[i * 4 + 3] = A * 255;
      }
      c.putImageData(d, 0, 0);
      const L = { pic: c.canvas, small: c.canvas }; // small: for the seal on the invitation
      if (!word) { // like the empty picture places
        const o = canvas(N, N), h = o.getContext('2d');
        h.drawImage(c.canvas, 0, 0); h.fillStyle = '#3B2808'; h.textAlign = 'center'; h.font = `700 ${r * .2}px 'Noto Serif KR',serif`;
        h.fillText('이니셜을', N / 2, N / 2 - r * .07); h.fillText('입력해 주세요', N / 2, N / 2 + r * .22);
        L.pic = o;
      }
      layers.set('seal', L);
      return L;
    }
    // Liquid wax runs out from a to b and hardens; then the letters appear. The box is 880 units wide.
    function seal(c, t, a, b, pic = 'pic') {
      const u = (t - a) / (b - a), hard = ease(b - .1, b + 1.2, t), word = ease(b - .1, b + 1.8, t);
      if (u < 0 || !art.wax) return;
      if (hard < 1) { const i = clamp(floor(u * 68), 0, 67); const q = art.wax.width / 9; c.drawImage(art.wax, i % 9 * q, floor(i / 9) * q, q, q, -440, -440, 880, 880); }
      const k = c.globalAlpha;
      if (hard > 0 && art.seal) { c.globalAlpha = k * hard; c.drawImage(art.seal, -440, -440, 880, 880); }
      if (word > 0) { c.globalAlpha = k * word; c.drawImage(letters()[pic], -440, -440, 880, 880); }
      c.globalAlpha = k;
    }

    // ---------- Light ----------
    const back = (c, name, m, mirror) => { const i = art[name]; if (!i) { c.fillStyle = '#E6DAC8'; c.fillRect(0, 0, W, H); return; } c.save(); mx(c, m); if (mirror) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(i, 0, 0, W, H); c.restore(); };
    function sun(c, t, g) { // slowly moving daylight
      const L = .9708 / 420, r = c.createLinearGradient(0, 0, .824 * 5.1 / L, .567 * 5.1 / L);
      for (let i = 0; i <= 20; i++) { const u = i / 20 * 5.1 - t * .05; r.addColorStop(i / 20, `rgba(70,42,16,${max(0, g * .7 * (.75 - .5 * sin(u) - .25 * sin(u * 2.3 + 1.3))).toFixed(4)})`); }
      c.fillStyle = r; c.fillRect(0, 0, W, H);
    }
    function halo(c, x, y, rx, ry, colour, a, mode = 'screen') {
      if (a <= .002) return;
      c.save(); c.globalCompositeOperation = mode; c.globalAlpha = min(1, a); c.translate(x, y); c.scale(rx, ry);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 2.2); for (let i = 0; i <= 8; i++) { const d = i / 8 * 2.2; g.addColorStop(i / 8, `rgba(${colour},${(exp(-d * d) - (i === 8 ? exp(-4.84) : 0)).toFixed(3)})`); }
      c.fillStyle = g; c.fillRect(-2.2, -2.2, 4.4, 4.4); c.restore();
    }

    // ---------- Scenes ----------
    // `late` gets the words that the confetti passes behind.
    const SCENES = [
      (c, t) => {
        const m = cam(1 + .085 * ease(0, 13, t) + .02 * t / 12, 1000, 600);
        back(c, 'r01', m); sun(c, t, .09);
        if (art.logo) { const L = page('logo', [370, 300, 830, 500], g => { const h = 430 * art.logo.height / art.logo.width; g.drawImage(art.logo, 385, 400 - h / 2, 430, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = INK; g.fillRect(0, 0, 1200, 800); }); ink(c, L.pic, L.x, L.y, L.w, L.h, both(1.4, 4.4, t), m); }
        for (const [k, a, b, box] of [['dear', 4.6, 7.4, [40, 200, 1160, 400]], ['from', 7.6, 9.4, [440, 590, 1198, 700]]]) if (t > a) { const L = page(k, box, written(k)), q = ease(a, b, t); ink(c, L.pic, L.x, L.y, L.w, L.h, 1, m, q); if (q > .6) touch(L, m); }
        text(c, 'phone', both(1.4, 7.2, t), WHITE, 'rgb(41,26,13)', .8);
      },
      (c, t) => {
        const m = cam(1.30 - .27 * ease(11.5, 16.5, t) + .10 * ease(16.8, 24.5, t), 940, 570), real = ease(16.4, 17.8, t);
        if (real < 1) back(c, 'r02b', m);
        c.save(); mx(c, m); c.translate(940.5, 570); c.scale(.75, .75);
        if (real < 1) seal(c, t, 12.9, 15.7);
        c.restore();
        if (real > 0) { c.globalAlpha = real; back(c, 'r02', m); c.globalAlpha = 1; c.save(); mx(c, m); c.translate(940.5, 570); c.scale(.75, .75); c.globalAlpha = ease(15.6, 17.5, t) * real; c.drawImage(letters().pic, -440, -440, 880, 880); c.restore(); }
        sun(c, t, .05);
        if (t > 18 && t < 20.5) { // light runs over the gold
          const x = 500 + 520 * (t - 18), g = c.createLinearGradient(x - 150 - 250, 0, x + 150 - 250, 120);
          for (const [o, a] of [[0, 0], [.3, .12], [.5, .36], [.7, .12], [1, 0]]) g.addColorStop(o, `rgba(255,232,178,${a})`);
          c.save(); c.beginPath(); c.arc(941, 570, 222 * m[0], 0, TAU); c.clip(); c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(600, 250, 700, 650); c.restore();
        }
        const r = 150; if (t > 16.5) for (const k of ['gi', 'bi']) hits.push([k, 940 + (k === 'gi' ? -r : 0), 490, 940 + (k === 'gi' ? 0 : r), 650]);
      },
      ...[['groom', 24, 0], ['bride', 32, 1]].map(([id, a, right]) => (c, t, late) => {
        const u = (t - a) / 8, s = right ? -1 : 1, m = cam(1.03 + .035 * u, 960 - 380 * s, 500, s * (-10 + 20 * u)), k = right ? 'b' : 'g';
        back(c, 'r03', m, right); framed(c, id, m); sun(c, t, .05);
        [[1, 1.1], [2, 1.9], [3, 2.9]].forEach(([i, d]) => late(k + i, ease(a + d, a + d + .9, t) * (1 - ease(a + 7.4, a + 8, t)), INK, '', 0, 12 * (1 - ease(a + d, a + d + 1, t))));
      }),
      (c, t, late) => {
        const m = cam(1.52 - .50 * ease(39.6, 43.8, t) + .015 * (t - 40) / 8, 963, 528);
        back(c, 'r05', m); framed(c, 'couple', m); sun(c, t, .05);
        late('title', ease(44, 45, t) * (1 - ease(47.5, 48.1, t)), INK);
      },
      (c, t) => {
        const m = cam(1 + .05 * (t - 48) / 12, 700, 540);
        back(c, 'r06', m); sun(c, t, .07);
        inked(c, 'first', 1 - ease(59.4, 60.1, t), m, ease(49, 51.6, t));
        shots.forEach(s => { if (/^first/.test(s.id)) print(c, s, t, m); });
      },
      (c, t, late) => {
        const m = cam(1 + .03 * (t - 60) / 20, 960, 520);
        back(c, 'r07', m); sun(c, t, .10);
        for (const s of shots) { const j = /^season(\d)/.exec(s.id)?.[1]; if (j && t >= s.a - .1 && t <= 64.3 + 4 * j + (j > 3 ? 1.2 : 0)) print(c, s, t, m, j < 4 ? 64.15 + 4 * j : 0); }
        for (let j = 1; j < 5; j++) late('s' + j, both(60.1 + 4 * j, 64 + 4 * j, t, .45), INK, 'rgba(255,246,228,.9)', .8);
      },
      (c, t, late) => {
        const m = cam(1 + .04 * (t - 80) / 12, 400, 560);
        back(c, 'r08', m);
        if (art.r08) for (const [x, y, p] of [[292, 196, 1], [474, 292, 2.3]]) { // the candle flames sway
          c.save(); mx(c, m); c.beginPath(); c.rect(x - 44, y - 140, 88, 142); c.clip();
          const k = art.r08.width / W, st = .05 * sin(t * 6.3 + p);
          for (let i = 0; i < 46; i++) { const up = i * 3 / 110, sway = (3.6 * sin(t * 5.1 + p) + 2.2 * sin(t * 8.7 + p * 2)) * up ** 1.6, Y = y - i * 3 * (1 + st); c.drawImage(art.r08, (x - 52) * k, (y - i * 3 - 3) * k, 104 * k, 4 * k, x - 52 + sway, Y - 3, 104, 4.4); }
          c.restore();
          const [X, Y] = at(m, x, y); halo(c, X, Y - 50, 260, 260, '255,140,56', .10 + .035 * sin(t * 7.3 + p) + .025 * sin(t * 11.9 + p * 3));
        }
        for (const s of shots) if (s.quiet) {
          const a = s.quiet > 1 ? ease(86, 87.1, t) : ease(81, 81.9, t), next = shots.some(x => x.quiet === 2) && s.quiet === 1 ? 1 - ease(86, 87.1, t) : 1;
          if (a * next > .003) { c.globalAlpha = a * next; photo(c, s.id, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h); c.fillStyle = `rgba(20,8,0,${(.10 - .03 * sin(t * 6)).toFixed(3)})`; c.fillRect(s.x - s.w / 2, s.y - s.h / 2, s.w, s.h); c.globalAlpha = 1; }
        }
        late('cq', ease(82.2, 83.2, t) * (1 - ease(91.4, 92, t)), WHITE, 'rgb(41,26,13)', .7);
      },
      (c, t, late) => {
        if (t < 96.55) {
          const m = cam(1.16 - .13 * ease(92, 97, t), 960, 330), k = ease(92.7, 94.5, t);
          back(c, 'r09', m);
          c.save(); c.globalCompositeOperation = 'multiply'; c.translate(960, 200); c.scale(1100, 800); // the lights come on from the chandelier outwards
          const g = c.createRadialGradient(0, 0, 0, 0, 0, 2), dark = d => clamp(1 - (k * 2.6 - d * 1.2), 0, 1);
          for (let i = 0; i <= 20; i++) g.addColorStop(i / 20, `rgba(35,51,80,${dark(i / 10).toFixed(3)})`);
          c.fillStyle = g; c.fillRect(-1, -1, 2, 3); c.restore();
          const fl = k * (.22 + .34 * exp(-abs(t - 94) * 1.6)), [X, Y] = at(m, 960, 300); halo(c, X, Y, 520, 330, '255,214,150', fl);
        }
        const wed = shots.filter(s => s.full);
        wed.forEach((s, j) => {
          if (t < s.a || t >= s.b + .5 || (t >= s.b && j === wed.length - 1)) return;
          const d = t - s.a, u = d / (s.b - s.a), q = holders[s.id].p, z = j % 2 ? 1.07 - .05 * u : 1.02 + .05 * u;
          if (t >= s.b + .5) return;
          c.globalAlpha = ease(0, .5, d);
          if (q.mode === 'card') {
            const h = holders[s.id], src = h.still?.naturalWidth ? h.still : source(h);
            if (src && !h.haze) { const a = canvas(32, 18), g = a.getContext('2d'), sw = src.naturalWidth || src.videoWidth, sh = src.naturalHeight || src.videoHeight; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, sh * .1, sw, min(sh * .9, sw * 9 / 16), 0, 0, 32, 18); const b = canvas(160, 90), e = b.getContext('2d'); e.imageSmoothingQuality = 'high'; e.drawImage(a, 0, 0, 160, 90); e.fillStyle = 'rgba(20,10,4,.5)'; e.fillRect(0, 0, 160, 90); h.haze = b; }
            if (h.haze) c.drawImage(h.haze, -60, -34, 2040, 1148);
            c.save(); mx(c, cam(1 + (z - 1.02) * .5)); const [g, P] = shade(q.bw, q.bh, 24, .6); c.drawImage(g, 960 - q.bw / 2 - P, 540 - q.bh / 2 - P, q.bw + 2 * P, q.bh + 2 * P); photo(c, s.id, 960 - q.bw / 2, 540 - q.bh / 2, q.bw, q.bh); c.restore();
          } else { c.save(); mx(c, cam(z)); photo(c, s.id, 0, 0, W, H); c.restore(); }
          c.globalAlpha = .13 * ease(0, .3, d) * (1 - ease(.3, 1.3, d));
          if (c.globalAlpha > .002) { c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgb(255,217,153)'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; }
          c.globalAlpha = 1;
        });
        late('cl', ease(104.5, 105.5, t) * (1 - ease(107.4, 108, t)), WHITE, 'rgb(41,26,13)', 1);
      },
      (c, t) => {
        const m = cam(1 + .055 * (t - 108) / 12, 956, 530);
        back(c, 'r10', m); sun(c, t, .07);
        inked(c, 'card1', 1, m, ease(109, 110.6, t)); inked(c, 'card2', 1, m, ease(110.6, 112.4, t));
        if (t > 113.1) { c.save(); mx(c, m); c.translate(956, 772); c.scale(.30, .30); seal(c, t, 113.1, 115.5, 'small'); c.restore(); }
      },
      (c, t) => {
        const m = cam(1.02 + .03 * (t - 120) / 12);
        back(c, 'r11', m); sun(c, t, .09);
        const L = layer('thanks', INK);
        if (L.empty) return;
        const y = 790 - (L.tall + 140) * clamp((t - 120) / 10.8, 0, 1);
        tmp.setTransform(1, 0, 0, 1, 0, 0); tmp.globalCompositeOperation = 'source-over'; tmp.clearRect(0, 0, tmp.canvas.width, tmp.canvas.height); base(tmp);
        tmp.drawImage(L.pic, L.x, L.y + y, L.w, L.h);
        if (!softTop) softTop = [0, 60, 210, 870, 1020, 1080];
        const g = tmp.createLinearGradient(0, 0, 0, H); softTop.forEach((q, i) => g.addColorStop(q / H, `rgba(0,0,0,${i === 2 || i === 3 ? 1 : 0})`));
        tmp.globalCompositeOperation = 'destination-in'; tmp.fillStyle = g; tmp.fillRect(0, 0, W, H); tmp.globalCompositeOperation = 'source-over';
        c.drawImage(tmp.canvas, 0, 0, W, H); touch(L, [1, 0, 0, 1, 0, y]);
      },
      (c, t, late) => {
        const m = cam(1 + .12 * ease(131, 145, t), 960, 520);
        back(c, 'r12', m);
        const g = c.createLinearGradient(0, 560, 0, 760), a = .03 - 2.5 * (.012 * sin(t * 7) + .01 * sin(t * 11.3)) * .5; g.addColorStop(0, 'rgba(40,20,0,0)'); g.addColorStop(1, `rgba(40,20,0,${max(0, a).toFixed(3)})`); c.fillStyle = g; c.fillRect(0, 560, W, 520);
        halo(c, 960, 580, 760, 210, '255,230,189', .5 * ease(133, 134.6, t));
        late('come', ease(133.6, 134.9, t), NIGHT, 'rgb(255,242,219)', .6); late('close', ease(136.4, 137.4, t), NIGHT, 'rgb(255,242,219)', .7);
      }
    ];
    const EDGES = [0, 12, 24, 32, 40, 48, 60, 80, 92, 108, 120, 132, 144], CROSS = [0, .8, .8, .9, .8, .8, .9, 1.4, 1, .6, .9, 1];

    // ---------- Confetti ----------
    function prepare() {
      if (!art.flakes) return;
      const S = CELL * 12;
      golds = COLOURS.map(rgb => {
        const g = canvas(S, S), c = g.getContext('2d');
        c.imageSmoothingQuality = 'high'; c.drawImage(art.flakes, 0, 0, S, S);
        c.globalCompositeOperation = 'multiply'; c.fillStyle = `rgb(${rgb.map(x => min(255, x * 1.16))})`; c.fillRect(0, 0, S, S);
        c.globalCompositeOperation = 'destination-in'; c.drawImage(art.flakes, 0, 0, S, S);
        return g;
      });
      const spot = (rgb, f) => { const g = canvas(96, 96), c = g.getContext('2d'), r = c.createRadialGradient(48, 48, 0, 48, 48, 48); for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(${rgb},${f(i / 10).toFixed(3)})`); c.fillStyle = r; c.fillRect(0, 0, 96, 96); return g; };
      glow = spot('255,230,168', d => (exp(-d * d * 5) * .62 + exp(-d * d * 30) * .25) * (1 - d));
      glimmer = spot('255,199,117', d => d > .97 ? 0 : d > .8 ? (.97 - d) / .17 : .7 + .3 * d ** 4);
    }
    function confetti(c, t) {
      if (!golds) prepare();
      const f = ease(.3, 1.8, t) * (1 - ease(142.4, 143.4, t));
      if (!golds || f <= 0) return;
      const lite = K < .36 ? 2 : 1; // a phone shows every second piece, a little larger
      const flake = (x, y, r, rot, spin, a, hal, i) => {
        const h = (i * 7919 + 13) % 997 / 997, h2 = (i * 104729 + 7) % 991 / 991, h3 = (i * 15485863 + 3) % 983 / 983, near = h2 > .9;
        r *= (1.05 + 1.05 * h3) * (lite > 1 ? 1.2 : 1); if (near) { r *= 1.9; a *= .5; }
        if (a < .02 || x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
        a *= (.66 + .27 * h) * f;
        const s = abs(cos(spin)), g = s ** 4 * (.35 + .65 * h), n = ((i * 31 + floor(h * 7)) % 48) * 3 + (near ? 2 : h2 > .55 || r < 3 ? 1 : 0), k = r / 15 * K, q = k * (.42 + .58 * s), co = cos(rot), si = sin(rot);
        c.setTransform(co * k, si * k, -si * q, co * q, x * K, y * K); c.globalAlpha = min(1, a);
        c.drawImage(golds[min(5, floor(h3 * 6))], n % 12 * CELL, floor(n / 12) * CELL, CELL, CELL, -30, -30, CELL, CELL);
        if (g > .12) { const z = r * (2.1 + 1.9 * hal * g) * K; c.setTransform(z, 0, 0, z, x * K, y * K); c.globalAlpha = min(.62, g * a * hal); c.drawImage(glow, -1, -1, 2, 2); }
      };
      c.save();
      // Pieces that always drift. They stay away from the pictures and the words.
      const boxes = KEEP.filter(([a, b]) => a < t && t < b + .6).map(([a, b, ...q]) => [ease(a, a + .8, t) * (1 - ease(b - .3, b + .6, t)), ...q]);
      const edge = max(ease(96, 97, t) * (1 - ease(107.5, 108.5, t)), .8 * ease(132, 134, t), .55 * (1 - ease(91, 92.5, t)), .55 * ease(108, 109, t) * (1 - ease(131, 132, t))), n = amount(t);
      for (let i = 0; i < 170 && i < n; i += 1) {
        if (lite > 1 && i % 3 === 2) continue;
        const b = BITS[i], s = .35 + .65 * b.d ** 1.6, mod = (x, y) => (x % y + y) % y, X = mod(b.x * 2100 + (14 + 26 * s) * t + 46 * sin(t * .42 + b.p * 6.3) + 18 * sin(t * .9 + b.q * 6.3), 2100) - 90, Y = mod(b.y * 1260 + (i % 3 ? -16 - 16 * s : 20 + 20 * s) * t + 34 * sin(t * .55 + b.q * 6.3), 1260) - 90;
        let k = 1 - edge * exp(-(((X - 960) / 620) ** 4 + ((Y - 540) / 400) ** 4));
        for (const [q, x, y, w, h] of boxes) k *= 1 - .85 * q * exp(-(((X - x) / w) ** 8 + ((Y - y) / h) ** 8));
        flake(X, Y, 3 + 7 * s ** 1.5, b.p * 6.3 + t * .5 * (b.q - .5), t * (.9 + 1.5 * b.r) + b.p * 6.3, min(1, n - i) * k * (.55 + .4 * s), .9, i);
      }
      for (let i = 0; i < 12; i++) { // large soft lights
        const b = BITS[i], X = ((b.q * 2300 + (i % 2 * 2 - 1) * 9 * t + 30 * sin(t * .3 + i)) % 2300 + 2300) % 2300 - 190, Y = ((b.r * 1400 - 11 * t + 20 * sin(t * .4 + i * 2)) % 1400 + 1400) % 1400 - 160, k = 1 - exp(-(((X - 960) / 700) ** 4 + ((Y - 540) / 420) ** 4)), r = (20 + 46 * b.d) * K;
        c.setTransform(r, 0, 0, r, X * K, Y * K); c.globalAlpha = f * k * (.20 + .08 * sin(t * .7 + i)) * (1 + .7 * ease(92, 95, t)); c.drawImage(glimmer, -1, -1, 2, 2);
      }
      for (const [t0, cx, cy, r0, far, bits, z] of BURSTS) {
        const d = t - t0;
        if (d < 0 || d >= 5.5) continue;
        for (let i = 0; i < bits.length; i += lite) {
          const b = bits[i]; if (d > b.l) continue;
          const D = r0 + far * b.s * (1 - exp(-d * 1.35));
          flake(cx + D * cos(b.a) + 14 * sin(d * 1.7 + b.a * 3), cy + D * sin(b.a) * .86 - 10 * d + 9 * d * d, (3 + 7.5 * b.z ** 2) * z, b.a + d, d * (1.4 + 2.4 * b.v) + b.a * 2, min(1, d * 9) * (1 - ease(b.l * .4, b.l, d)) * .95, .8, i + 300);
        }
      }
      for (const s of STREAMS) {
        const d = t - s.t0;
        if (d < 0 || d >= s.span + 4.8) continue;
        for (let i = 0; i < s.bits.length; i += lite) {
          const b = s.bits[i], e = d - b.k * s.span; if (e <= 0 || e >= b.l) continue;
          const [x, y] = s.path(b.k), w = s.spread * (.35 + 2.9 * (1 - exp(-e * .75)));
          flake(x + b.gx * w + 110 * (1 - exp(-e * 1.1)) + 8 * sin(e * 2 + b.p), y + b.gy * w * .95 + 5 * e * e + 8 * sin(e * 1.6 + b.p), 2.8 + 8 * b.z ** 2, b.p + e, e * (1.3 + 2 * b.z) + b.p, min(1, e * 6) * (1 - ease(b.l * .4, b.l, e)) * .95, .8, b.i);
        }
      }
      if (t > 93.4 && t < 100) for (let i = 0; i < 380; i += lite) { // out of the chandelier
        const b = SHOWER[i], e = t - 93.4 - b.k; if (e <= 0 || e >= 3.4) continue;
        flake(960 + b.x * 250 * (1 + .8 * e) + 16 * sin(e * 1.5 + b.p), 150 + 230 * b.y + 70 * e + 34 * e * e, 3 + 7.5 * b.z ** 2, b.p + e, e * (1.3 + 2 * b.z) + b.p, min(1, e * 4) * (1 - ease(1.9, 3.4, e)) * (1 - .75 * ease(96, 96.8, t)), 1, i + 9000);
      }
      c.restore();
    }

    // ---------- One picture of the film ----------
    function render(t) {
      now = t = clamp(t, 0, LENGTH - .01);
      if (!buf) return;
      for (const s of shots) clip(s.id, t, t >= s.a - .05 && t < s.b + (s.print ? .15 : .5));
      const i = EDGES.findIndex(x => t < x) - 1, d = t - EDGES[i], k = i && d < CROSS[i] ? ease(0, CROSS[i], d) : 1, words = [];
      hits = [];
      const draw = (c, n, w) => { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; base(c); SCENES[n](c, t, (key, a, ...o) => words.push([key, a * w, ...o])); };
      if (k < 1) { draw(main, i - 1, 1 - k); hits = []; draw(buf, i, k); main.setTransform(1, 0, 0, 1, 0, 0); main.globalAlpha = k; main.drawImage(buf.canvas, 0, 0); main.globalAlpha = 1; } else draw(main, i, 1);
      base(main); confetti(main, t); base(main);
      for (const [key, a, colour, halo = '', strength = 1, dy = 0] of words) text(main, key, a, colour, halo, strength, dy);
      main.save(); main.translate(960, 540); main.scale(1200, 700);
      const g = main.createRadialGradient(0, 0, .59, 0, 0, 1.12); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(0,0,0,.035)'); g.addColorStop(1, 'rgba(0,0,0,.09)'); main.fillStyle = g; main.fillRect(-1, -1, 2, 2); main.restore();
      const dark = 1 - ease(.1, 1.5, t) * (1 - ease(142.6, 143.7, t));
      if (dark > 0) { main.fillStyle = `rgba(0,0,0,${dark})`; main.fillRect(0, 0, W, H); }
    }

    // ---------- What the customer changes ----------
    // next: { slot: { url, view, video, dur, w, h, start, focus } } for the customer's own pictures.
    function setMedia(next) {
      media = next; shots = shotList(media);
      for (const id of SLOTS) {
        const m = media[id] || SAMPLES[id], h = holders[id] ||= {};
        if (!h.m || h.m.url !== m.url) {
          h.node?.remove?.(); h.node = null; h.haze = null;
          h.still = new Image(); h.still.onload = () => { h.cut = h.haze = null; again(); }; h.still.src = m.view || m.url;
          if (m.video) {
            const n = h.node = document.createElement('video');
            n.muted = true; n.playsInline = true; n.preload = 'auto'; n.src = m.url; clips.append(n);
            n.addEventListener('seeked', again); n.addEventListener('loadeddata', again);
          }
        }
        h.m = m; h.cut = null;
        const s = shots.find(x => x.id === id);
        if (s) h.p = place(s, m, m.focus);
      }
      render(now);
    }
    const startOf = (m, need) => m.start ?? max(0, (m.dur - need) / 2);
    function clip(id, t, on) {
      const h = holders[id], n = h.node;
      if (!h.m.video || !n) return;
      if (!on) { if (!n.paused) n.pause(); return; }
      const s = shots.find(x => x.id === id), want = min(startOf(h.m, s.b - s.a) + clamp(t - s.a, 0, s.b - s.a), h.m.dur - .05);
      if (running && want < h.m.dur - .1) {
        if (n.paused) { n.currentTime = want; n.play().catch(() => {}); } else if (abs(n.currentTime - want) > .35) n.currentTime = want;
      } else {
        if (!n.paused) n.pause();
        if (abs(n.currentTime - want) > .04 && !n.seeking) n.currentTime = want;
      }
    }
    const fresh = () => { for (const k of [...layers.keys()]) if (k !== 'logo') layers.delete(k); };
    let said = '';
    function setText(next, lines) {
      v = next; rows = lines;
      // Only redraw the words when one of them is different.
      const all = JSON.stringify([rows, ['groom', 'bride', 'groom_en', 'bride_en', 'gi', 'bi', 'gl', 'bl', 'title', 'f1', 'f2', 's1', 's2', 's3', 's4', 'cq', 'cl', 'date', 'time', 'venue', 'hall', 'closing', 'closing2'].map(k => v(k))]);
      if (all !== said) { said = all; fresh(); }
      render(now);
    }
    // { edit, started, focus }: whether the customer is editing, has begun, and which field is in use
    function setLook(next) {
      if (['edit', 'started', 'focus'].every(k => look[k] === next[k])) return;
      look = next; fresh(); again();
    }

    new ResizeObserver(size).observe(frame);
    setMedia({});
    size();
    return {
      length: LENGTH, load, setMedia, setText, setLook, render, fontsReady() { fresh(); render(now); },
      get time() { return now; },
      get shots() { return shots; },
      set running(x) { running = x; render(now); },
      shotAt: t => shots.find(s => t >= s.a && t < s.b),
      placeOf: id => holders[id].p,
      startOf: id => { const s = shots.find(x => x.id === id), m = media[id]; return m && m.video && s ? startOf(m, s.b - s.a) : 0; },
      // The field whose words are at this point of the 1920x1080 picture
      fieldAt: (x, y) => hits.findLast?.(h => x >= h[1] - 10 && x <= h[3] + 10 && y >= h[2] - 6 && y <= h[4] + 6)?.[0] || ''
    };
  };
  Object.assign(window.PledioRoyalFilm, { ART, SLOTS, SAMPLES, shotList, place, lowQuality });
})();
