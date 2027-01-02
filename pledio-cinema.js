// The making screen of the cinema film (pledio_cinema.html) and, with the theme in pledio-royal.js, of the royal film
// (pledio_royal.html). Raise ?v= in both pages after a change.
// Pictures and clips are kept in this browser (IndexedDB). They leave it only when the customer orders and agrees to
// send the originals (functions/api/_originals.js). Saving sends only text and settings to the
// member's studio, as the item "draft-studio-signature" (see pledio-auth.js). describeDraft() in
// functions/api/_orders.js turns the same design into lines for the admin page.
(function () {
  const $ = id => document.getElementById(id), app = $('app'), frame = $('frame'), body = $('body');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const say = msg => window.showToast ? window.showToast(msg) : alert(msg);

  // Everything that belongs to one film. pledio-royal.js has the same list for the royal film.
  // fields: key: [name, most characters, example]
  const CINEMA = () => ({
    id: 'cinema', Film: window.PledioCinemaFilm, page: 'pledio_cinema', db: 'pledio_cinema', lead: 40, music: 'sound.m4a', // lead: seconds of the guide, in guide.mp4 and at the start of sound.m4a
    film: '시네마 식전영상', item: 'SIGNATURE 시네마 식전영상', short: '시네마', met: true, guide: true,
    fields: {
      groom: ['신랑 이름', 12, '김두리'], bride: ['신부 이름', 12, '이하나'], groom_en: ['신랑 영문 이름', 24, 'Kim Duri'], bride_en: ['신부 영문 이름', 24, 'Lee Hana'],
      time: ['예식 시간', 12, '오후 1시'], venue: ['예식장', 20, '가나호텔'], hall: ['홀', 20, '그랜드홀'],
      title: ['제목', 10, '오늘, 개봉'], gl: ['소개 글', 22, '커피보다 하나가 먼저인 사람'], bl: ['소개 글', 18, '두리의 농담에 늘 웃는 사람'],
      cf: ['자막', 24, '4월 12일, 비가 왔다'], s1: ['자막', 14, '봄, 첫 여행'], s2: ['자막', 14, '여름, 부산'], s3: ['자막', 14, '가을, 야근 끝에'], s4: ['자막', 14, '겨울, 우리 집'],
      cq: ['자막', 24, '그날도 옆자리는 너였다'], cl: ['마지막 자막', 24, '그래서, 평생 옆자리'], closing: ['마무리 글', 16, '이제, 본편이 시작됩니다']
    },
    preset: ['title', 'closing'],
    names: ['groom', 'bride'], place: ['time', 'venue'], required: ['title', 'gl', 'bl', 'closing'],
    captions: {
      cf: ['first1', 'first2', 'first3', 'first4'], cq: ['quiet', 'quiet2'], cl: Array.from({ length: 10 }, (_, i) => 'climax' + (i + 1)),
      ...Object.fromEntries([1, 2, 3, 4].map(j => ['s' + j, [1, 2, 3, 4].map(n => `season${j}_${n}`)]))
    },
    credits: [['제작', ''], ['', ''], ['우정 출연', ''], ['특별 출연', '오늘 와 주신 모든 분']],
    scenes: [
      { id: 'ticket', name: '티켓', a: 8, b: 20, still: 15, art: 'p02' },
      { id: 'groom', name: '신랑 소개', a: 20, b: 28, still: 26, slots: ['groom'], fields: ['gl'], lead: '신랑 혼자 나온 사진이 잘 어울립니다.' },
      { id: 'bride', name: '신부 소개', a: 28, b: 36, still: 34, slots: ['bride'], fields: ['bl'], lead: '신부 혼자 나온 사진이 잘 어울립니다.' },
      { id: 'title', name: '영화 제목', a: 36, b: 48, still: 42.4, slots: ['couple'], fields: ['title'], lead: '두 분의 영화 제목입니다. 원하는 제목으로 바꿀 수 있습니다.' },
      { id: 'first', name: '첫 만남', a: 48, b: 56, slots: ['first1', 'first2', 'first3', 'first4'], min: 1, fields: ['cf'], lead: '처음 만난 곳이나 그날을 떠올리게 하는 장면을 최대 4컷까지 넣어 주십시오.' },
      { id: 'seasons', name: '연애', a: 56, b: 72, slots: [1, 2, 3, 4].flatMap(j => [1, 2, 3, 4].map(n => `season${j}_${n}`)), groups: [1, 2, 3, 4], lead: '네 가지 추억마다 1~4컷(최대 16컷)과 짧은 자막을 적어 주십시오.' },
      { id: 'quiet', name: '조용한 장면', a: 72, b: 80, slots: ['quiet', 'quiet2'], min: 1, fields: ['cq'], lead: '음악이 잠시 잦아드는 순간입니다. 잔잔한 사진을 1~2컷 넣어 주십시오.' },
      { id: 'climax', name: '하이라이트', a: 80, b: 96, slots: Array.from({ length: 10 }, (_, i) => 'climax' + (i + 1)), min: 2, fields: ['cl'], lead: '프러포즈와 웨딩 촬영처럼 가장 보여 주고 싶은 장면을 최대 10컷까지 넣어 주십시오.' },
      { id: 'poster', name: '포스터', a: 96, b: 108, still: 104, slots: ['poster'], lead: '예식 날짜와 함께 걸리는 포스터입니다. 세로 사진이 잘 어울립니다.' },
      { id: 'guide', name: '예식 안내', a: 108, b: 116, still: 113, art: 'p11', lead: '기본 정보에 적은 시간과 장소가 그대로 나옵니다.' },
      { id: 'credits', name: '엔딩 크레딧', a: 116, b: 144, still: 123.4, art: 'p12', lead: '고마운 분들의 이름이 영화처럼 올라갑니다.' },
      // Last in this list so the other numbers stay as they are, but first in the film: the 40 seconds before second 0.
      { id: 'intro', name: '관람 안내', a: -40, b: 0, still: -40, art: 'guide' }
    ],
    // The scenes that must be filled come first; the rest follow. Then the files go in film order.
    order: ['groom', 'bride', 'couple', 'first1', 'season1_1', 'season2_1', 'season3_1', 'season4_1', 'quiet', 'climax1', 'climax2', 'poster', 'first2', 'season1_2', 'season2_2', 'season3_2', 'season4_2', 'climax3', 'climax4', 'first3', 'first4', 'season1_3', 'season2_3', 'season3_3', 'season4_3', 'season1_4', 'season2_4', 'season3_4', 'season4_4', 'quiet2', 'climax5', 'climax6', 'climax7', 'climax8', 'climax9', 'climax10'],
    // The caption is on the first picture of 첫 만남 and on the last one of 하이라이트.
    stillAt: { cf: 49.5, cl: 94 },
    basics: { time: 9, hall: 9, groom_en: 1, bride_en: 2 },
    intro: '한 번만 적으면 티켓, 포스터, 예식 안내, 엔딩에 모두 들어갑니다. 사진은 다음 단계에서 등록합니다.',
    oneEnglish: '포스터에 한 분의 이름만 나옵니다.'
  });
  const T = window.PledioFilmTheme || CINEMA(), { Film, fields: FIELDS, captions: CAPTION_SLOTS, scenes: SCENES, lead: LEAD } = T, { ART, SLOTS } = Film;
  const REQUIRED = [...T.names, ...T.place, ...T.required];
  // The same characters that the film tool can draw (OKCH in prep.py).
  const ODD = /[^\uac00-\ud7a3\u3131-\u318e\u0020-\u007e\u00a0-\u024f\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u00b7\u25cb]/u;
  const MAX_CREDITS = 10;

  const at = id => SCENES.findIndex(s => s.id === id), INTRO = at('intro'); // INTRO is -1 without a guide
  const LINE = INTRO < 0 ? [...SCENES.keys()] : [INTRO, ...SCENES.keys()].slice(0, SCENES.length); // in film order
  const FLOW = LINE.filter(i => i !== 0), LAST = at('quiet') + 2; // the order of 다음 and 이전; LAST: the scene beside 확인·주문
  const END = at('end') < 0 ? at('credits') : at('end'); // where the closing line is written
  const sceneAt = t => t < 0 ? INTRO : SCENES.findIndex(s => t < s.b && s.a >= 0);
  const sceneOf = slot => SCENES.findIndex(s => s.slots?.includes(slot));
  const slotName = slot => { const s = SCENES[sceneOf(slot)], i = s.slots.indexOf(slot); if (s.groups) { const per = s.slots.length / s.groups.length, g = Math.floor(i / per) + 1, k = i % per; return per === 2 ? `추억 ${g}의 ${k ? '둘째' : '첫째'}` : `추억 ${g}의 ${k + 1}번`; } return s.slots.length > 1 ? `${s.name} ${i + 1}` : s.name; };

  const blank = () => ({ ...Object.fromEntries(T.preset.map(k => [k, FIELDS[k][2]])), date: '', met: [0, 0], credits: T.credits.map(x => [...x]), pos: {}, names: {}, guide: Boolean(T.guide), at: '' });
  let D = blank();
  const media = {};          // slot: { name, video, w, h, dur, url, view, file, shot }
  let who = 'guest', ready = false, step = 0, cur = 0, slot = '', focusKey = '', moving = '', playing = false, watching = false, muted = false, pending = null, target = null;
  const film = Film(frame);
  const intro = document.createElement('div');
  intro.className = 'c-intro'; intro.hidden = true;
  intro.innerHTML = `<video muted playsinline preload="none"></video>`;
  const introFilm = intro.firstChild;
  introFilm.muted = true; // the sound is in sound.m4a, together with the music

  // ---------- Text on the film ----------
  const started = () => Boolean(D.at);
  const val = k => String(D[k] || '').replace(/\s+/g, ' ').trim();
  function shown(k) {
    const own = T.shown?.(k, val);
    if (own) return own;
    if (k === 'date') return D.date ? { text: D.date.split('-').join('. ') } : { text: '2027. 09. 04', example: true };
    if (k === 'met') {
      if (D.met[0] && D.met[1]) return { text: D.met };
      return D.date ? { text: D.date.split('-').slice(1).map(Number) } : { text: [4, 12], example: true };
    }
    const text = val(k);
    if (text) return { text };
    // An empty optional line stays empty in the film once the customer has filled in what belongs to it.
    const blankNow = k.endsWith('_en') ? val('groom') || val('bride') : k === 'hall' ? val('venue') : CAPTION_SLOTS[k]?.some(id => media[id]);
    return blankNow ? { text: '' } : { text: FIELDS[k][2], example: true };
  }
  function creditRows() {
    const rows = T.rows ? [] : [['주연', `${shown('groom').text}  ${shown('bride').text}`, 'groom', shown('groom').example]];
    const mine = D.credits.map(([a, b], i) => [a.trim(), b.trim(), i]), any = mine.some(([, b], i) => b && i < 3);
    const sample = ['김○○  박○○', '이○○  최○○', '정○○  한○○'];
    mine.forEach(([a, b, i]) => {
      const text = b || (!any && i < 3 && D.credits.length === 4 ? sample[i] : '');
      if (!text) return;
      if (T.rows) { rows.push([a, text, i, !b]); return; }
      if (a) rows.push(['', '']);
      rows.push([a, text, 'credit' + i, !b]);
    });
    return T.rows ? T.rows(rows) : rows;
  }
  function redraw() {
    frame.classList.toggle('started', started());
    frame.classList.toggle('guided', D.guide); // the guide already asks to silence phones
    film.setText(shown, creditRows());
    mark();
  }
  const mark = () => film.setLook ? film.setLook({ edit: !watching, started: started(), focus: focusKey }) : frame.querySelectorAll('text[data-k]').forEach(t => t.classList.toggle('on', Boolean(focusKey) && t.dataset.k === focusKey));

  function syncMedia() {
    const next = {};
    for (const id of SLOTS) if (media[id]) next[id] = { ...media[id], ...(D.pos[id]?.focus && { focus: D.pos[id].focus }), ...(D.pos[id]?.start != null && { start: D.pos[id].start }) };
    film.setMedia(next);
  }

  // ---------- Saving in this browser ----------
  let dbOpen;
  const db = () => dbOpen ||= new Promise((ok, no) => {
    const r = indexedDB.open(T.db, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbOpen = null; }; ok(r.result); };
    r.onerror = () => no(r.error);
  });
  async function kv(mode, run) {
    const t = (await db()).transaction('kv', mode), out = run(t.objectStore('kv'));
    return new Promise((ok, no) => { t.oncomplete = () => ok(out?.result); t.onerror = t.onabort = () => no(t.error); });
  }
  const put = (k, v) => kv('readwrite', s => s.put(v, `${who}/${k}`));
  const drop = k => kv('readwrite', s => s.delete(`${who}/${k}`));
  const get = (owner, k) => kv('readonly', s => s.get(`${owner}/${k}`));
  async function readAll(owner) {
    const range = IDBKeyRange.bound(owner + '/', owner + '/\uffff');
    const keys = await kv('readonly', s => s.getAllKeys(range)), values = await kv('readonly', s => s.getAll(range));
    return Object.fromEntries(keys.map((k, i) => [k.slice(owner.length + 1), values[i]]));
  }
  const wipe = owner => kv('readwrite', s => s.delete(IDBKeyRange.bound(owner + '/', owner + '/\uffff')));

  let timer, keepFailed = false, busy = 0; // busy: how many picks are still being read or stored
  addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
  const note = t => { $('saved').textContent = t; };
  function changed() {
    D.at = new Date().toISOString();
    note('저장하고 있습니다');
    clearTimeout(timer);
    timer = setTimeout(keep, 350);
  }
  async function keep() {
    clearTimeout(timer);
    try { await put('design', D); if (!busy) note(keepFailed ? '일부 사진은 저장하지 못했습니다' : '이 기기에 저장했습니다'); } catch { note('이 기기에 저장하지 못했습니다'); }
  }
  addEventListener('pagehide', () => { if (ready && D.at) put('design', D).catch(() => {}); });

  async function keepMedia(id) {
    const m = media[id];
    try { await put('m/' + id, { name: m.name, video: m.video, w: m.w, h: m.h, dur: m.dur, file: m.file, shot: m.shot, crc: m.crc }); m.lost = false; } catch {
      m.lost = true;
      say('이 기기의 저장 공간이 부족합니다. 이 화면을 닫으면 방금 넣은 파일은 다시 올리셔야 합니다.');
    }
    keepFailed = SLOTS.some(x => media[x]?.lost);
  }
  function useMedia(id, r) {
    const old = media[id];
    if (old) { URL.revokeObjectURL(old.url); if (old.view !== old.url) URL.revokeObjectURL(old.view); }
    if (!r) { delete media[id]; return; }
    const view = URL.createObjectURL(r.shot);
    // A picture is shown in its smaller copy; the original is only kept for making the film.
    media[id] = { ...r, view, url: r.video ? URL.createObjectURL(r.file) : view };
  }

  const bagItem = () => { try { return JSON.parse(localStorage.getItem('pledio_studio_bag_v1') || '[]').find(x => x && x.id === 'draft-studio-signature') || null; } catch { return null; } };
  const ours = item => item?.design?.v === 2 && item.design.theme === T.id;
  const line = (v, max) => String(v ?? '').slice(0, max);

  // Saved designs may be damaged or from another device, so every value is checked.
  function readDesign(d) {
    const out = blank();
    for (const [k, [, max]] of Object.entries(FIELDS)) if (typeof d[k] === 'string') out[k] = line(d[k], max);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.date) && !Number.isNaN(Date.parse(d.date))) out.date = d.date;
    if (Array.isArray(d.met) && d.met[0] >= 1 && d.met[0] <= 12 && d.met[1] >= 1 && d.met[1] <= 31) out.met = [Math.floor(d.met[0]), Math.floor(d.met[1])];
    if (Array.isArray(d.credits)) out.credits = d.credits.slice(0, MAX_CREDITS).filter(Array.isArray).map(([a, b]) => [line(a, 12), line(b, 24)]);
    const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
    for (const id of SLOTS) {
      const p = d.pos?.[id], n = d.names?.[id];
      if (p && typeof p === 'object') out.pos[id] = { ...(Array.isArray(p.focus) && p.focus.length === 2 && p.focus.every(unit) && { focus: p.focus }), ...(Number.isFinite(p.start) && p.start >= 0 && { start: p.start }) };
      if (typeof n === 'string') out.names[id] = line(n, 120);
    }
    out.guide = Boolean(T.guide) && d.guide === true; // drafts from before the guide stay without it
    out.at = typeof d.at === 'string' ? line(d.at, 30) : '';
    return out;
  }

  async function open() {
    let mine = {};
    try {
      await Promise.race([window.pledioAuthReady, new Promise(r => setTimeout(r, 6000))]);
      const uid = window.pledioMemberId?.() || null;
      if (uid) {
        const guest = await get('guest', 'design');
        if (guest?.at) {
          const had = await get(uid, 'design');
          if (!had?.at || confirm('로그인하기 전에 만들던 시안이 있습니다. 이어서 만드시겠습니까?\n\n확인: 이전에 이 기기에 저장한 시안 대신 사용합니다.\n취소: 로그인하기 전에 만들던 시안을 지웁니다.')) {
            const all = await readAll('guest');
            await wipe(uid);
            await kv('readwrite', s => { for (const [k, v] of Object.entries(all)) s.put(v, `${uid}/${k}`); });
          }
          await wipe('guest');
        }
        who = uid;
      }
      mine = await readAll(who);
    } catch { note('이 기기에 저장하지 못했습니다'); }
    // Studio items stay in the browser after logout, so without logging in they open only from 내 작업실.
    const item = who !== 'guest' || new URLSearchParams(location.search).get('draft') ? bagItem() : null;
    let from = mine.design || null, elsewhere = false;
    if (ours(item) && (item.design.at || '') > (from?.at || '')) { from = item.design; elsewhere = true; }
    if (from) D = readDesign(from);
    else if (item?.design) for (const k of ['groom', 'bride', 'venue']) D[k] = line(item.design[k], FIELDS[k][1]); // a draft of another theme
    for (const id of SLOTS) {
      const r = mine['m/' + id];
      if (r?.file && r.shot && (!elsewhere || D.names[id] === r.name)) useMedia(id, r);
    }
    ready = true;
    document.querySelector('.c-panel').inert = false;
    syncMedia();
    redraw();
    draw();
    const lost = SLOTS.filter(id => D.names[id] && !media[id]);
    if (D.at) note('이 기기에 저장했습니다');
    if (who !== 'guest') api('').then(r => { if (r.ok) { sent = r.data.sent; if (step === 2) draw(); } });
    if (lost.length) say(`저장하신 문구를 불러왔습니다. 사진과 영상 ${lost.length}개는 이 기기에 없으므로 다시 올려 주시기 바랍니다.`);
  }

  // ---------- Saving to the member's studio (called by pledio-auth.js) ----------
  window.pledioDraft = {
    next: `/${T.page}?draft=1`,
    note: '사진과 영상은 이 기기의 브라우저에만 보관하며, 주문하실 때만 pledio로 보냅니다. 다른 기기에서 이어서 만드실 때는 다시 올려 주셔야 합니다.',
    done: '문구와 설정을 내 작업실에 저장했습니다. 사진과 영상은 이 기기에만 보관됩니다.',
    // null when the member keeps the draft of another theme.
    item() {
      const old = bagItem();
      if (old?.design && !ours(old) && !confirm('내 작업실에 다른 SIGNATURE 테마로 저장하신 시안이 있습니다. 지금 화면의 내용으로 바꾸시겠습니까?')) return null;
      if (!D.at) D.at = new Date().toISOString();
      keep();
      const text = Object.fromEntries(Object.keys(FIELDS).map(k => [k, val(k)]));
      return {
        id: 'draft-studio-signature', type: 'film', grade: 'signature', price: 149000, checked: true,
        title: `${val('groom') || '신랑'} & ${val('bride') || '신부'} · ${T.item}`,
        meta: [D.date ? shown('date').text : '예식일 미정', val('venue') || '예식장 미정'].join(' · '),
        editUrl: `./${T.page}?draft=1`, savedAt: new Date().toISOString(),
        design: { v: 2, theme: T.id, ...text, date: D.date, met: D.met, credits: D.credits.map(([a, b]) => [a.trim(), b.trim()]), names: D.names, pos: D.pos, guide: D.guide, at: D.at }
      };
    }
  };
  window.closeSaveModal = () => { $('save-modal').classList.add('hidden'); $('save-modal').classList.remove('flex'); };

  // ---------- Reading files ----------
  const isVideo = f => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
  const wait = (e, ok, ms = 15000) => new Promise((done, no) => {
    const end = fn => () => { clearTimeout(t); e.removeEventListener(ok, a); e.removeEventListener('error', b); fn(); }, a = end(done), b = end(() => no(new Error('load'))), t = setTimeout(b, ms);
    e.addEventListener(ok, a); e.addEventListener('error', b);
  });
  function small(source, w, h, max, quality = .87) {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(source, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('canvas')), 'image/jpeg', quality));
  }
  async function readFile(f) {
    if (/\.(heic|heif)$/i.test(f.name) || /hei[cf]/.test(f.type)) {
      // Safari can open HEIC; other browsers cannot.
      // The film tool cannot, so a JPG copy takes its place.
      try {
        const b = await createImageBitmap(f), jpg = await small(b, b.width, b.height, 4096, .95);
        b.close();
        f = new File([jpg], f.name.replace(/\.hei[cf]$/i, '') + '.jpg', { type: 'image/jpeg' });
      } catch { throw `${f.name}: HEIC 사진은 이 브라우저에서 열 수 없습니다. JPG로 바꾸시거나 iPhone에서 올려 주십시오.`; }
    }
    if (isVideo(f)) {
      if (f.size > 500e6) throw `${f.name}: 영상은 500MB까지 올릴 수 있습니다.`;
      const v = document.createElement('video'), url = URL.createObjectURL(f);
      try {
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
        await wait(v, 'loadeddata');
        if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration < .5) throw new Error('video');
        v.currentTime = Math.max(0, v.duration / 2 - 2);
        await wait(v, 'seeked');
        return { name: f.name, video: true, w: v.videoWidth, h: v.videoHeight, dur: v.duration, file: f, shot: await small(v, v.videoWidth, v.videoHeight, 1280) };
      } catch { throw `${f.name}: 이 브라우저에서 열 수 없는 영상입니다. iPhone에서 찍으신 영상은 iPhone에서 올리시거나 MP4(H.264)로 바꿔서 올려 주십시오.`; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
    }
    if (f.size > 60e6) throw `${f.name}: 사진은 60MB까지 올릴 수 있습니다.`;
    let b;
    try { b = await createImageBitmap(f); } catch { throw `${f.name}: 열 수 없는 사진입니다. JPG나 PNG로 바꿔서 올려 주십시오.`; }
    const out = { name: f.name, video: false, w: b.width, h: b.height, file: f, shot: await small(b, b.width, b.height, 1920) };
    b.close();
    return out;
  }
  // Older Android versions delete a picked file's access later, so the bytes are copied when they are saved.
  function choose(id, many) {
    pending = { id, many };
    const pick = $('pick');
    pick.value = '';
    pick.multiple = many;
    pick.accept = 'image/jpeg,image/png,image/webp' + (id === 'poster' ? '' : ',video/mp4,video/quicktime,video/webm');
    pick.click();
  }
  function share(list) {
    const free = T.order.filter(id => !media[id]).slice(0, list.length).sort((a, b) => SLOTS.indexOf(a) - SLOTS.indexOf(b)), left = [...list], out = [];
    if (free.includes('poster')) {
      const upright = left.findLast?.(r => !r.video && r.h > r.w) || left.filter(r => !r.video).pop();
      if (upright) { out.push(['poster', upright]); left.splice(left.indexOf(upright), 1); }
    }
    free.filter(id => id !== 'poster').forEach(id => { if (left.length) out.push([id, left.shift()]); });
    out.sort((a, b) => SLOTS.indexOf(a[0]) - SLOTS.indexOf(b[0]));
    return { out, over: left.length };
  }
  async function take(files) {
    const { id, many } = pending, list = [], bad = [];
    stop();
    busy++;
    for (const [i, f] of files.entries()) {
      note(`파일을 읽고 있습니다 (${i + 1}/${files.length})`);
      try { list.push(await readFile(f)); } catch (e) { bad.push(typeof e === 'string' ? e : `${f.name}: 열 수 없는 파일입니다.`); }
    }
    let placed = [], over = 0;
    if (many) ({ out: placed, over } = share(list));
    else if (list[0]) {
      if (id === 'poster' && list[0].video) bad.push('포스터에는 사진만 넣을 수 있습니다.');
      else placed = [[id, list[0]]];
    }
    for (const [to, r] of placed) { useMedia(to, r); delete D.pos[to]; D.names[to] = line(r.name, 120); }
    if (placed.length) { slot = placed[0][0]; changed(); }
    syncMedia();
    redraw();
    if (many && placed.length) cur = sceneOf(slot);
    draw();
    if (placed.length) note('저장하고 있습니다');
    for (const [to] of placed) await keepMedia(to);
    busy--;
    if (placed.length) await keep(); else note(started() ? '이 기기에 저장했습니다' : '');
    const msg = [...bad, over ? `빈자리가 없어 ${over}개는 넣지 못했습니다.` : ''].filter(Boolean);
    if (msg.length) say(msg.slice(0, 3).join(' '));
    else if (many && placed.length) say(`사진과 영상 ${placed.length}개를 장면에 나눠 넣었습니다.`);
  }
  $('pick').onchange = e => { const f = [...e.target.files]; if (f.length) take(f); };

  async function remove(id) {
    useMedia(id, null); delete D.pos[id]; delete D.names[id];
    moving = ''; slot = '';
    changed(); syncMedia(); redraw(); draw();
    await drop('m/' + id).catch(() => {});
  }
  async function swap(a, b) {
    for (const o of [media, D.pos, D.names]) { [o[a], o[b]] = [o[b], o[a]]; for (const id of [a, b]) if (o[id] === undefined) delete o[id]; }
    moving = ''; slot = b; cur = sceneOf(b);
    changed(); syncMedia(); redraw(); draw();
    for (const id of [a, b]) if (media[id]) await keepMedia(id); else await drop('m/' + id).catch(() => {});
  }
  function askSwap(id) {
    $('swap-list').innerHTML = SLOTS.filter(x => x !== id).map(x => {
      const no = (x === 'poster' && media[id].video) || (id === 'poster' && media[x]?.video);
      return `<button type="button" data-to="${x}" ${no ? 'disabled' : ''}><i ${media[x] ? `style="background-image:url(${media[x].view})"` : ''}></i>${esc(slotName(x))}${media[x] ? '' : ' (빈자리)'}</button>`;
    }).join('');
    $('swap-list').onclick = e => { const b = e.target.closest('[data-to]'); if (b) { $('swap').close(); swap(id, b.dataset.to); } };
    $('swap').showModal();
  }
  $('swap-close').onclick = () => $('swap').close();

  // ---------- What is still missing ----------
  function gaps() {
    const need = [], more = [];
    const miss = (at, ids, min) => { const have = ids.filter(id => media[id]).length; return Math.max(0, min - have); };
    const basics = [...T.names, ...T.place];
    if (basics.some(k => !val(k)) || !D.date) {
      const empty = list => list.filter(k => !val(k)).map(k => FIELDS[k][0]);
      need.push({ b: '기본 정보가 비어 있습니다', s: [...empty(T.names), ...(!D.date ? ['예식 날짜'] : []), ...empty(T.place)].join(', '), step: 0, key: basics.find(k => !val(k)) || 'date', act: '적기' });
    }
    need.push(...(T.gaps?.(val) || []));
    SCENES.forEach((s, i) => {
      if (!s.slots) return;
      const first = s.slots.find(id => !media[id]);
      const n = s.groups ? s.groups.filter(j => miss(i, CAPTION_SLOTS['s' + j], 1)).length : miss(i, s.slots, s.min || 1);
      const where = s.groups ? CAPTION_SLOTS['s' + s.groups.find(j => miss(i, CAPTION_SLOTS['s' + j], 1))]?.[0] : first;
      if (n) need.push({ b: `${s.name}에 ${s.id === 'poster' ? '사진' : '사진이나 영상'}이 ${n}개 필요합니다`, s: s.slots.some(id => D.names[id] && !media[id]) ? '이 기기에 없는 파일입니다. 다시 올려 주십시오.' : s.lead, scene: i, slot: where, act: '넣기' });
      const text = (s.fields || []).find(k => REQUIRED.includes(k) && !val(k));
      if (text) need.push({ b: `${s.name}의 ${FIELDS[text][0]}이 비어 있습니다`, s: `${FIELDS[text][1]}자까지 적을 수 있습니다.`, scene: i, key: text, act: '적기' });
    });
    if (!val('closing')) need.push({ b: '마무리 글이 비어 있습니다', s: '영상 맨 끝에 나오는 글입니다.', scene: END, key: 'closing', act: '적기' });
    const odd = Object.keys(FIELDS).filter(k => ODD.test(val(k)));
    if (odd.length || D.credits.some(r => ODD.test(r.join('')))) {
      const k = odd[0], where = k ? SCENES.findIndex(s => s.fields?.includes(k) || (s.groups && /^s\d$/.test(k))) : at('credits');
      need.push({ b: '영상에 쓸 수 없는 글자가 있습니다', s: '이모지와 특수문자를 빼 주십시오.', ...(k === 'closing' ? { scene: END } : where < 0 ? { step: 0 } : { scene: where }), key: k, act: '고치기' });
    }
    for (const id of SLOTS) {
      const shot = film.shots.find(x => x.id === id);
      if (media[id] && shot && Film.lowQuality(shot, media[id])) more.push({ low: true, b: `${slotName(id)} ${media[id].video ? '영상' : '사진'}의 화질이 낮습니다`, s: '큰 화면에서 흐리게 보일 수 있습니다.', scene: sceneOf(id), slot: id, act: '바꾸기' });
    }
    if (!need.length) {
      if (!val('groom_en') !== !val('bride_en')) more.push({ b: '영문 이름이 한 분만 있습니다', s: T.oneEnglish, step: 0, key: val('groom_en') ? 'bride_en' : 'groom_en', act: '적기' });
      const free = SLOTS.filter(id => !media[id]);
      if (free.length) more.push({ b: `사진이나 영상을 ${free.length}개 더 넣을 수 있습니다`, s: '비워 두면 앞뒤 사진이 더 오래 나옵니다.', scene: sceneOf(free[0]), slot: free[0], act: '넣기' });
    }
    return { need, more };
  }

  // ---------- Drawing the panel ----------
  const ex = k => `예: ${FIELDS[k][2]}`;
  function field(k, hint = '') {
    const [name, max] = FIELDS[k], odd = ODD.test(val(k));
    return `<div class="c-field"><label class="c-label" for="f-${k}">${name}<i data-n="${k}">${step ? `${(D[k] || '').length}/${max}자` : ''}</i></label><input type="text" id="f-${k}" data-f="${k}" maxlength="${max}" autocomplete="off" placeholder="${esc(ex(k))}" value="${esc(D[k])}" /><p class="c-hint${odd ? ' warn' : ''}" data-h="${k}" data-hint="${esc(hint)}">${odd ? '이모지와 특수문자는 영상에 넣을 수 없습니다.' : hint}</p></div>`;
  }
  const seat = () => { const s = shown('met'); return s.example ? '티켓의 좌석 번호가 됩니다. 4월 12일이면 4열 12번입니다.' : `티켓의 좌석 번호가 됩니다. 지금은 ${s.text[0]}열 ${s.text[1]}번입니다.`; };
  const options = (n, unit, v) => `<option value="0">${unit}</option>` + Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${v === i + 1 ? 'selected' : ''}>${i + 1}${unit}</option>`).join('');
  const lowNow = id => { const s = film.shots.find(x => x.id === id); return s && Film.lowQuality(s, media[id]); };

  function acts(id) {
    return `<div class="c-acts"><button type="button" data-do="pick" data-id="${id}">바꾸기</button><button type="button" data-do="move" data-id="${id}" aria-expanded="${moving === id}">위치 맞추기</button><button type="button" data-do="swap" data-id="${id}">자리 바꾸기</button><button type="button" data-do="remove" data-id="${id}">빼기</button></div>`;
  }
  function tools(id) {
    const m = media[id];
    if (!m || slot !== id) return '';
    let h = lowNow(id) ? `<p class="c-hint warn" style="margin:0 0 12px">화질이 낮아 큰 화면에서 흐리게 보일 수 있습니다.</p>` : '';
    if (moving === id) {
      const p = film.placeOf(id), still = r => r[1] - r[0] < .002, at = (r, v) => still(r) ? 50 : Math.round((Math.min(Math.max(v, r[0]), r[1]) - r[0]) / (r[1] - r[0]) * 100), f = D.pos[id]?.focus || [.5, .42];
      return h + `<div class="c-tool"><div class="c-label">위치 맞추기</div><p class="c-hint" style="margin:0 0 10px">미리보기의 사진을 끌거나 아래 막대를 움직여 주십시오.</p>
        <label class="c-label" for="fx">좌우</label><input type="range" id="fx" min="0" max="100" value="${at(p.x, f[0])}" ${still(p.x) ? 'disabled' : ''} />
        <label class="c-label" for="fy">상하</label><input type="range" id="fy" min="0" max="100" value="${at(p.y, f[1])}" ${still(p.y) ? 'disabled' : ''} />
        <p class="c-hint">맞추지 않으셔도 제작할 때 얼굴이 잘 보이도록 맞춥니다.</p><button type="button" class="c-btn" data-do="moved">위치 맞추기 끝내기</button></div>`;
    }
    if (!m.video) return h;
    const s = film.shots.find(x => x.id === id), need = s.b - s.a, start = film.startOf(id), room = m.dur - need;
    if (room <= .05) return h + `<div class="c-tool"><div class="c-label">영상 전체를 씁니다<i>${m.dur.toFixed(1)}초</i></div><p class="c-hint">이 장면은 ${need}초입니다. ${room < -.2 ? '남은 시간에는 마지막 장면이 멈춰 보입니다. ' : ''}영상의 원래 소리는 나오지 않습니다.</p></div>`;
    return h + `<div class="c-tool"><div class="c-label">영상에서 쓸 부분<i id="cut-text">${clock(start)}부터 ${+need.toFixed(1)}초</i></div><div class="c-film" id="cut-film" data-id="${id}">${'<i></i>'.repeat(8)}<b style="left:${start / m.dur * 100}%;width:${need / m.dur * 100}%"></b></div><input type="range" id="cut" min="0" max="${room.toFixed(2)}" step="0.05" value="${start}" aria-label="영상에서 쓸 부분의 시작" /><p class="c-hint">영상의 원래 소리는 나오지 않습니다.</p></div>`;
  }
  const pic = id => media[id]
    ? `<div class="c-media ${slot === id ? 'on' : ''}"><button type="button" class="c-pic" data-do="see" data-id="${id}" aria-label="${esc(slotName(id))} 보기" style="background-image:url(${media[id].view})">${media[id].video ? `<em>영상 ${clock(media[id].dur)}</em>` : ''}</button><div><p>${esc(media[id].name)}</p>${acts(id)}</div></div>${tools(id)}`
    : `<button type="button" class="c-empty" data-do="pick" data-id="${id}">${id === 'poster' ? '사진 올리기' : '사진이나 영상 올리기'}<small>${D.names[id] ? `이 기기에 없는 파일입니다: ${esc(D.names[id])}` : optional(id) ? '선택 사항입니다. 비우면 앞 사진이 더 오래 나옵니다.' : id === 'poster' ? 'JPG, PNG' : '사진 JPG, PNG / 영상 MP4, MOV'}</small></button>`;
  function optional(id) {
    const s = SCENES[sceneOf(id)];
    return s.slots.length > 1 && !s.groups && s.slots.filter(x => media[x]).length >= s.min;
  }

  const filmLength = () => D.guide ? '3분 4초' : '2분 24초';
  function introPanel() {
    const pick = (v, t, small) => `<label class="c-pick"><input type="radio" name="guide" value="${v}" ${D.guide === Boolean(v) ? 'checked' : ''} /><span><b>${t}</b><small>${small}</small></span></label>`;
    return `<h2>관람 안내</h2><p class="c-lead">신랑 신부의 친구들로 나오는 캐릭터 네 명이 영화 시작 전에 하객분들께 인사드립니다. 휴대폰은 진동으로, 입장할 때는 큰 박수로, 식권은 잘 챙기시도록 안내합니다.</p>
      <div role="radiogroup" aria-label="관람 안내">${pick(1, '영상 앞에 넣기', '안내 40초가 붙어 전체 3분 4초가 됩니다.')}${pick(0, '넣지 않기', '바로 영화가 시작되며 전체 2분 24초입니다.')}</div>
      <p class="c-hint">안내 문구와 캐릭터는 정해져 있어 바꿀 수 없습니다. 등장인물은 AI로 만든 가상의 캐릭터입니다.</p>`;
  }

  function panel() {
    const s = SCENES[cur];
    if (step === 0) return `<h2>두 분과 예식 정보를 알려 주십시오</h2><p class="c-lead">${T.intro}</p>
      <div class="c-two">${field('groom') + field('bride')}</div><div class="c-two">${field('groom_en') + field('bride_en')}</div>
      <div class="c-two"><div class="c-field"><label class="c-label" for="f-date">예식 날짜</label><input type="date" id="f-date" data-f="date" min="2026-01-01" max="2039-12-31" value="${D.date}" /></div>${field('time')}</div>
      <div class="c-two">${field('venue') + field('hall')}</div>` + (T.basicFields?.(field) || '') + (!T.met ? '' : `<div class="c-field"><span class="c-label" id="met-label">처음 만난 날</span><div class="c-two" role="group" aria-labelledby="met-label"><select id="f-met" data-m="0" aria-label="월">${options(12, '월', D.met[0])}</select><select data-m="1" aria-label="일">${options(31, '일', D.met[1])}</select></div><p class="c-hint" id="seat">${seat()}</p></div>`);
    if (step === 2) return summary();
    if (cur === INTRO) return introPanel();
    let h = cur === 1 && SLOTS.some(id => !media[id]) ? `<button type="button" class="c-bulk" data-do="bulk">사진과 영상 한꺼번에 올리기<small>고르신 순서대로 빈 장면에 나눠 넣습니다 (최대 ${SLOTS.length}컷). 자리는 나중에 바꿀 수 있습니다.</small></button>` : '';
    h += `<h2>${s.name}</h2><p class="c-lead">${s.lead || ''}</p>`;
    if (s.groups) return h + s.groups.map(j => {
      const allIds = CAPTION_SLOTS['s' + j], have = allIds.filter(id => media[id]), empty = allIds.filter(id => !media[id]);
      const ids = allIds.length <= 2 ? allIds : [...have, ...empty.slice(0, Math.max(2 - have.length, 1))];
      const on = allIds.find(id => id === slot && media[id]);
      return `<div class="c-group"><div class="c-label">추억 ${j}<i>4초 · ${have.length}/${allIds.length}컷</i></div><div class="c-pair">${ids.map((id, i) => media[id]
        ? `<button type="button" data-do="see" data-id="${id}" class="${slot === id ? 'on' : ''}" aria-label="${esc(slotName(id))} 보기" style="background-image:url(${media[id].view})"></button>`
        : `<button type="button" data-do="pick" data-id="${id}" class="add">${D.names[id] ? '다시 올리기' : have.length ? '하나 더 넣기' : i ? '사진·영상 (선택)' : '사진·영상 올리기'}</button>`).join('')}</div>${on ? `<div style="margin-bottom:12px">${acts(on)}</div>${tools(on)}` : ''}${field('s' + j)}</div>`;
    }).join('');
    if (s.slots) {
      const have = s.slots.filter(id => media[id]), list = s.slots.length === 1 ? s.slots : [...have, ...s.slots.filter(id => !media[id]).slice(0, Math.max(1, s.min - have.length))];
      h += list.map(pic).join('');
      if (s.fields) h += `<div style="height:10px"></div>` + s.fields.map(k => field(k, REQUIRED.includes(k) ? '' : '비워 두면 글 없이 나옵니다.')).join('');
      else h += `<p class="c-hint">제목은 '영화 제목' 장면에서, 날짜는 기본 정보에서 바꿀 수 있습니다.</p>`;
    }
    else if (s.id === 'end') h += s.fields.map(k => field(k, REQUIRED.includes(k) ? '' : '비워 두면 글 없이 나옵니다.')).join('');
    if (s.id === 'guide') h += `<div class="c-sum">${T.met ? '' : `<div><span>날짜</span><b>${esc(shown('date').text)}</b></div>`}<div><span>시간</span><b>${esc(shown('time').text)}</b></div><div><span>예식장</span><b>${esc(shown('venue').text)}</b></div><div><span>홀</span><b>${esc(shown('hall').text)}</b></div></div><button type="button" class="c-btn" style="width:100%" data-do="basics">기본 정보에서 고치기</button>`;
    if (s.id === 'credits') {
      const label = ['신랑 부모님', '신부 부모님'], sample = ['예: 김○○  박○○', '예: 이○○  최○○', '예: 정○○  한○○'];
      h += `<p class="c-hint" style="margin:0 0 12px">${T.creditHint || `첫 줄은 '주연 ${esc(shown('groom').text)} ${esc(shown('bride').text)}'입니다. 역할을 비우면 윗줄에 이어서 나옵니다.`}</p>`
        + D.credits.map(([a, b], i) => `<div class="c-credit"><input type="text" data-c="${i}" data-p="0" maxlength="12" aria-label="${i + 1}번째 줄 역할" placeholder="역할" value="${esc(a)}" /><input type="text" id="f-credit${i}" data-c="${i}" data-p="1" maxlength="24" aria-label="${i + 1}번째 줄 이름" placeholder="${esc(!T.rows && label[i] && D.credits.length >= 4 ? label[i] : sample[i] || '이름')}" value="${esc(b)}" /><button type="button" data-do="uncredit" data-id="${i}" aria-label="${i + 1}번째 줄 빼기">빼기</button></div>`).join('')
        + (D.credits.length < MAX_CREDITS ? `<button type="button" class="c-empty" data-do="credit">한 줄 더 넣기</button>` : '') + (at('end') < 0 ? `<div style="height:10px"></div>` + field('closing', '크레딧이 끝나고 문이 열릴 때 나오는 글입니다.') : '');
    }
    return h;
  }

  function summary() {
    const { need, more } = gaps(), rows = [...need.map(x => ({ ...x, need: true })), ...more];
    target = rows;
    const count = SLOTS.filter(id => media[id]);
    return sentBox() + `<h2>${need.length ? `아직 채울 곳이 ${need.length}개 있습니다` : '거의 다 됐습니다'}</h2><p class="c-lead">${need.length ? '아래에서 하나씩 채워 주십시오.' : '영상을 처음부터 재생해 보시고, 아래 내용을 확인해 주십시오.'}</p>
      <ul class="c-check">${rows.map((x, i) => `<li class="${x.need || x.low ? 'need' : ''}"><div><b>${esc(x.b)}</b><span>${esc(x.s)}</span></div><button type="button" data-do="go" data-id="${i}" aria-label="${esc(x.b)}: ${x.act}">${x.act}</button></li>`).join('')}
      <li><div><b>이름, 날짜, 예식장</b><span>${esc([val('groom'), val('bride')].filter(Boolean).join(' · ') || '이름 없음')}, ${esc(D.date ? shown('date').text : '날짜 없음')} ${esc(val('time'))}, ${esc(val('venue') || '예식장 없음')} ${esc(val('hall'))}</span></div><button type="button" data-do="basics">고치기</button></li></ul>
      <div class="c-sum"><div><span>${T.film} '${esc(shown('title').text)}'</span><span>${filmLength()}</span></div>${T.guide ? `<div><span>관람 안내</span><span>${D.guide ? '40초, 영상 앞에 넣음' : '넣지 않음'}</span></div>` : ''}<div><span>넣은 사진과 영상</span><span>${count.length}개</span></div><div><span>받는 파일</span><span>FHD MP4</span></div><div><span>실물 식권</span><span>100매 포함</span></div><div class="total"><span>SIGNATURE</span><span>149,000원</span></div></div>
      <p class="c-hint">사진과 영상은 지금 이 기기에만 있습니다. 주문하실 때 원본을 pledio로 보내시면 그 원본으로 고화질 영상을 만들어 드립니다. 받은 원본은 예식일부터 90일 뒤 삭제합니다.</p>`;
  }

  function art(s) {
    if (s.art) return `${ART}${s.art}.webp`;
    const id = s.slots.find(x => media[x]) || s.slots[0];
    return media[id]?.view || `${ART}empty_big.webp`;
  }
  function strip() {
    const { need } = gaps(), any = SLOTS.some(id => media[id]), box = $('strip');
    box.innerHTML = LINE.map(i => [SCENES[i], i]).map(([s, i]) => `<button type="button" data-i="${i}" ${i === cur ? 'aria-current="true"' : ''}><i style="background-image:url(${art(s)})"></i>${s.name}${any && need.some(x => x.scene === i) ? '<small>채워 주십시오</small>' : i === INTRO && !D.guide ? '<small class="off">넣지 않음</small>' : ''}</button>`).join('');
    centre();
  }
  function centre() { const on = $('strip').querySelector(`[data-i="${cur}"]`); if (on) $('strip').scrollLeft = on.offsetLeft - $('strip').clientWidth / 2 + on.clientWidth / 2; }
  function nav() {
    $('steps').innerHTML = ['기본 정보', '장면 채우기', '확인·주문'].map((t, i) => `<li><button type="button" data-step="${i}" ${i === step ? 'aria-current="step"' : ''}>${t}</button></li>`).join('');
    const next = step === 0 ? '장면 채우기' : step === 2 ? (!sent ? '이 영상 주문하기' : sent.designAt === D.at ? '원본을 보냈습니다' : '바꾼 내용 다시 보내기') : cur !== FLOW.at(-1) ? `다음: ${SCENES[FLOW[FLOW.indexOf(cur) + 1]].name}` : '확인·주문';
    $('nav').innerHTML = (step ? `<button type="button" class="c-btn" data-nav="back">${step === 2 ? '작업실에 저장' : '이전'}</button>` : '') + `<button type="button" class="c-btn main" data-nav="next">${next}</button>`;
  }
  function draw() {
    body.innerHTML = panel();
    strip(); nav(); still();
    filmStrip();
  }

  // ---------- The preview ----------
  function stillTime() {
    const s = SCENES[cur];
    if (s.still) return s.id === 'credits' && focusKey === 'closing' ? 139 : step < 2 && T.stillAt[focusKey] || s.still;
    const shot = film.shots.find(x => x.id === slot && s.slots.includes(x.id)) || film.shots.find(x => s.slots.includes(x.id));
    if (T.stillAt[focusKey]) return T.stillAt[focusKey];
    if (/^s\d$/.test(focusKey)) return s.b - 16 + 4 * (focusKey[1] - 1) + 1;
    return shot.a + (shot.b - shot.a) * .62;
  }
  function label(t) {
    const s = SCENES[cur], many = film.shots.filter(x => s.slots?.includes(x.id)), i = many.findIndex(x => t >= x.a && t < x.b);
    $('now').innerHTML = t >= 0 && t < 8 && watching ? '<b>시작</b>' : `<b>${s.name}</b>${many.length > 1 && i >= 0 ? ` ${i + 1}/${many.length}` : ''}`;
    const plus = D.guide || t < 0 ? LEAD : 0; // the film starts after the guide
    $('time').textContent = watching ? `${clock(t + plus)} / ${clock(film.length + plus)}` : `${clock(s.a + plus)} ~ ${clock(s.b + plus)}`;
  }
  function still() {
    if (watching) return;
    const t = stillTime();
    frame.classList.add('edit');
    frame.classList.toggle('moving', Boolean(moving));
    show(t); label(t); mark();
  }
  // One clock for both parts: below 0 is the guide, from 0 on the film.
  let now = 0, going = false; // going: the picture is really moving, not waiting for a file
  function show(t) {
    now = t;
    if (film.setLook) mark();
    film.render(Math.max(0, t));
    intro.hidden = t >= 0;
    intro.classList.toggle('on', watching);
    $('skip').hidden = t >= 0 || !watching;
    if (t >= 0 || !watching || !introFilm.src) { introFilm.pause(); return; }
    const want = t + LEAD, off = Math.abs(introFilm.currentTime - want);
    if (going) {
      if (introFilm.paused) { introFilm.currentTime = want; introFilm.play().catch(() => {}); } else if (off > .3) introFilm.currentTime = want;
    } else { introFilm.pause(); if (off > .04) introFilm.currentTime = want; }
  }

  const music = $('music');
  // Fetched whole, because a browser can only jump to any second of a file that it has or can ask for in parts.
  let song;
  const loadMusic = () => song ||= fetch(ART + T.music).then(r => { if (!r.ok) throw r; return r.blob(); }).then(b => { music.src = URL.createObjectURL(b); }).catch(() => { song = null; });
  let introWait;
  const loadIntro = () => introWait ||= fetch(ART + 'guide.mp4?v=2').then(r => { if (!r.ok) throw r; return r.blob(); }).then(b => { introFilm.src = URL.createObjectURL(b); introFilm.preload = 'auto'; introFilm.load(); return wait(introFilm, 'loadeddata', 5000); }).catch(() => { introWait = null; });
  addEventListener('pointerdown', loadMusic, { once: true });
  function sing() {
    if (!music.src || !playing) return null;
    music.muted = muted; music.currentTime = now + LEAD;
    return music.play().catch(e => { if (e.name === 'NotAllowedError') { muted = true; icon(); } });
  }
  let last = 0, raf = 0;
  function icon() {
    $('play-icon').setAttribute('d', playing ? 'M1 1h5v16H1zM10 1h5v16h-5z' : 'M1 1l14 8-14 8z');
    $('play').setAttribute('aria-label', playing ? '멈추기' : watching ? '이어서 재생' : '처음부터 재생');
    $('scrub').hidden = !watching; $('scrub').min = D.guide ? -LEAD : 0;
    $('sound').textContent = muted ? '소리 꺼짐' : '소리 켜짐'; $('sound').setAttribute('aria-pressed', !muted);
  }
  function tick(ts) {
    if (!playing) return;
    let t = now + Math.min(.25, (ts - last) / 1000);
    last = ts;
    // Follow the music closely, without jumping when its clock ticks unevenly.
    if (!music.paused && music.readyState > 2) { const gap = music.currentTime - LEAD - t; t += Math.abs(gap) > .4 ? gap : gap * .08; }
    if (t >= film.length - .1) { stop(); return; }
    show(t); label(t);
    $('scrub').value = t;
    const i = sceneAt(t);
    if (i >= 0 && i !== cur) { cur = i; point(); centre(); label(t); }
    raf = requestAnimationFrame(tick);
  }
  const point = () => $('strip').querySelectorAll('[data-i]').forEach(b => Number(b.dataset.i) === cur ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
  async function play() {
    if (!watching) { watching = true; back = [step, cur, slot]; moving = ''; focusKey = ''; show(D.guide ? -LEAD : 0); }
    frame.classList.remove('edit', 'moving');
    playing = true; icon();
    await Promise.all([film.load(), now < 0 && Promise.race([loadIntro(), new Promise(r => setTimeout(r, 8000))]), Promise.race([loadMusic(), new Promise(r => setTimeout(r, 4000))])]);
    if (!playing) return;
    await Promise.race([sing(), new Promise(r => setTimeout(r, 1000))]);
    if (!playing) return;
    film.running = going = true;
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }
  let back = [0, 0, ''];
  function pause() { playing = false; cancelAnimationFrame(raf); music.pause(); film.running = going = false; introFilm.pause(); icon(); }
  function stop() {
    if (!watching) return;
    pause(); watching = false;
    [, cur, slot] = back;
    icon(); strip(); still();
  }
  $('play').onclick = () => playing ? pause() : play();
  $('sound').onclick = () => { muted = !muted; music.muted = muted; if (!muted && music.paused) sing(); icon(); };
  const jump = t => { if (t < 0) loadIntro().then(() => watching && show(now)); show(t); music.currentTime = t + LEAD; };
  $('skip').onclick = () => jump(0);
  $('scrub').oninput = e => {
    const t = Number(e.target.value);
    jump(t);
    const i = sceneAt(t); if (i !== cur && i >= 0) { cur = i; strip(); }
    label(t);
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });

  // ---------- Moving around ----------
  function go(toStep, toCur, toSlot = '', key = '') {
    if (watching) stop();
    step = toStep; cur = toCur; slot = toSlot; moving = ''; focusKey = '';
    draw();
    body.scrollTop = 0;
    if (matchMedia('(max-width:900px)').matches) scrollTo(0, 0);
    if (key) { const i = $('f-' + key); i?.focus({ preventScroll: true }); i?.scrollIntoView({ block: 'center' }); }
  }
  $('steps').onclick = e => { const b = e.target.closest('[data-step]'); if (b) { const i = Number(b.dataset.step); go(i, i === 1 ? cur || FLOW[0] : i === 2 ? LAST : 0); } };
  $('strip').onclick = e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (playing && (i !== INTRO || D.guide)) { cur = i; point(); jump(SCENES[i].a); return; }
    go(i ? 1 : 0, i);
  };
  $('nav').onclick = e => {
    const b = e.target.closest('[data-nav]');
    if (!b) return;
    if (b.dataset.nav === 'back') {
      if (step === 2) return save();
      return cur !== FLOW[0] ? go(1, FLOW[FLOW.indexOf(cur) - 1]) : go(0, 0);
    }
    if (step === 0) go(1, FLOW[0]); else if (step === 2) order(); else if (cur !== FLOW.at(-1)) go(1, FLOW[FLOW.indexOf(cur) + 1]); else go(2, LAST);
  };
  const save = () => window.openSaveModal ? window.openSaveModal('저장하고 원할 때 이어서 만드세요') : say('잠시 후 다시 눌러 주십시오.');
  async function order() {
    const n = gaps().need.length;
    if (n) { say(`아직 채울 곳이 ${n}개 있습니다. 위 목록에서 먼저 채워 주십시오.`); body.scrollTop = 0; scrollTo(0, 0); return; }
    if (who === 'guest') return save();
    if (sent && sent.designAt === D.at && !await payOpen()) return say('원본을 이미 보내셨습니다. 사진이나 글을 바꾸시면 다시 보내실 수 있습니다.');
    const item = window.pledioDraft.item();
    if (!item) return;
    await keep();
    await window.pledioAddToBag(item);
    if (sent && sent.designAt === D.at) location.href = './pledio_checkout'; else askSend(item.design);
  }

  // ---------- Sending the originals ----------
  const THEMES = { cinema: '시네마', royal: '로열' };
  let sent = null, sending = null; // sent: what pledio already has; sending: the AbortController of a send under way
  const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.max(1, Math.round(n / 1e6)) + 'MB';
  const koreanDay = s => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일`; };
  async function api(path, options) {
    try {
      const r = await fetch('/api/originals' + path, { credentials: 'same-origin', ...options });
      return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
    } catch (e) { if (e.name === 'AbortError') throw e; return { ok: false, status: 0, data: {} }; }
  }
  function sentBox() {
    if (!sent) return '';
    const day = koreanDay(new Date(Date.parse(sent.at) + 9 * 3600000).toISOString().slice(0, 10));
    return `<div class="c-sent"><b>${day}에 원본 ${sent.count}개(${mb(sent.bytes)})를 보내셨습니다</b><p>${(sent.theme || 'cinema') !== T.id ? `다른 테마(${THEMES[sent.theme || 'cinema']})의 영상으로 보내신 원본입니다. ` : sent.designAt === D.at ? '' : '그 뒤에 바꾸신 내용은 아직 보내지 않았습니다. '}${sent.confirmed ? '주문을 확인했습니다. ' : ''}${koreanDay(sent.deleteOn)}에 자동으로 삭제합니다.</p><button type="button" data-do="unsend">보낸 원본 지금 삭제</button></div>`;
  }
  async function unsend() {
    if (!confirm('pledio로 보내신 사진과 영상 원본을 지금 삭제하시겠습니까?\n\n삭제하면 이 원본으로 영상을 만들 수 없습니다. 이 기기에 있는 사진과 영상은 지워지지 않습니다.')) return;
    const r = await api('', { method: 'DELETE' });
    if (!r.ok) return say('삭제하지 못했습니다. 잠시 후 다시 시도해 주십시오.');
    sent = null; draw(); say('보내신 원본을 삭제했습니다.');
  }

  function extOf(m) {
    const t = m.file.type, e = (m.file.name || m.name).split('.').pop().toLowerCase();
    if (m.video) return t === 'video/webm' || e === 'webm' ? 'webm' : t === 'video/quicktime' || e === 'mov' ? 'mov' : 'mp4';
    return t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg';
  }
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n >>> 1 ^ (n & 1 ? 0xedb88320 : 0); return n; });
  async function checksum(file, stop) {
    let c = ~0;
    for (let at = 0; at < file.size; at += 4 << 20) {
      if (stop.aborted) throw new DOMException('', 'AbortError');
      for (const b of new Uint8Array(await file.slice(at, at + (4 << 20)).arrayBuffer())) c = c >>> 8 ^ TABLE[(c ^ b) & 255];
    }
    return (~c >>> 0).toString(16).padStart(8, '0');
  }
  const box = $('send');
  const payOpen = async () => { try { const p = await (await fetch('/api/pay/config')).json(); return Boolean(p.ready && !p.test); } catch { return false; } };
  const later = (ms, stop) => new Promise((ok, no) => { const t = setTimeout(ok, ms); stop.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('', 'AbortError')); }, { once: true }); });

  async function askSend(design) {
    const ids = SLOTS.filter(id => media[id]), size = ids.reduce((a, id) => a + media[id].file.size, 0);
    if (size > 3e9) return say(`원본은 모두 합쳐 3GB까지 보낼 수 있습니다. 지금은 ${mb(size)}입니다. 긴 영상을 짧게 잘라 다시 넣어 주십시오.`);
    const live = await payOpen();
    box.innerHTML = `<h2 id="send-title">원본을 보내고 주문합니다</h2>
      <p>사진과 영상 ${ids.length}개, 모두 ${mb(size)}입니다. ${size > 1e8 ? '용량이 크므로 Wi-Fi에서 보내시기를 권합니다. ' : ''}${live ? '모두 보내면 결제 화면으로 넘어갑니다.' : '모두 보내면 주문 요청이 접수되고, 적어 주신 연락처로 결제와 제작 일정을 안내해 드립니다.'}</p>${sent && (sent.theme || 'cinema') !== T.id ? `<p class="c-hint warn">전에 ${THEMES[sent.theme || 'cinema']} 영상으로 보내신 원본은 지금 보내시는 원본으로 바뀝니다.</p>` : ''}
      <label class="c-label" for="send-contact">연락처</label><input type="text" id="send-contact" maxlength="100" autocomplete="tel" placeholder="휴대폰 번호 또는 이메일" value="${esc(sent?.contact || '')}" />
      <div class="c-agree"><input type="checkbox" id="send-agree" /><label for="send-agree">사진과 영상 원본, 적어 주신 글과 연락처를 pledio로 보내는 데 동의합니다. (필수)</label></div>
      <p class="c-hint">영상 제작과 주문 안내에만 사용합니다. 예식일부터 90일 뒤 삭제하며, 주문이 확인되지 않으면 30일 뒤 삭제합니다. 그 전에도 이 화면에서 직접 삭제하실 수 있습니다. 동의하지 않으시면 원본을 보내지 않으며, 이 화면은 그대로 이용하실 수 있습니다. <a href="./pledio_legal#privacy" target="_blank" rel="noopener">개인정보처리방침</a></p>
      <p class="c-hint warn" id="send-error" role="alert"></p>
      <div class="c-row"><button type="button" class="c-btn" id="send-close">닫기</button><button type="button" class="c-btn main" id="send-go">보내고 주문하기</button></div>`;
    $('send-close').onclick = () => box.close();
    $('send-go').onclick = () => {
      const contact = $('send-contact').value.replace(/\s+/g, ' ').trim(), digits = contact.replace(/\D/g, '');
      const bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && !(digits.length >= 9 && digits.length <= 13 && /^[\d\s()+-]+$/.test(contact)) ? '휴대폰 번호나 이메일을 확인해 주십시오.' : !$('send-agree').checked ? '원본을 보내시려면 동의에 표시해 주십시오.' : '';
      $('send-error').textContent = bad;
      if (!bad) send(design, ids, contact, size);
    };
    box.showModal();
  }
  // Escape or Back must not hide the window while files are on their way. Browsers may close it anyway, so it opens again.
  box.addEventListener('cancel', e => { if (sending) e.preventDefault(); });
  box.addEventListener('close', () => { if (sending) box.showModal(); });

  const PROBLEM = {
    401: '로그인이 끝났습니다. 다시 로그인한 뒤 이어서 보내 주십시오.', 413: '파일이 너무 큽니다. 긴 영상을 짧게 잘라 다시 넣어 주십시오.',
    503: '지금은 원본을 받을 수 없습니다. 잠시 후 다시 시도하시거나 1:1 문의로 알려 주십시오.', 0: '인터넷 연결이 끊겼습니다. 연결을 확인하고 다시 눌러 주십시오. 보낸 곳부터 이어서 보냅니다.'
  };
  async function send(design, ids, contact, size) {
    const control = sending = new AbortController(), stop = control.signal;
    let lock = null;
    busy++;
    box.innerHTML = `<h2 id="send-title">원본을 보내고 있습니다</h2><p id="send-now" role="status">파일을 확인하고 있습니다.</p><progress id="send-bar" max="${size}" value="0" aria-label="보낸 양"></progress><p class="c-hint">다 보낼 때까지 이 화면을 닫지 말아 주십시오. 중간에 멈춰도 다음에 이어서 보낼 수 있습니다.</p><div class="c-row"><button type="button" class="c-btn" id="send-stop">그만 보내기</button></div>`;
    $('send-stop').onclick = () => control.abort();
    const failed = (r, text) => Object.assign(new Error('send'), { text: text || PROBLEM[r.status] || '원본을 보내지 못했습니다. 다시 누르시면 보낸 곳부터 이어서 보냅니다.' });
    try {
      lock = await navigator.wakeLock?.request('screen').catch(() => null);
      const files = [];
      for (const id of ids) {
        const m = media[id];
        if (!m.crc) {
          try { m.crc = await checksum(m.file, stop); } catch (e) { throw e.name === 'AbortError' ? e : failed({}, `${slotName(id)}의 파일을 읽지 못했습니다. 다시 올려 주십시오.`); }
          put('m/' + id, { name: m.name, video: m.video, w: m.w, h: m.h, dur: m.dur, file: m.file, shot: m.shot, crc: m.crc }).catch(() => {});
        }
        files.push({ slot: id, name: m.name, ext: extOf(m), size: m.file.size, crc: m.crc });
      }
      const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop });
      const begin = await api('/start', json({ files }));
      if (!begin.ok) throw failed(begin);
      const { token, piece } = begin.data, have = new Set(begin.data.have), jobs = [], seen = new Set();
      let done = 0;
      for (const f of files) {
        const key = `${f.crc}-${f.size}`;
        if (seen.has(key)) { done += f.size; continue; } // the same file in two scenes is sent once
        seen.add(key);
        for (let n = 0; n * piece < f.size; n++) {
          const part = media[f.slot].file.slice(n * piece, (n + 1) * piece);
          if (have.has(`${key}/${n}`)) done += part.size; else jobs.push({ f, part, path: `/${key}/${n}` });
        }
      }
      const show = () => { $('send-bar').value = done; $('send-now').textContent = `${mb(size)} 중 ${done ? mb(done) : '0MB'}를 보냈습니다. (${Math.floor(done / size * 100)}%)`; };
      show();
      let broken = null;
      await Promise.all([0, 1, 2].map(async () => {
        while (jobs.length && !broken) {
          const job = jobs.shift();
          try {
            for (let tries = 0; ; tries++) {
              const r = await api(job.path, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: job.part, signal: stop });
              if (r.ok) break;
              if (r.data.error === 'wrong_type') throw failed(r, `${slotName(r.data.slot)}의 파일 형식을 확인할 수 없습니다. JPG나 MP4로 바꿔 다시 올려 주십시오.`);
              if ((r.status && r.status < 500) || r.status === 503 || tries === 4) throw failed(r);
              await later([1000, 3000, 6000, 12000][tries], stop);
            }
            done += job.part.size;
            show();
          } catch (e) { broken ||= e; }
        }
      }));
      if (broken) throw broken;
      $('send-now').textContent = '모두 보냈습니다. 확인하고 있습니다.';
      const end = await api('/finish', json({ token, contact, agree: true, design }));
      if (!end.ok) throw failed(end);
      sent = end.data.sent;
      if (end.data.live) { busy--; sending = null; location.href = './pledio_checkout'; return; }
      box.innerHTML = `<h2 id="send-title">주문 요청을 접수했습니다</h2><p>원본 ${sent.count}개를 모두 받았습니다. 적어 주신 연락처(${esc(sent.contact)})로 결제와 제작 일정을 안내해 드리겠습니다.</p><p class="c-hint">보내신 원본은 ${koreanDay(sent.deleteOn)}에 자동으로 삭제하며, 주문이 확인되면 예식일부터 90일 뒤까지 보관합니다.</p><div class="c-row"><button type="button" class="c-btn main" id="send-done">확인</button></div>`;
      $('send-done').onclick = () => box.close();
    } catch (e) {
      const stopped = e.name === 'AbortError';
      control.abort();
      if (!stopped && !e.text) console.error(e);
      box.innerHTML = `<h2 id="send-title">${stopped ? '보내기를 멈췄습니다' : '원본을 다 보내지 못했습니다'}</h2><p>${esc(stopped ? '아직 주문되지 않았습니다. 다시 누르시면 보낸 곳부터 이어서 보냅니다. 끝까지 보내지 않으시면 이미 보낸 부분은 7일 뒤 삭제합니다.' : e.text || '잠시 후 다시 시도해 주십시오.')}</p><div class="c-row"><button type="button" class="c-btn" id="send-close">닫기</button><button type="button" class="c-btn main" id="send-again">이어서 보내기</button></div>`;
      $('send-close').onclick = () => box.close();
      $('send-again').onclick = () => send(design, ids, contact, size);
    }
    busy--;
    if (sending === control) sending = null;
    lock?.release?.().catch(() => {});
    draw();
  }

  body.onclick = e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const id = b.dataset.id, top = body.scrollTop, redo = () => { draw(); body.scrollTop = top; };
    ({
      bulk: () => choose('', true),
      pick: () => choose(id, false),
      see: () => { stop(); slot = id; moving = ''; focusKey = ''; redo(); },
      move: () => { stop(); slot = id; moving = moving === id ? '' : id; focusKey = ''; redo(); },
      moved: () => { moving = ''; redo(); },
      swap: () => askSwap(id),
      remove: () => { stop(); if (confirm(`${slotName(id)}에서 '${media[id].name}'을(를) 빼시겠습니까?`)) remove(id); },
      basics: () => go(0, 0),
      unsend: () => unsend(),
      credit: () => { D.credits.push(['', '']); changed(); redo(); $('f-credit' + (D.credits.length - 1)).focus(); },
      uncredit: () => { D.credits.splice(Number(id), 1); changed(); redraw(); redo(); },
      go: () => { const x = target[Number(id)]; x.step === 0 ? go(0, 0, '', x.key) : go(1, x.scene, x.slot, x.key); }
    })[b.dataset.do]?.();
  };

  function edited(k) {
    const n = body.querySelector(`[data-n="${k}"]`), h = body.querySelector(`[data-h="${k}"]`);
    if (n && step) n.textContent = `${D[k].length}/${FIELDS[k][1]}자`;
    if (h) { const odd = ODD.test(val(k)); h.classList.toggle('warn', odd); h.textContent = odd ? '이모지와 특수문자는 영상에 넣을 수 없습니다.' : h.dataset.hint; }
  }
  body.oninput = e => {
    const i = e.target;
    if (i.name === 'guide') { stop(); D.guide = i.value === '1'; changed(); redraw(); strip(); icon(); still(); return; }
    if (i.dataset.f) {
      const k = i.dataset.f;
      // While Korean is being typed the box may hold one letter too many; it is cut when the field is left.
      D[k] = k === 'date' ? (i.validity.valid ? i.value : '') : i.value.slice(0, FIELDS[k][1]);
      changed(); edited(k); redraw(); still();
      if (k === 'date' && T.met) $('seat').textContent = seat();
    } else if (i.dataset.c) { D.credits[i.dataset.c][i.dataset.p] = i.value.slice(0, i.maxLength); changed(); redraw(); still(); }
    else if (i.dataset.m) { D.met[i.dataset.m] = Number(i.value); $('seat').textContent = seat(); changed(); redraw(); still(); }
    else if (i.id === 'cut') {
      const m = media[slot], s = film.shots.find(x => x.id === slot);
      (D.pos[slot] ||= {}).start = Number(i.value);
      $('cut-text').textContent = `${clock(i.value)}부터 ${+(s.b - s.a).toFixed(1)}초`;
      $('cut-film').querySelector('b').style.left = i.value / m.dur * 100 + '%';
      changed(); syncMedia(); film.render(s.a);
    } else if (i.id === 'fx' || i.id === 'fy') {
      const p = film.placeOf(moving), r = i.id === 'fx' ? p.x : p.y, f = [...(D.pos[moving]?.focus || [.5, .42])];
      f[i.id === 'fx' ? 0 : 1] = r[0] + (r[1] - r[0]) * i.value / 100;
      (D.pos[moving] ||= {}).focus = f;
      changed(); syncMedia(); still();
    }
  };
  body.addEventListener('focusin', e => {
    const i = e.target, k = i.dataset.f || (i.dataset.m ? 'met' : i.dataset.c ? 'credit' + i.dataset.c : '');
    if (i.matches('input[type=text],input[type=date],select')) document.body.classList.add('typing');
    if (!k) return;
    stop();
    focusKey = k; moving = '';
    if (step === 0) cur = T.basics[k] || 0;
    else if (CAPTION_SLOTS[k]) slot = CAPTION_SLOTS[k].find(id => media[id]) || slot;
    point();
    still();
  });
  body.addEventListener('focusout', e => {
    const i = e.target;
    if (i.dataset.f && i.dataset.f !== 'date' && i.value !== D[i.dataset.f]) i.value = D[i.dataset.f] || '';
    document.body.classList.remove('typing');
    if (ready) strip();
  });

  frame.addEventListener('click', e => {
    if (watching || moving) return;
    const r = frame.getBoundingClientRect(), k = film.fieldAt ? film.fieldAt((e.clientX - r.left) / r.width * 1920, (e.clientY - r.top) / r.height * 1080) : e.target.closest?.('text[data-k]')?.dataset.k;
    if (!k) return;
    if ($('f-' + k)) $('f-' + k).focus();
    else if (['groom', 'bride', 'groom_en', 'bride_en', 'date', 'time', 'venue', 'hall', 'met'].includes(k)) go(0, 0, '', k);
    else if (k === 'title') go(1, at('title'), '', k);
  });
  // Moving a picture inside its frame by dragging it
  let drag = null;
  frame.addEventListener('pointerdown', e => {
    if (!moving) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, f: D.pos[moving]?.focus || [.5, .42], p: film.placeOf(moving), k: 1920 / frame.clientWidth };
    const c = (v, r) => Math.min(Math.max(v, r[0]), r[1]);
    drag.f = [c(drag.f[0], drag.p.x), c(drag.f[1], drag.p.y)];
    frame.setPointerCapture(e.pointerId);
  });
  frame.addEventListener('pointermove', e => {
    if (!drag || !moving) return;
    const { p } = drag, move = (v, d, per, r) => Math.min(Math.max(v - d * drag.k * per, r[0]), r[1]);
    (D.pos[moving] ||= {}).focus = [move(drag.f[0], e.clientX - drag.x, p.perX, p.x), move(drag.f[1], e.clientY - drag.y, p.perY, p.y)];
    changed(); syncMedia(); still();
    for (const [n, r, v] of [['fx', p.x, D.pos[moving].focus[0]], ['fy', p.y, D.pos[moving].focus[1]]]) if ($(n) && r[1] - r[0] > .002) $(n).value = (v - r[0]) / (r[1] - r[0]) * 100;
  });
  for (const n of ['pointerup', 'pointercancel']) frame.addEventListener(n, () => { drag = null; });

  // Eight small pictures of the clip above the "part to use" slider
  async function filmStrip() {
    const box = $('cut-film');
    if (!box) return;
    const m = media[box.dataset.id];
    if (!m.strip) {
      m.strip = (async () => {
        const v = document.createElement('video'), out = [];
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = m.url;
        await wait(v, 'loadeddata');
        for (let i = 0; i < 8; i++) { v.currentTime = m.dur * (i + .5) / 8; await wait(v, 'seeked', 4000); out.push(URL.createObjectURL(await small(v, v.videoWidth, v.videoHeight, 160))); }
        v.removeAttribute('src'); v.load();
        return out;
      })().catch(() => Array(8).fill(m.view));
    }
    const list = await m.strip;
    if (box.isConnected) box.querySelectorAll('i').forEach((i, n) => { i.style.backgroundImage = `url(${list[n]})`; });
  }

  // ---------- Start ----------
  frame.append(intro);
  document.querySelector('.c-panel').inert = true;
  syncMedia(); redraw(); draw(); icon();
  film.load();
  document.fonts.ready.then(() => { film.fontsReady(); mark(); });
  document.fonts.addEventListener?.('loadingdone', () => { film.fontsReady(); mark(); });
  if (document.readyState === 'complete' || window.pledioAuthReady) open(); else addEventListener('DOMContentLoaded', open);
})();
