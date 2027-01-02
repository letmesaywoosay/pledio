/**
 * Procedural White Calacatta Marble Canvas Generator
 * Uses 2D Gradient Noise + Strong 2-Stage Domain Warping with low-frequency octaves
 * to render 2-3 bold, sweeping diagonal primary veins with subtle champagne gold edges.
 * Cached as a single Data URL on load for 60fps scrolling.
 */
(function (global) {
  "use strict";

  let cachedDataUrl = null;

  function createNoise2D(seed) {
    const perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = (seed || 4219) >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    const grads = [
      [1, 1], [-1, 1], [1, -1], [-1, -1],
      [1, 0], [-1, 0], [0, 1], [0, -1]
    ];

    function fade(t) {
      return t * t * t * (t * (t * 6 - 15) + 10);
    }

    function lerp(a, b, t) {
      return a + t * (b - a);
    }

    return function noise2D(x, y) {
      const X = Math.floor(x) & 255;
      const Y = Math.floor(y) & 255;
      const xf = x - Math.floor(x);
      const yf = y - Math.floor(y);
      const u = fade(xf);
      const v = fade(yf);

      const aa = perm[perm[X] + Y] & 7;
      const ab = perm[perm[X] + Y + 1] & 7;
      const ba = perm[perm[X + 1] + Y] & 7;
      const bb = perm[perm[X + 1] + Y + 1] & 7;

      const x1 = lerp(
        grads[aa][0] * xf + grads[aa][1] * yf,
        grads[ba][0] * (xf - 1) + grads[ba][1] * yf,
        u
      );
      const x2 = lerp(
        grads[ab][0] * xf + grads[ab][1] * (yf - 1),
        grads[bb][0] * (xf - 1) + grads[bb][1] * (yf - 1),
        u
      );
      return lerp(x1, x2, v);
    };
  }

  function createFbm(noise, octaves, persistence) {
    return function fbm(x, y) {
      let total = 0;
      let amp = 0.5;
      let freq = 1.0;
      let norm = 0;
      for (let i = 0; i < octaves; i++) {
        total += noise(x * freq, y * freq) * amp;
        norm += amp;
        amp *= persistence;
        freq *= 2.02;
      }
      return total / norm;
    };
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function renderToDataURL(opts) {
    if (cachedDataUrl && !(opts && opts.force)) return cachedDataUrl;

    const w = (opts && opts.width) || 430;
    const h = (opts && opts.height) || 764;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const noise = createNoise2D((opts && opts.seed) || 20270522);
    // Low-frequency 3-octave fBM with low persistence (0.36) to suppress busy high-frequency speckles
    const fbm = createFbm(noise, 3, 0.36);

    const img = ctx.createImageData(w, h);
    const data = img.data;

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const nx = x / w;

        // Subtle alabaster white base gradient (#FAF9F7 -> #F4F2EE)
        const baseT = nx * 0.45 + ny * 0.55;
        let r = 250 - baseT * 6;
        let g = 249 - baseT * 7;
        let b = 247 - baseT * 9;

        // Strong 2-stage Domain Warping
        const px = nx * 1.45;
        const py = ny * 2.15;

        const qx = fbm(px, py);
        const qy = fbm(px + 5.2, py + 1.3);

        const warp1 = 1.9;
        const rx = fbm(px + warp1 * qx + 1.7, py + warp1 * qy + 9.2);
        const ry = fbm(px + warp1 * qx + 8.3, py + warp1 * qy + 2.8);

        // Sweeping diagonal coordinate: wider, calmer primary veins with more breathing room
        const diag = nx * 0.78 + ny * 0.62;
        const phase = diag * Math.PI * 1.85 + rx * 2.35 + qy * 0.85;
        const s = Math.abs(Math.sin(phase));

        // Primary Vein: soft diffused mineral halo + gentle core
        const halo = Math.pow(1 - s, 1.8);
        const core = Math.pow(1 - s, 4.2);

        // Blend light warm alabaster-grey (188, 184, 178) and cool grey (178, 181, 186)
        const toneMix = smoothstep(-0.35, 0.35, ry);
        const veinR = 188 * (1 - toneMix) + 178 * toneMix;
        const veinG = 184 * (1 - toneMix) + 181 * toneMix;
        const veinB = 178 * (1 - toneMix) + 186 * toneMix;

        const greyAlpha = Math.min(0.14, halo * 0.065 + core * 0.095);
        r = r * (1 - greyAlpha) + veinR * greyAlpha;
        g = g * (1 - greyAlpha) + veinG * greyAlpha;
        b = b * (1 - greyAlpha) + veinB * greyAlpha;

        // Subtle Champagne Gold Vein (#C5A880) glinting along vein pockets
        const rimMask = smoothstep(0.05, 0.09, s) * (1 - smoothstep(0.09, 0.15, s));
        const goldPocket = smoothstep(-0.15, 0.28, qx + ry * 0.5);
        const goldAlpha = rimMask * goldPocket * 0.16;

        if (goldAlpha > 0.002) {
          r = r * (1 - goldAlpha) + 197 * goldAlpha;
          g = g * (1 - goldAlpha) + 168 * goldAlpha;
          b = b * (1 - goldAlpha) + 128 * goldAlpha;
        }

        const idx = (y * w + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);

    // Bookmatch vertically (top: normal, bottom: mirrored) for seamless repeat-y scrolling
    const bmCanvas = document.createElement("canvas");
    bmCanvas.width = w;
    bmCanvas.height = h * 2;
    const bmCtx = bmCanvas.getContext("2d");
    if (bmCtx) {
      bmCtx.drawImage(canvas, 0, 0);
      bmCtx.save();
      bmCtx.translate(0, h * 2);
      bmCtx.scale(1, -1);
      bmCtx.drawImage(canvas, 0, 0);
      bmCtx.restore();
      cachedDataUrl = bmCanvas.toDataURL("image/png");
    } else {
      cachedDataUrl = canvas.toDataURL("image/png");
    }
    return cachedDataUrl;
  }

  function applyTo(el, opts) {
    if (!el) return "";
    const url = renderToDataURL(opts);
    if (url) {
      el.style.backgroundImage = `url(${url})`;
    }
    return url;
  }

  global.CalacattaMarble = {
    renderToDataURL: renderToDataURL,
    applyTo: applyTo
  };
})(window);
