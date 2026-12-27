/* The couple's photo album, shared by the three invitation designs. One engine moves a position `p`
   (0 = first photo) by drag, keys or buttons; each design only decides where a photo sits at a given distance:
   book (Atelier Dorée) turns pages, screen (Najeon) unfolds like a folding screen, deck (Eleganza) deals prints. */
(() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const TEXT = {
    ko: { album: "사진첩", prev: "이전 사진", next: "다음 사진", close: "닫기", open: "크게 보기", photo: (i, n) => `사진 ${n}장 중 ${i}번째` },
    en: { album: "Photo album", prev: "Previous photo", next: "Next photo", close: "Close", open: "Enlarge", photo: (i, n) => `Photo ${i} of ${n}` }
  };
  const text = () => TEXT[document.documentElement.lang === "en" ? "en" : "ko"];
  const make = (tag, cls, attrs) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
    return node;
  };
  const arrow = (dir) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"}"/></svg>`;

  const LAYOUTS = {
    book: {
      width: 0.68,
      place({ card, i, d, p, n, W, w }) {
        const turn = clamp(-d, 0, 1);
        const depth = d > 0 ? Math.min(d, 3) : 0;
        const spine = W * (0.16 + 0.11 * clamp(p, 0, 1));
        card.style.transform = `translate3d(${spine + depth * 3}px, ${depth * 2}px, 0) perspective(${w * 6}px) rotateY(${-turn * 170}deg)`;
        card.style.zIndex = turn > 0.5 ? i + 1 : 2 * n - i;
        card.style.setProperty("--shade", (Math.sin(turn * Math.PI) * 0.42 + depth * 0.05).toFixed(3));
        card.style.visibility = d > 3.5 || d < -3.5 ? "hidden" : "visible";
      },
      stage({ stage, p, W, w }) {
        stage.style.setProperty("--spine", `${W * (0.16 + 0.11 * clamp(p, 0, 1))}px`);
        stage.style.setProperty("--opened", clamp(p, 0, 1).toFixed(3));
        stage.style.setProperty("--card", `${w}px`);
      }
    },
    screen: {
      width: 0.64,
      // Neighbouring panels share an edge, as the hinged panels of a folding screen do.
      place({ card, i, d, n, p, W, w }) {
        const FOLD = 62;
        const angle = (k) => clamp(k - p, -1, 1) * -FOLD;
        const rad = (deg) => deg * Math.PI / 180;
        const step = (a, b) => {
          const ra = rad(angle(a)), rb = rad(angle(b));
          return [w / 2 * (Math.cos(ra) + Math.cos(rb)), -w / 2 * (Math.abs(Math.sin(ra)) + Math.abs(Math.sin(rb)))];
        };
        const from = clamp(Math.floor(p), 0, n - 1), part = clamp(p - from, 0, 1);
        const place = (k) => {
          let x = 0, z = 0;
          for (let j = from; j < k; j++) { const s = step(j, j + 1); x += s[0]; z += s[1]; }
          for (let j = from; j > k; j--) { const s = step(j, j - 1); x -= s[0]; z += s[1]; }
          return [x, z];
        };
        const [x, z] = place(i), [cx, cz] = from + 1 < n ? place(from + 1) : [0, 0];
        card.style.transform = `translate3d(${(W - w) / 2 + x - cx * part}px, 0, ${z - cz * part}px) rotateY(${angle(i)}deg)`;
        card.style.zIndex = 100 - Math.round(Math.abs(d) * 10);
        card.style.setProperty("--shade", (clamp(Math.abs(d), 0, 1) * 0.34).toFixed(3));
        card.style.setProperty("--sheen", `${(50 + d * 70).toFixed(1)}%`);
        card.style.visibility = Math.abs(d) > 2.2 ? "hidden" : "visible";
      }
    },
    deck: {
      width: 0.72,
      place({ card, i, d, n, W, w }) {
        const lean = [-2.4, 3.1, -4.2, 2.2, -1.6, 4][i % 6];
        const gone = clamp(-d, 0, 1.2), back = clamp(d, 0, 3);
        const x = (W - w) / 2 - gone * W * 1.05;
        card.style.transform = `translate3d(${x}px, ${back * 9 - gone * 26}px, 0) rotate(${gone ? -gone * 15 : lean * Math.min(back, 1)}deg) scale(${1 - back * 0.035})`;
        card.style.zIndex = n - i;
        card.style.opacity = clamp((1.15 - gone) * 4, 0, 1);
        card.style.setProperty("--shade", (back * 0.05).toFixed(3));
        card.style.visibility = d > 3.4 || gone >= 1.15 ? "hidden" : "visible";
      }
    }
  };

  function mount(root) {
    const layout = LAYOUTS[root.dataset.album];
    const stage = make("div", `pa-stage pa-stage--${root.dataset.album}`, { tabindex: "0", role: "group" });
    const nav = make("div", "pa-nav");
    const prev = make("button", "pa-btn", { type: "button" }), next = make("button", "pa-btn", { type: "button" });
    const count = make("span", "pa-count", { "aria-live": "polite" });
    prev.innerHTML = arrow(-1);
    next.innerHTML = arrow(1);
    nav.append(prev, count, next);
    const strip = make("div", "pa-strip");
    root.replaceChildren(stage, nav, strip);

    let photos = [], cards = [], thumbs = [], p = 0, goal = 0, raf = 0, W = 0, w = 0, near = false, shown = -1, key = "";

    function load(i) {
      const img = cards[i] && cards[i].querySelector("img");
      if (img && !img.src) img.src = photos[i].url;
    }

    function draw() {
      if (!W) return;
      const n = photos.length;
      if (layout.stage) layout.stage({ stage, p, W, w });
      cards.forEach((card, i) => layout.place({ card, i, d: i - p, p, n, W, w }));
      const at = clamp(Math.round(p), 0, n - 1);
      if (near) for (let i = at - 2; i <= at + 2; i++) load(i);
      if (at === shown) return;
      shown = at;
      count.textContent = `${at + 1} / ${n}`;
      prev.disabled = at === 0;
      next.disabled = at === n - 1;
      cards.forEach((c, i) => c.classList.toggle("is-current", i === at));
      thumbs.forEach((t, i) => t.setAttribute("aria-current", String(i === at)));
      const t = thumbs[at];
      if (t) strip.scrollTo({ left: t.offsetLeft - (strip.clientWidth - t.offsetWidth) / 2, behavior: calm.matches ? "auto" : "smooth" });
      stage.setAttribute("aria-label", `${text().album}, ${text().photo(at + 1, n)}`);
    }

    function go(i, instant) {
      goal = clamp(i, 0, photos.length - 1);
      cancelAnimationFrame(raf);
      if (instant || calm.matches) { p = goal; draw(); return; }
      let last = performance.now();
      const step = (now) => {
        const dt = Math.min(48, now - last);
        last = now;
        p += (goal - p) * (1 - Math.exp(-dt / 95));
        if (Math.abs(goal - p) < 0.002) p = goal;
        draw();
        if (p !== goal) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }

    function measure() {
      W = stage.clientWidth;
      w = Math.round(W * layout.width);
      stage.style.setProperty("--card", `${w}px`);
      draw();
    }

    // touch-action: pan-y leaves vertical scrolling to the browser, so only sideways drags arrive here.
    let drag = null, dragged = false;
    stage.addEventListener("pointerdown", (e) => {
      if (e.button || photos.length < 2) return;
      dragged = false;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, p, vx: 0, lx: e.clientX, lt: e.timeStamp, on: false };
    });
    stage.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
        drag.on = dragged = true;
        cancelAnimationFrame(raf);
        drag.x = e.clientX;
        drag.p = p;
        stage.setPointerCapture(e.pointerId);
        stage.classList.add("is-dragging");
        return;
      }
      const dt = Math.max(1, e.timeStamp - drag.lt);
      drag.vx = drag.vx * 0.6 + (e.clientX - drag.lx) / dt * 0.4;
      drag.lx = e.clientX;
      drag.lt = e.timeStamp;
      const raw = drag.p - dx / (w * 0.9), end = photos.length - 1;
      p = raw < 0 ? raw * 0.22 : raw > end ? end + (raw - end) * 0.22 : raw;
      draw();
    });
    const drop = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { on, vx, p: start } = drag;
      drag = null;
      stage.classList.remove("is-dragging");
      if (!on) return;
      const from = Math.round(start);
      go(Math.abs(vx) > 0.35 ? (vx < 0 ? Math.floor(p) + 1 : Math.ceil(p) - 1) : Math.abs(p - from) > 0.3 ? from + Math.sign(p - from) * Math.max(1, Math.round(Math.abs(p - from))) : from);
    };
    stage.addEventListener("pointerup", drop);
    stage.addEventListener("pointercancel", drop);
    stage.addEventListener("dragstart", (e) => e.preventDefault());
    stage.addEventListener("click", (e) => {
      if (dragged) { dragged = false; return; }
      const card = e.target.closest(".pa-card");
      if (!card) return;
      const i = cards.indexOf(card);
      if (i === clamp(Math.round(p), 0, photos.length - 1)) enlarge(i);
      else go(i);
    });
    stage.addEventListener("keydown", (e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (move) { e.preventDefault(); go(goal + move); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); enlarge(goal); }
    });
    prev.addEventListener("click", () => go(goal - 1));
    next.addEventListener("click", () => go(goal + 1));

    function enlarge(i) {
      const img = cards[i].querySelector("img");
      view(photos, i, img.getBoundingClientRect(), (at) => { go(at, true); return cards[at].querySelector("img").getBoundingClientRect(); }, () => stage.focus({ preventScroll: true }));
    }

    new ResizeObserver(measure).observe(stage);
    new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) { near = true; shown = -1; draw(); }
    }, { rootMargin: "700px 0px" }).observe(stage);

    return {
      set(list) {
        const nextKey = list.map((x) => x.url).join("\n");
        if (nextKey !== key) {
          key = nextKey;
          photos = list;
          cards = photos.map((photo) => {
            const card = make("div", "pa-card"), face = make("div", "pa-face");
            const img = make("img", "", { alt: "", draggable: "false", decoding: "async" });
            if (photo.w && photo.h && photo.w / photo.h > 0.95) card.classList.add("is-wide");
            face.append(img);
            card.append(face);
            if (root.dataset.album === "book") card.append(make("div", "pa-back"));
            return card;
          });
          thumbs = photos.map((photo, i) => {
            const b = make("button", "pa-thumb", { type: "button" });
            b.append(make("img", "", { alt: "", loading: "lazy", decoding: "async", src: photo.thumb || photo.url }));
            b.addEventListener("click", () => go(i));
            return b;
          });
          stage.replaceChildren(...cards);
          strip.replaceChildren(...thumbs);
          nav.hidden = strip.hidden = photos.length < 2;
          cancelAnimationFrame(raf);
          p = goal = clamp(goal, 0, Math.max(0, photos.length - 1));
        }
        this.label();
        measure();
      },
      label() {
        const t = text();
        prev.setAttribute("aria-label", t.prev);
        next.setAttribute("aria-label", t.next);
        thumbs.forEach((b, i) => b.setAttribute("aria-label", t.photo(i + 1, photos.length)));
        shown = -1;
        draw();
      },
      go
    };
  }

  /* Full-screen viewer: swipe, pinch, double tap, wheel, arrow keys; swipe down, Esc or Back closes. */
  function view(photos, index, rect, rectOf, onClose) {
    const t = text(), GAP = 24;
    const box = make("div", "pa-view", { role: "dialog", "aria-modal": "true", "aria-label": t.open });
    const track = make("div", "pa-view__track");
    const bar = make("div", "pa-view__bar");
    const count = make("span", "", { "aria-live": "polite" });
    const close = make("button", "pa-view__btn", { type: "button", "aria-label": t.close });
    close.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    const prev = make("button", "pa-view__btn pa-view__prev", { type: "button", "aria-label": t.prev });
    const next = make("button", "pa-view__btn pa-view__next", { type: "button", "aria-label": t.next });
    prev.innerHTML = arrow(-1);
    next.innerHTML = arrow(1);
    bar.append(count, close);
    let slots = [-1, 0, 1].map(() => { const s = make("div", "pa-view__slot"); s.append(make("img", "", { alt: "", draggable: "false" })); return s; });
    track.append(...slots);
    box.append(track, bar, prev, next);
    document.body.append(box);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";

    let at = index, scale = 1, tx = 0, ty = 0, busy = false, closed = false;
    const size = () => [box.clientWidth, box.clientHeight];
    const fitOf = (photo, img) => {
      const [bw, bh] = size(), pw = photo.w || img.naturalWidth || 3, ph = photo.h || img.naturalHeight || 4;
      const k = Math.min(bw / pw, (bh - 112) / ph);
      return [pw * k, ph * k];
    };
    function fit(slot) {
      const photo = photos[slot.at], img = slot.firstChild;
      if (!photo) return;
      const [iw, ih] = fitOf(photo, img);
      img.style.width = `${iw}px`;
      img.style.height = `${ih}px`;
    }
    function fill(slot, i) {
      const photo = photos[i], img = slot.firstChild;
      slot.at = i;
      slot.style.visibility = photo ? "visible" : "hidden";
      if (!photo) { img.removeAttribute("src"); return; }
      img.style.backgroundImage = photo.thumb ? `url("${photo.thumb}")` : "none";
      img.onload = () => fit(slot);
      img.src = photo.url;
      img.alt = t.photo(i + 1, photos.length);
      fit(slot);
    }
    function lay(dx = 0, dy = 0, ease = false) {
      const [bw] = size();
      slots.forEach((slot, k) => {
        slot.style.transition = ease ? "transform .32s cubic-bezier(.22,1,.36,1)" : "none";
        slot.style.transform = `translate3d(${(k - 1) * (bw + GAP) + dx}px, ${k === 1 ? dy : 0}px, 0)`;
      });
      box.style.setProperty("--dim", clamp(1 - Math.abs(dy) / 420, 0.25, 1).toFixed(3));
    }
    function zoom(ease) {
      const img = slots[1].firstChild, [bw, bh] = size();
      const mx = Math.max(0, (img.offsetWidth * scale - bw) / 2), my = Math.max(0, (img.offsetHeight * scale - bh) / 2);
      tx = clamp(tx, -mx, mx);
      ty = clamp(ty, -my, my);
      img.style.transition = ease ? "transform .28s cubic-bezier(.22,1,.36,1)" : "none";
      img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
      box.classList.toggle("is-zoomed", scale > 1.01);
    }
    function zoomTo(k, x, y, ease) {
      const [bw, bh] = size(), old = scale, cx = x - bw / 2, cy = y - bh / 2;
      scale = clamp(k, 1, 4);
      tx = cx - (cx - tx) * scale / old;
      ty = cy - (cy - ty) * scale / old;
      zoom(ease);
    }
    function status() {
      count.textContent = `${at + 1} / ${photos.length}`;
      prev.hidden = at === 0;
      next.hidden = at === photos.length - 1;
    }
    function turn(dir) {
      if (busy || closed) return;
      if (!photos[at + dir]) { lay(0, 0, true); return; }
      busy = true;
      scale = 1; tx = ty = 0; zoom(true);
      const [bw] = size();
      lay(-dir * (bw + GAP), 0, true);
      setTimeout(() => {
        at += dir;
        if (dir > 0) slots.push(slots.shift()); else slots.unshift(slots.pop());
        fill(slots[dir > 0 ? 2 : 0], at + dir);
        lay();
        status();
        busy = false;
      }, calm.matches ? 0 : 300);
    }

    // The photo grows out of its place in the album and returns there.
    function fly(from, back) {
      const img = slots[1].firstChild, r = img.getBoundingClientRect();
      if (calm.matches || !from || !from.width || !r.width || !img.animate) return null;
      const k = Math.max(from.width / r.width, from.height / r.height);
      const away = { transform: `translate3d(${from.left + from.width / 2 - r.left - r.width / 2}px, ${from.top + from.height / 2 - r.top - r.height / 2}px, 0) scale(${k})`, opacity: 0.4 };
      const here = { transform: "none", opacity: 1 };
      return img.animate(back ? [here, away] : [away, here], { duration: back ? 240 : 380, easing: "cubic-bezier(.22,1,.36,1)" });
    }
    function finish() {
      if (closed) return;
      closed = true;
      window.removeEventListener("popstate", finish);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKey, true);
      document.documentElement.style.overflow = overflow;
      const target = rectOf(at);
      scale = 1; tx = ty = 0; zoom(false);
      box.classList.add("is-closing");
      const run = fly(target, true);
      setTimeout(() => box.remove(), run ? 230 : 0);
      onClose();
    }
    // On a phone the Back button closes the photo instead of leaving the invitation. Not inside the editor's preview.
    const framed = window.parent !== window;
    if (!framed) history.pushState({ pledioPhoto: true }, "");
    window.addEventListener("popstate", finish);
    const leave = () => { if (framed) finish(); else if (!closed) history.back(); };

    function onResize() { slots.forEach(fit); scale = 1; tx = ty = 0; zoom(false); lay(); }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leave(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); turn(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); turn(1); }
      else if (e.key === "Tab") {
        const stops = [close, prev, next].filter((b) => !b.hidden), i = stops.indexOf(document.activeElement);
        e.preventDefault();
        stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      }
    }
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKey, true);
    close.addEventListener("click", leave);
    prev.addEventListener("click", () => turn(-1));
    next.addEventListener("click", () => turn(1));

    const pts = new Map();
    let g = null, tap = null;
    const spread = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    track.addEventListener("pointerdown", (e) => {
      if (e.button || busy) return;
      track.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const s = spread(); g = { mode: "pinch", d: s.d, k: scale }; lay(); }
      else if (pts.size === 1) g = { mode: "", x: e.clientX, y: e.clientY, tx, ty, time: e.timeStamp };
    });
    track.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId) || !g) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.mode === "pinch") { if (pts.size === 2) { const s = spread(); zoomTo(g.k * s.d / g.d, s.x, s.y, false); } return; }
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.mode && Math.hypot(dx, dy) > 7) g.mode = scale > 1.01 ? "pan" : Math.abs(dx) > Math.abs(dy) ? "swipe" : "dismiss";
      if (g.mode === "pan") { tx = g.tx + dx; ty = g.ty + dy; zoom(false); }
      if (g.mode === "swipe") lay(photos[at - Math.sign(dx)] ? dx : dx * 0.25);
      if (g.mode === "dismiss") lay(0, dy);
    });
    const up = (e) => {
      if (!pts.delete(e.pointerId) || !g) return;
      const was = g, dx = e.clientX - g.x, dy = e.clientY - g.y, ms = Math.max(1, e.timeStamp - g.time);
      if (was.mode === "pinch") {
        if (pts.size === 1) { const [q] = pts.values(); g = { mode: "pan", x: q.x, y: q.y, tx, ty, time: e.timeStamp }; } else g = null;
        if (scale < 1.05) { scale = 1; zoom(true); }
        return;
      }
      g = null;
      if (e.type === "pointercancel") { lay(0, 0, true); return; }
      if (was.mode === "swipe") {
        if (Math.abs(dx) > box.clientWidth * 0.18 || Math.abs(dx) / ms > 0.45) turn(dx < 0 ? 1 : -1);
        else lay(0, 0, true);
      } else if (was.mode === "dismiss") {
        if (Math.abs(dy) > 110 || Math.abs(dy) / ms > 0.7) leave(); else lay(0, 0, true);
      } else if (!was.mode) {
        if (tap && e.timeStamp - tap.time < 300 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) {
          tap = null;
          zoomTo(scale > 1.01 ? 1 : 2.5, e.clientX, e.clientY, true);
        } else tap = { time: e.timeStamp, x: e.clientX, y: e.clientY };
      }
    };
    track.addEventListener("pointerup", up);
    track.addEventListener("pointercancel", up);
    box.addEventListener("wheel", (e) => { e.preventDefault(); zoomTo(scale * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY, false); }, { passive: false });

    slots.forEach((slot, k) => fill(slot, at + k - 1));
    lay();
    status();
    fly(rect, false);
    close.focus({ preventScroll: true });
  }

  window.pledioAlbum = { mount };
})();
