// The film '오늘, 개봉' drawn live in the browser, for pledio_cinema.html.
// The scene times, positions and movements are the same as in the tool that makes the final file
// (render.py, slots.py, text.py and plan() in prep.py), so change them in both places.
// After changing this file, raise ?v= in pledio_cinema.html.
(function () {
  const ART = './assets/cinema/film/';
  // The film is a 1920x804 picture inside a 1920x1080 frame, starting at y = 138.
  const TOP = 138, W = 1920, H = 804, LENGTH = 144;
  const SERIF = "'Noto Serif KR',serif", LATIN = "'EB Garamond','Noto Serif KR',serif", SANS = "'SUIT Variable',sans-serif", NARROW = "'League Gothic',sans-serif";
  const IVORY = '#F1E9DA', INK = '#1B1512', GREEN = '#22332C', DIM = '#C9BFAC';

  // Corners of the screens and the poster frame in the background pictures.
  const QUADS = {
    groom: [[828, 285], [1496, 162], [1496, 664], [832, 619]],
    bride: [[424, 162], [1092, 285], [1088, 619], [424, 664]],
    couple: [[536, 234], [1387, 234], [1386, 650], [538, 650]],
    poster: [[1091, 132], [1427, 132], [1427, 652], [1091, 652]]
  };
  const SEASONS = [1, 2, 3, 4].flatMap(j => [1, 2, 3, 4].map(i => `season${j}_${i}`));
  const FIRST = ['first1', 'first2', 'first3', 'first4'];
  const QUIET = ['quiet', 'quiet2'];
  const CLIMAX = Array.from({ length: 10 }, (_, i) => 'climax' + (i + 1));
  const SLOTS = ['groom', 'bride', 'couple', ...FIRST, ...SEASONS, ...QUIET, ...CLIMAX, 'poster'];
  // Until a customer adds a picture, its place shows a plain picture that says so.
  const SAMPLES = Object.fromEntries(SLOTS.map(id => [id, {
    sample: true, dy: 0, ...(id === 'poster' ? { url: `${ART}empty_poster.webp`, w: 1280, h: 1920 } : { url: `${ART}${{ groom: 'empty_big', bride: 'empty_big', couple: 'empty_title' }[id] || 'empty'}.webp`, w: 1920, h: 1080 })
  }]));

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const ease = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function el(parent, tag, css, cls) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (cls) e.className = cls;
    parent.appendChild(e);
    return e;
  }
  const BOX = 'position:absolute;left:0;top:0;width:1920px;height:1080px;';

  function quadSize(q) {
    const w = Math.max(q[1][0] - q[0][0], q[2][0] - q[3][0]), h = Math.max(q[3][1] - q[0][1], q[2][1] - q[1][1]);
    return { a: w / h, w: 800 * w / h, h: 800, seen: h };
  }
  // A CSS matrix that puts a w x h box onto four corners.
  function toQuad(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, k = (dx1 * sy - sx * dy1) / d;
    return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].join(',')})`;
  }

  // Which picture is on screen when. With fewer pictures the ones that are left stay longer.
  function shotList(media) {
    const out = [], quad = (id, a, b) => out.push({ id, a, b, quad: true });
    const full = (id, a, b, z0, z1, cx, cy, dx) => out.push({ id, a, b, z0, z1, cx, cy, dx });
    const own = (ids, min) => {
      const mine = ids.filter(id => media[id]);
      return !mine.length ? ids : ids.filter(id => media[id] || (mine.length < min && id === ids.find(x => !media[x])));
    };
    quad('groom', 20, 28); quad('bride', 28, 36); quad('couple', 36, 44); quad('poster', 96, 108);
    const first = own(FIRST, 1);
    first.forEach((id, i) => { const s = 8 / first.length; full(id, 48 + s * i, 48 + s * (i + 1), 1.05, 1.11, 960, 520, i % 2 ? -14 : 0); });
    const drift = [18, 0, -24, 14, 0, -16, 12, 0];
    for (let j = 0; j < 4; j++) {
      const g = own([1, 2, 3, 4].map(n => `season${j + 1}_${n}`), 1), s = 4 / g.length;
      g.forEach((id, i) => {
        const k = 4 * j + i, z = k % 2 ? [1.095, 1.05] : [1.05, 1.095];
        full(id, 56 + 4 * j + s * i, 56 + 4 * j + s * (i + 1), z[0], z[1], 960, 470, drift[k % drift.length]);
      });
    }
    const quiet = own(QUIET, 1);
    quiet.forEach((id, i) => { const s = 4 / quiet.length; full(id, 76 + s * i, 76 + s * (i + 1), 1.02, 1.06, 960, 560, 0); });
    const big = own(CLIMAX, 2);
    const cut = { 2: [80, 88, 96], 3: [80, 84, 88, 96], 4: [80, 84, 88, 92, 96] }[big.length] || Array.from({ length: big.length + 1 }, (_, i) => 80 + 16 * i / big.length);
    big.forEach((id, i) => full(id, cut[i], cut[i + 1], 1.04, 1.11, 960, 480, i % 3 === 2 ? 16 : 0));
    return out;
  }

  // Where a picture goes, from its size and the point to keep in view (0 to 1, both ways).
  // `x` and `y` are the ranges in which moving that point still changes something.
  function place(shot, m, focus) {
    const iw = m.w, ih = m.h, A = iw / ih, f = focus || [.5, .42], none = [.5, .5];
    const cut = (w, h, ty) => ({
      w, h, x0: clamp(f[0] * iw - w / 2, 0, iw - w), y0: clamp(f[1] * ih - h * ty, 0, ih - h),
      x: iw - w > 1 ? [w / 2 / iw, 1 - w / 2 / iw] : none, y: ih - h > 1 ? [h * ty / ih, (ih - h + h * ty) / ih] : none
    });
    if (shot.quad) {
      const s = quadSize(QUADS[shot.id]), wide = A > s.a, c = cut(wide ? ih * s.a : iw, wide ? ih : iw / s.a, m.sample ? .5 : .42);
      if (m.sample) c.y0 = (ih - c.h) * (shot.id === 'poster' ? .3 : .5);
      return { mode: 'quad', ...c, seen: c.w, perX: c.w / iw / (s.seen * s.a), perY: c.h / ih / s.seen };
    }
    if (A < 1.15) {
      const a = Math.max(A, .95), c = cut(Math.min(iw, ih * a), Math.min(ih, iw / a), .42);
      return { mode: 'card', ...c, seen: c.h / .95, perX: c.w / iw / (852 * a), perY: c.h / ih / 852 };
    }
    const w = A > 16 / 9 + .01 ? ih * 16 / 9 : iw, c = cut(w, ih, .42), tall = W * ih / w, z = Math.max(shot.z0, shot.z1), cy = shot.cy;
    const range = [shot.z0, shot.z1], lo = Math.max(...range.map(q => 942 - tall * q - cy * (1 - q))), hi = Math.min(...range.map(q => TOP - cy * (1 - q)));
    const target = focus ? 340 : 372, at = dy => (target + TOP - dy - cy * (1 - z)) / (tall * z);
    const dy = m.sample ? m.dy : clamp(target - (f[1] * tall * z + cy * (1 - z) - TOP), lo, hi);
    return { mode: 'whole', ...c, dy, tall, y: hi - lo > 1 ? [at(hi), at(lo)] : none, seen: w, perX: w / iw / W, perY: 1 / (tall * z) };
  }
  // The same limits as in prep.py.
  function lowQuality(shot, m) {
    const p = place(shot, m);
    return p.seen < { quad: 520, card: 640, whole: 1200 }[p.mode];
  }

  function text(x, y, size, font, anchor, value, key, o = {}) {
    return `<text x="${x}" y="${y}" font-size="${size}" font-family="${font}" text-anchor="${anchor}" fill="${o.color || IVORY}" font-weight="${o.weight || 500}" letter-spacing="${o.gap || 0}"${o.max ? ` data-max="${o.max}"` : ''}${key ? ` data-k="${key}"` : ''} class="${o.color === INK ? 'ink ' : ''}${key && value.example ? 'ex' : ''}">${esc(value.text ?? value)}</text>`;
  }

  // v(key) gives { text, example } for a field. rows are the credit lines.
  function layers(v, rows) {
    const plain = t => ({ text: t }), join = (...k) => ({ text: k.map(x => v(x).text).join(' · '), example: k.every(x => v(x).example) });
    const names = join('groom', 'bride'), seat = v('met');
    // 761 and 1480 are the middles of the two parts of the ticket, cy is its middle from top to bottom.
    const ticket = (k, cy) => {
      const X = x => x === 800 ? 761 : 1480, Y = y => cy + (y - 540) * k;
      return text(X(800), Y(480), 64 * k, SERIF, 'middle', names, 'groom', { color: INK, weight: 600, gap: 4 * k, max: 820 * k })
        + text(X(800), Y(580), 40 * k, SANS, 'middle', { text: `${v('date').text}  ${v('time').text}`, example: v('date').example }, 'date', { color: INK, gap: 2 * k })
        + text(X(800), Y(646), 40 * k, SANS, 'middle', v('venue'), 'venue', { color: INK, gap: 2 * k, max: 820 * k })
        + text(X(1430), Y(470), 46 * k, SANS, 'middle', { text: `${seat.text[0]}열`, example: seat.example }, 'met', { color: INK, weight: 600, gap: 2 })
        + text(X(1430), Y(610), 124 * k, LATIN, 'middle', { text: seat.text[1], example: seat.example }, 'met', { color: INK });
    };
    const person = (x, who, line, max) => [
      text(x, 342, 34, SANS, 'start', plain('주연'), '', { gap: 6 }) + text(x, 464, 84, SERIF, 'start', v(who), who, { weight: 600, gap: 10, max })
        + text(x, 522, 36, LATIN, 'start', v(who + '_en'), who + '_en', { gap: 4, max }),
      text(x, 612, 38, SANS, 'start', v(line), line, { max })
    ];
    const caption = k => text(960, 884, 46, SANS, 'middle', v(k), k, { gap: 1, max: 1500 });
    const [groomA, groomB] = person(130, 'groom', 'gl', 560), [brideA, brideB] = person(1420, 'bride', 'bl', 450);
    return {
      cast: text(960, 664, 42, SANS, 'middle', { text: names.text + ' 주연' }, '', { gap: 4, max: 1300 }),
      quietPhone: text(960, 765, 38, SANS, 'middle', plain('휴대폰은 진동으로 바꿔 주세요')),
      ticket: ticket(1.15, 540), torn: ticket(1.15, 478),
      once: text(960, 908, 46, SERIF, 'middle', plain('세상에 단 한 번 상영되는 영화'), '', { gap: 3 }),
      groomA, groomB, brideA, brideB,
      title: text(962, 482, 112, SERIF, 'middle', v('title'), 'title', { weight: 600, gap: 12, max: 740 }),
      cf: caption('cf'), s1: caption('s1'), s2: caption('s2'), s3: caption('s3'), s4: caption('s4'), cq: caption('cq'), cl: caption('cl'),
      poster: text(1259, 577, 46, SERIF, 'middle', v('title'), 'title', { weight: 600, gap: 4, max: 300 })
        + text(1259, 621, 34, NARROW, 'middle', plain(`${v('groom_en').text}   ${v('bride_en').text}`.toUpperCase()), '', { weight: 400, gap: 2, max: 300 }),
      openLabel: text(180, 345, 40, SANS, 'start', plain('개봉일'), '', { weight: 600, gap: 4 }),
      openDate: text(180, 470, 116, LATIN, 'start', v('date'), 'date', { weight: 400, gap: 4 }),
      stub: `<g transform="rotate(8 1300 545)">${text(1302, 482, 46, SANS, 'middle', { text: `${seat.text[0]}열`, example: seat.example }, 'met', { color: INK, weight: 600, gap: 2 })}${text(1302, 622, 124, LATIN, 'middle', { text: seat.text[1], example: seat.example }, 'met', { color: INK })}</g>`,
      time: text(130, 395, 110, SERIF, 'start', v('time'), 'time', { weight: 600, gap: 4, max: 860 }),
      place: text(130, 520, 56, SERIF, 'start', v('venue'), 'venue', { gap: 3, max: 860 }) + text(130, 596, 56, SERIF, 'start', v('hall'), 'hall', { gap: 3, max: 860 }),
      here: text(130, 740, 42, SANS, 'start', plain('지금 계신 이곳에서 상영합니다')),
      closing: text(960, 570, 82, SERIF, 'middle', v('closing'), 'closing', { color: GREEN, weight: 600, gap: 4, max: 1200 }),
      credits: rows.map(([a, b, key, example], i) => text(870, 60 + 58 * i, 34, SANS, 'end', { text: a }, '', { color: DIM, gap: 2, max: 640 })
        + text(930, 60 + 58 * i, 42, SERIF, 'start', { text: b, example }, key, { gap: 3, max: 860 })).join('')
    };
  }

  // Shrinks long lines to their space, like text.py.
  function fit(svg) {
    svg.querySelectorAll('[data-max]').forEach(t => {
      const w = t.getComputedTextLength(), max = Number(t.dataset.max);
      if (w > max) for (const a of ['font-size', 'letter-spacing']) t.setAttribute(a, t.getAttribute(a) * max / w);
    });
  }

  window.PledioCinemaFilm = function (frame) {
    const world = el(frame, 'div', `position:absolute;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden;transform-origin:0 0;background:#000`);
    const root = el(world, 'div', BOX + `top:-${TOP}px`);
    const resize = () => { world.style.transform = `scale(${frame.clientWidth / W})`; };
    new ResizeObserver(resize).observe(frame);
    resize();

    const shown = new Map(), svgs = {}, pictures = [];
    const show = (e, a = 1) => {
      const v = Math.round(clamp(a, 0, 1) * 1000) / 1000;
      if (shown.get(e) === v) return;
      shown.set(e, v);
      e.style.visibility = v ? 'visible' : 'hidden';
      e.style.opacity = v;
    };
    const cam = (e, z = 1, cx = 960, cy = 540, dx = 0, dy = 0) => { e.style.transform = `translate(${cx * (1 - z) + dx}px,${cy * (1 - z) + dy}px) scale(${z})`; };
    const scene = () => el(root, 'div', BOX + 'visibility:hidden');
    const layer = (parent, css = '') => el(parent, 'div', BOX + 'transform-origin:0 0;' + css);
    const picture = (parent, name, css = '') => {
      const i = el(parent, 'img', BOX + css);
      i.alt = ''; i.draggable = false; i.dataset.src = `${ART}${name}.webp`;
      pictures.push(i);
      return i;
    };
    const shade = (parent, css = 'background:#000') => el(parent, 'div', BOX + css + ';visibility:hidden;pointer-events:none');
    const words = (parent, key, height = 1080) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', `0 0 1920 ${height}`);
      s.style.cssText = BOX + `height:${height}px;visibility:hidden;overflow:visible`;
      parent.appendChild(s);
      return svgs[key] = s;
    };
    // Opacity on a parent also hides its children, but "visibility" does not when a child sets its own.
    const group = () => { const g = scene(); g.style.display = 'none'; return g; };

    // Opening
    const g0 = group(), c0 = layer(g0); picture(c0, 'p01');
    const d0 = shade(g0), r0 = shade(g0, 'background:radial-gradient(ellipse 900px 330px at 960px 578px,#000,transparent)');
    const logo = el(g0, 'img', 'position:absolute;left:750px;top:520px;width:420px;transform:translateY(-50%);visibility:hidden'); logo.alt = ''; logo.dataset.src = ART + 'logo.webp'; pictures.push(logo);
    words(g0, 'cast'); words(g0, 'quietPhone').setAttribute('data-guide', ''); // hidden when the guide is in front
    // Ticket, then tearing it
    const g1 = group(), c1 = layer(g1); picture(c1, 'p02'); words(c1, 'ticket'); const d1 = shade(g1);
    const g2 = group(), c2 = layer(g2);
    // The velvet beside the ticket, seen through the gap after tearing
    picture(c2, 'p02', 'transform:translateX(1262px);filter:brightness(.45)');
    const jag = [], half = side => {
      const h = layer(c2, 'transform-origin:1282px 150px');
      picture(h, 'p03', 'top:-62px');
      h.style.clipPath = `polygon(${side ? '1960px -200px' : '-40px -200px'},1282px -200px,${jag.join()},1282px 1300px,${side ? '1960px 1300px' : '-40px 1300px'})`;
      return h;
    };
    for (let y = 161, s = 7; y <= 797; y += 11) { s = (s * 73 + 41) % 101; jag.push(`${(1282 + (s - 50) * .22 + 9 * Math.sin(y / 60)).toFixed(1)}px ${y}px`); }
    const tornL = half(0), tornR = half(1); words(tornL, 'torn'); const tornCopy = words(tornR, 'tornR');
    el(g2, 'div', BOX + 'background:linear-gradient(transparent 795px,rgba(0,0,0,.92) 865px)'); words(g2, 'once');

    // The slot's own frame. The picture or clip inside is set by setMedia().
    const holders = {};
    const quadHolder = (parent, id, extra) => {
      const s = quadSize(QUADS[id]);
      const back = el(parent, 'div', `position:absolute;left:0;top:0;width:${s.w}px;height:${s.h}px;overflow:hidden;transform-origin:0 0;background:#040404;transform:${toQuad(s.w, s.h, QUADS[id])}`);
      const box = el(back, 'div', 'position:absolute;inset:0;overflow:hidden');
      if (extra) el(back, 'div', 'position:absolute;inset:0;' + extra);
      holders[id] = { box, size: s };
      return box;
    };
    const screenScene = (id, art) => {
      const g = group(), c = layer(g); picture(c, art); const d = shade(c);
      return { g, c, d, photo: quadHolder(c, id) };
    };
    const g3 = screenScene('groom', 'p04'); words(g3.g, 'groomA'); words(g3.g, 'groomB');
    const g4 = screenScene('bride', 'p05'); words(g4.g, 'brideA'); words(g4.g, 'brideB');
    const g5 = screenScene('couple', 'p06'); words(g5.c, 'title');
    // Lens
    const g6 = group(), c6 = layer(g6); picture(c6, 'p07'); const d6 = shade(g6), glow = shade(g6, 'background:radial-gradient(ellipse 560px 420px at 950px 540px,#F1E9DA 20%,transparent);transform-origin:950px 540px');
    // Full-width pictures
    const g7 = group();
    SLOTS.filter(id => !QUADS[id]).forEach(id => { holders[id] = { box: layer(g7, 'visibility:hidden') }; });
    el(g7, 'div', BOX + 'background:radial-gradient(ellipse 1500px 740px at 960px 540px,transparent 55%,rgba(0,0,0,.24))');
    const capShade = shade(g7, 'background:linear-gradient(transparent 578px,rgba(0,0,0,.8) 908px)');
    ['cf', 's1', 's2', 's3', 's4', 'cq', 'cl'].forEach(k => words(g7, k));
    // Ticket stubs, poster, guide
    const g8 = group(), c8 = layer(g8); picture(c8, 'p09'); const d8 = shade(g8);
    const g9 = group(), c9 = layer(g9); picture(c9, 'p10'); quadHolder(c9, 'poster', 'background:linear-gradient(transparent 60%,rgba(0,0,0,.88) 84%)'); words(c9, 'poster'); words(g9, 'openLabel'); words(g9, 'openDate');
    const g10 = group(), c10 = layer(g10); picture(c10, 'p11'); words(c10, 'stub'); words(g10, 'time'); words(g10, 'place'); words(g10, 'here');
    // Credits
    const g11 = group(); picture(g11, 'p12');
    const roll = el(g11, 'div', `position:absolute;left:0;top:${TOP}px;width:1920px;height:${H}px;overflow:hidden;-webkit-mask-image:linear-gradient(transparent 14px,#000 64px,#000 478px,transparent 528px);mask-image:linear-gradient(transparent 14px,#000 64px,#000 478px,transparent 528px)`);
    words(roll, 'credits');
    // Doors
    const g12 = group(), c12 = layer(g12); picture(c12, 'p13');
    const light = el(c12, 'div', 'position:absolute;left:779px;top:304px;width:362px;height:548px;background:#FFEBCC;visibility:hidden');
    const door = side => {
      const x = side ? 960 : 779, b = el(c12, 'div', `position:absolute;left:${x}px;top:304px;width:181px;height:548px;overflow:hidden;visibility:hidden;transform-origin:${side ? 181 : 0}px 256px`);
      picture(b, 'p13', `left:-${x}px;top:-304px`);
      return b;
    };
    const doorL = door(0), doorR = door(1), burst = shade(c12, 'background:radial-gradient(ellipse 1100px 800px at 960px 575px,#FFD69E,transparent)');
    const paper = shade(g12, 'background:#E9DFCC'); words(g12, 'closing');
    // Over everything
    const leak = shade(root, 'background:linear-gradient(90deg,rgba(255,173,92,.95),rgba(255,173,92,.35) 18%,transparent 42%);mix-blend-mode:screen');
    const flash = shade(root, 'background:#F1E9DA'), black = shade(root);
    const groups = [g0, g1, g2, g3.g, g4.g, g5.g, g6, g7, g8, g9, g10, g11, g12];

    let media = {}, shots = [], lines = 0, now = 0, running = false, hasCaption = {};

    function load() {
      return Promise.all(pictures.map(i => {
        if (!i.dataset.src) return null;
        i.src = i.dataset.src;
        delete i.dataset.src;
        return i.decode().catch(() => {});
      }));
    }

    function layout(id) {
      const h = holders[id], shot = shots.find(s => s.id === id);
      if (!h.node || !shot) return;
      const p = place(shot, h.m, h.m.focus), put = (n, k, x, y) => { n.style.cssText = `position:absolute;max-width:none;left:${x - p.x0 * k}px;top:${y - p.y0 * k}px;width:${h.m.w * k}px;height:${h.m.h * k}px`; };
      h.p = p;
      if (p.mode === 'quad') put(h.node, h.size.w / p.w, 0, 0);
      else if (p.mode === 'whole') { h.back?.remove(); h.back = null; h.box.appendChild(h.node); put(h.node, W / p.w, 0, 0); }
      else {
        const k = 852 / p.h, w = p.w * k;
        if (!h.back) {
          h.back = el(h.box, 'div', BOX + 'overflow:hidden;background:#111');
          const blur = el(h.back, 'img', 'position:absolute;left:-5%;top:-5%;width:110%;height:110%;max-width:none;object-fit:cover;object-position:50% 6%;filter:blur(38px) brightness(.55)');
          blur.alt = ''; blur.src = h.m.view || h.m.url;
          h.card = el(h.back, 'div', 'position:absolute;overflow:hidden;top:114px;height:852px;box-shadow:0 0 60px 20px rgba(0,0,0,.45)');
          h.card.appendChild(h.node);
        }
        h.card.style.left = (W - w) / 2 + 'px'; h.card.style.width = w + 'px';
        put(h.node, k, 0, 0);
      }
    }

    // next: { slot: { url, view, video, dur, w, h, start, focus } } for the customer's own pictures.
    function setMedia(next) {
      media = next;
      shots = shotList(media);
      for (const id of SLOTS) {
        const h = holders[id], m = media[id] || SAMPLES[id];
        if (!h.m || h.m.url !== m.url) {
          h.box.replaceChildren(); h.back = null;
          const n = document.createElement(m.video ? 'video' : 'img');
          if (m.video) { n.muted = true; n.playsInline = true; n.preload = 'metadata'; if (m.view) n.poster = m.view; } else { n.alt = ''; n.draggable = false; }
          n.src = m.url;
          h.node = n; h.box.appendChild(n);
        }
        h.m = m;
        layout(id);
      }
      render(now);
    }

    function setText(v, rows) {
      const L = layers(v, rows);
      L.tornR = L.torn;
      lines = rows.length;
      hasCaption = Object.fromEntries(['cf', 's1', 's2', 's3', 's4', 'cq', 'cl'].map(k => [k, Boolean(v(k).text)]));
      for (const [k, html] of Object.entries(L)) if (svgs[k].dataset.html !== html) { svgs[k].dataset.html = html; svgs[k].innerHTML = html; svgs[k].dataset.fit = ''; }
      refit();
      render(now);
    }
    // Text can only be measured while its scene is displayed.
    function refit() {
      for (const s of Object.values(svgs)) if (!s.dataset.fit && s.getBoundingClientRect().width) { fit(s); s.dataset.fit = '1'; }
    }
    function fontsReady() {
      for (const s of Object.values(svgs)) { s.innerHTML = s.dataset.html || ''; s.dataset.fit = ''; }
      refit();
    }

    const startOf = (m, need) => m.start ?? Math.max(0, (m.dur - need) / 2);
    function clip(id, t, on) {
      const h = holders[id], n = h.node;
      if (!h.m.video) return;
      if (!on) { if (!n.paused) n.pause(); return; }
      const s = shots.find(x => x.id === id), want = Math.min(startOf(h.m, s.b - s.a) + clamp(t - s.a, 0, s.b - s.a), h.m.dur - .05);
      if (running && want < h.m.dur - .1) {
        if (n.paused) { n.currentTime = want; n.play().catch(() => {}); } else if (Math.abs(n.currentTime - want) > .35) n.currentTime = want;
      } else {
        if (!n.paused) n.pause();
        if (Math.abs(n.currentTime - want) > .04 && !n.seeking) n.currentTime = want;
      }
    }

    function lit(s, id, t, a, b, cx, cy) {
      const k = ease(a + .15, a + 1, t) * (1 - ease(b - .45, b - .02, t));
      show(s.photo, k); show(s.d, 1 - (.34 + .58 * k));
      cam(s.c, 1 + .045 * (t - a) / (b - a), cx, cy);
    }

    function render(t) {
      now = t = clamp(t, 0, LENGTH - .01);
      const at = t < 8 ? g0 : t < 16 ? g1 : t < 20 ? g2 : t < 28 ? g3.g : t < 36 ? g4.g : t < 44 ? g5.g : t < 48 ? g6 : t < 72 ? g7 : t < 76 ? g8 : t < 96 ? g7 : t < 108 ? g9 : t < 116 ? g10 : t < 132 ? g11 : g12;
      let changed = false;
      for (const g of groups) { const d = g === at ? 'block' : 'none'; if (g.style.display !== d) { g.style.display = d; changed = true; } }
      show(at);
      if (changed) refit();
      let fl = 0, bl = 0, lk = 0, lkSide = 0;
      if (at === g0) {
        const on = t < 1 ? 0 : t < 1.08 ? .75 : t < 1.2 ? .15 : t < 1.29 ? .9 : t < 1.38 ? .45 : Math.min(1, .7 + .3 * (t - 1.38) / .5);
        cam(c0, 1.02 + .035 * t / 8, 960, 500); show(d0, .95 * (1 - on)); show(r0, ease(2.8, 4, t) * .5);
        show(logo, ease(3, 4, t)); show(svgs.cast, ease(3.9, 4.8, t)); show(svgs.quietPhone, ease(3, 3.8, t) * (1 - ease(7.2, 7.7, t))); fl = ease(7.35, 8, t);
      } else if (at === g1) {
        cam(c1, 1 + .05 * (t - 8) / 8, 960, 541); show(svgs.ticket, ease(9, 11, t) * .92); show(d1, .45 * (1 - ease(8, 11, t))); fl = 1 - ease(8, 8.6, t);
      } else if (at === g2) {
        const u = Math.max(0, t - 18), an = 4.2 * ease(0, .42, u) + .8 * ease(.4, 2, u), mv = 130 * ease(.28, 1.1, u) + 14 * ease(1, 2, u);
        cam(c2, 1 + .02 * (t - 16) / 4, 960, 540, .8 * Math.sin(t * 7) * ease(17.2, 18, t) * (t < 18 ? 1 : 0));
        tornR.style.transform = `translate(${mv}px,${6 * ease(.3, 1.2, u)}px) rotate(${-an}deg)`; tornL.style.transform = `translateX(${-4 * ease(.2, 1.1, u)}px) rotate(${.35 * ease(0, .6, u)}deg)`;
        show(svgs.torn, .9); show(tornCopy, .9); show(svgs.once, ease(16.2, 16.8, t));
      } else if (at === g3.g || at === g4.g) {
        const a = at === g3.g ? 20 : 28, s = at === g3.g ? g3 : g4, k = at === g3.g ? 'groom' : 'bride', out = 1 - ease(a + 7.5, a + 7.9, t);
        lit(s, k, t, a, a + 8, at === g3.g ? 1160 : 760, 420); show(svgs[k + 'A'], ease(a + 1, a + 1.8, t) * out); show(svgs[k + 'B'], ease(a + 2.4, a + 3.2, t) * out);
      } else if (at === g5.g) {
        const k = ease(36.1, 37, t), e = ease(39.8, 40.5, t), u = clamp((t - 42.7) / 1.3, 0, 1);
        show(g5.photo, k * (1 - .74 * e)); show(g5.d, 1 - (.34 + .58 * k - .3 * e)); show(svgs.title, ease(40.4, 41.2, t));
        cam(g5.c, (1 + .03 * (t - 36) / 8) * (1 + 1.38 * u * u), 962, 442); bl = ease(43.55, 43.98, t);
      } else if (at === g6) {
        const w = ease(46.9, 47.95, t);
        cam(c6, 1 + .07 * (t - 44) / 4, 900, 530); show(d6, .9 * (1 - ease(44, 46.8, t))); show(glow, w * 1.25); glow.style.transform = `scale(${1 + 5 * w * w})`; fl = ease(47.4, 47.95, t);
      } else if (at === g7) {
        let cap = '', a = 0;
        if (t < 52) { cap = 'cf'; a = ease(48.7, 49.2, t) * (1 - ease(51.7, 52, t)); }
        else if (t >= 56 && t < 72) { const j = Math.floor((t - 56) / 4), s = 56 + 4 * j; cap = 's' + (j + 1); a = ease(s + .05, s + .35, t) * (1 - ease(s + 3.75, s + 4, t)); }
        else if (t >= 76 && t < 80) { cap = 'cq'; a = ease(76.8, 77.5, t); }
        else if (t >= 92) { cap = 'cl'; a = ease(92.8, 93.4, t) * (1 - ease(95.7, 96, t)); }
        if (!hasCaption[cap]) a = 0;
        for (const k of ['cf', 's1', 's2', 's3', 's4', 'cq', 'cl']) show(svgs[k], k === cap ? a : 0);
        show(capShade, a);
        if (t < 48.9) fl = 1 - ease(48, 48.9, t);
        const starts = [[51.6, .9, 1, .5], [55.8, 1.3, 0, .6], [59.8, 1.3, 1, .6], [63.8, 1.3, 0, .6], [67.8, 1.3, 1, .6], ...shots.filter(s => /^climax/.test(s.id)).map((s, i) => [s.a - .15, 1.8, i % 2, .75])];
        for (const [s0, d, side, g] of starts) if (t >= s0 && t < s0 + d) { lk = Math.sin(Math.PI * (t - s0) / d) ** 1.4 * g; lkSide = side; }
      } else if (at === g8) {
        cam(c8, 1 + .05 * (t - 72) / 4, 1110, 760); show(d8, 1 - (.35 + .65 * ease(72, 73, t)) * (1 - .35 * ease(74.6, 76, t)));
      } else if (at === g9) {
        const u = ease(96, 99.4, t), out = 1 - ease(107.3, 107.9, t);
        cam(c9, 2.3 - 1.3 * u + .03 * (t - 96) / 12, 1259 * (1 - u) + 960 * u, 392 * (1 - u) + 540 * u, -299 * (1 - u), 148 * (1 - u));
        show(svgs.poster); show(svgs.openLabel, ease(99.4, 100.2, t) * out); show(svgs.openDate, ease(100, 101, t) * out); bl = Math.max(1 - ease(96, 96.5, t), ease(107.4, 107.98, t));
      } else if (at === g10) {
        cam(c10, 1 + .04 * (t - 108) / 8, 1300, 560); show(svgs.stub, .92);
        show(svgs.time, ease(108.9, 109.6, t)); show(svgs.place, ease(109.7, 110.4, t)); show(svgs.here, ease(111, 111.8, t)); bl = Math.max(1 - ease(108, 108.8, t), ease(115.3, 115.95, t));
      } else if (at === g11) {
        const tall = 160 + 58 * lines;
        show(svgs.credits); svgs.credits.style.transform = `translateY(${468 - (386 + tall) * clamp((t - 116.7) / 14.6, 0, 1.1)}px)`; bl = Math.max(1 - ease(116, 117, t), ease(131.6, 131.98, t));
      } else {
        const o = ease(132.35, 135.3, t);
        cam(c12, 1 + .05 * ease(132, 136, t), 960, 500); [light, doorL, doorR].forEach(e => show(e, o > 0 ? 1 : 0)); show(burst, o * .62);
        doorL.style.transform = `perspective(566px) rotateY(${84 * o}deg)`; doorR.style.transform = `perspective(566px) rotateY(${-84 * o}deg)`;
        show(paper, ease(134.3, 136, t)); show(svgs.closing, ease(136.3, 137.1, t)); bl = Math.max(1 - ease(132, 132.5, t), ease(142, 143.6, t));
      }
      for (const s of shots) {
        const on = t >= s.a && t < s.b, h = holders[s.id];
        if (!s.quad) {
          show(h.box, on ? 1 : 0);
          if (on) { const u = (t - s.a) / (s.b - s.a); cam(h.box, s.z0 + (s.z1 - s.z0) * u, s.cx, s.cy, s.dx * (u - .5), h.p.dy || 0); }
        }
        clip(s.id, t, on);
      }
      for (const id of SLOTS) if (!QUADS[id] && !shots.some(s => s.id === id)) { show(holders[id].box, 0); clip(id, t, false); }
      show(leak, lk); if (lk) leak.style.transform = lkSide ? 'scaleX(-1)' : '';
      show(flash, fl); show(black, bl);
    }

    return {
      length: LENGTH, load, setMedia, setText, fontsReady, render,
      get time() { return now; },
      get shots() { return shots; },
      set running(v) { running = v; render(now); },
      shotAt: t => shots.find(s => t >= s.a && t < s.b),
      placeOf: id => holders[id].p,
      startOf: id => { const s = shots.find(x => x.id === id), m = media[id]; return m && m.video && s ? startOf(m, s.b - s.a) : 0; }
    };
  };
  Object.assign(window.PledioCinemaFilm, { ART, SLOTS, SAMPLES, shotList, place, lowQuality });
})();
