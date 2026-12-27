/* Shared by the three invitation designs. Shows only what the couple typed: anything left empty is hidden,
   and the samples written into each page are for the demo only. */
(() => {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const str = (s) => String(s == null ? "" : s).trim();
  const join = (list, sep) => list.map(str).filter(Boolean).join(sep);
  const show = (sel, on) => document.querySelectorAll(sel).forEach((el) => { el.hidden = !on; });
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function parentsHtml(b, lang) {
    const p = b.parents || {};
    return ["bride", "groom"].map((side) => {
      const names = esc(join([p[side + "Father"], p[side + "Mother"]], " · "));
      if (!names) return "";
      if (lang === "en") return `<p><strong>${esc(str(b[side + "En"]) || b[side + "Ko"])}</strong>, ${side === "bride" ? "daughter" : "son"} of ${names}</p>`;
      const role = esc(str(p[side + "Role"]) || (side === "bride" ? "딸" : "아들"));
      return `<p><strong>${names}</strong>의 ${role} <strong>${esc(b[side + "Ko"])}</strong></p>`;
    }).join("");
  }

  /* Photos. The three samples are for the demo page and the editor preview; guests only ever see the couple's own. */
  const SAMPLE_PHOTOS = ["gallery-01-conservatory", "gallery-02-courtyard", "gallery-03-waltz"]
    .map((name) => ({ url: `./assets/atelier/${name}.webp`, w: 600, h: 800 }));
  let album = null, preview = false, tabs = null;
  const showSection = (el, on) => {
    if (!el) return;
    el.hidden = !on;
    const line = el.previousElementSibling;
    if (line && /divider|flourish|ornament/.test(line.className)) line.hidden = !on;
  };

  function photos(COPY, mine, trial) {
    const own = mine.length > 0;
    const list = own ? mine : preview || trial ? SAMPLE_PHOTOS : [];
    Object.assign(COPY.ko, {
      albumTitle: "우리의 사진첩", albumHint: list.length > 1 ? "사진을 옆으로 넘기고, 눌러서 크게 보실 수 있습니다." : "사진을 눌러서 크게 보실 수 있습니다.",
      albumNote: "예시 사진입니다. 편집기의 ‘사진’ 탭에서 사진을 올리시면 바뀝니다."
    });
    Object.assign(COPY.en, {
      albumTitle: "Our Album", albumHint: list.length > 1 ? "Swipe through the photos, and tap one to enlarge it." : "Tap the photo to enlarge it.",
      albumNote: "These are sample photos. Add your own in the editor's photo tab."
    });
    show("#albumNote", preview && !own);
    show("#albumTrial", Boolean(trial));
    showSection(document.getElementById("portrait"), list.length > 0);
    showSection(document.getElementById("album"), list.length > 0);
    if (!list.length) return;
    album = album || window.pledioAlbum.mount(document.querySelector("[data-album]"));
    album.set(list);

    // The 3D card of Dorée and Najeon holds the first three.
    if (!window.pledioInvitation.folio) return;
    tabs = tabs || ["ko", "en"].map((l) => [1, 2, 3].map((n) => COPY[l]["tab" + n]));
    ["ko", "en"].forEach((l, k) => [1, 2, 3].forEach((n, i) => { COPY[l]["tab" + n] = own ? ["I", "II", "III"][i] : tabs[k][i]; }));
    const first = own ? mine.slice(0, 3) : [];
    document.querySelectorAll(".folio-tab").forEach((tab, i) => { tab.hidden = own && (first.length < 2 || i >= first.length); });
    document.getElementById("customPhotoInput").parentElement.hidden = !trial;
    window.pledioInvitation.folio(own ? first.map((x, i) => ({
      src: x.url, titleKo: `${COPY.ko.brideName} & ${COPY.ko.groomName}`, titleEn: `${COPY.en.brideName} & ${COPY.en.groomName}`,
      idx: first.length > 1 ? `0${i + 1} / 0${first.length}` : ""
    })) : null);
  }

  /* Background music. Notes are scheduled seconds ahead, so stopping has to close the sound itself:
     clearing the timer alone left them ringing after the button was pressed. */
  function music(play, every) {
    let ctx = null, out = null, timer = null;
    const beat = () => { if (ctx && !document.hidden) play(ctx, out); };
    document.addEventListener("visibilitychange", () => {
      if (ctx) (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
    });
    return {
      get on() { return Boolean(ctx); },
      start() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (ctx || !AC) return;
        ctx = new AC();
        out = ctx.createGain();
        out.connect(ctx.destination);
        ctx.resume().catch(() => {});
        beat();
        timer = setInterval(beat, every);
      },
      stop() {
        if (!ctx) return;
        clearInterval(timer);
        const c = ctx, g = out.gain;
        ctx = out = null;
        g.setValueAtTime(1, c.currentTime);
        g.linearRampToValueAtTime(0, c.currentTime + 0.08);
        setTimeout(() => c.close().catch(() => {}), 120);
      }
    };
  }

  // The sample pages and the editor preview keep no reply (see submitRsvp), so say so instead of "delivered".
  function sample(COPY, isPreview) {
    preview = isPreview;
    photos(COPY, [], !isPreview);
    const ko = isPreview ? "미리보기" : "샘플 청첩장", en = isPreview ? "a preview" : "a sample invitation";
    const tellKo = (what) => `실제 청첩장에서는 신랑·신부님께 “${what}”으로 전달됩니다. 지금은 ${ko}이므로 저장되지 않았습니다.`;
    const tellEn = (what) => `On a real invitation, the couple would see “${what}”. This is ${en}, so nothing was saved.`;
    Object.assign(COPY.ko, {
      privacyNote: `${ko}입니다. 적으신 내용은 저장되거나 전달되지 않습니다.`,
      doneTitle: "답장을 보내면 이렇게 보입니다", editBtn: "다시 적어 보기",
      toastRsvp: `${ko}이므로 답장은 저장되지 않았습니다.`,
      sumYes: (n, c) => tellKo(`${n}님, 총 ${c}명 참석`), sumNo: (n) => tellKo(`${n}님, 불참`)
    });
    Object.assign(COPY.en, {
      privacyNote: `This is ${en}. Nothing you enter is saved or sent.`,
      doneTitle: "Your reply would be sent like this", editBtn: "Try again",
      toastRsvp: `This is ${en}, so your reply was not saved.`,
      sumYes: (n, c) => tellEn(`${n}, ${c} attending`), sumNo: (n) => tellEn(`${n}, not attending`)
    });
  }

  // dt: the page's own formatted dates (venueKo, venueEn, footerEn) or null.
  function fill(COPY, cfg, dt) {
    const b = cfg.basic || {}, v = cfg.venue || {}, ko = COPY.ko, en = COPY.en;
    const nl = (s) => esc(str(s)).replace(/\r?\n/g, "<br />");

    ko.parentsHtml = parentsHtml(b, "ko");
    en.parentsHtml = parentsHtml(b, "en");
    show(".family-lines, .parents-block", Boolean(ko.parentsHtml));
    show(".family-card", Boolean(ko.parentsHtml) || !document.getElementById("contactToggleBtn").hidden);

    ko.greetingQuote = nl(b.greetingQuote);
    ko.greetingBody = nl(b.greetingBody);
    en.greetingQuote = "Two lives becoming one quiet radiance,<br />exchanging vows among the people we love.";
    if (/오월/.test(ko.footerQuote)) ko.footerQuote = "가장 빛나는 날, 함께해 주셔서 감사합니다";
    en.footerQuote = "We cannot wait to celebrate with you";

    const nameKo = str(v.nameKo) || str(v.nameEn), nameEn = str(v.nameEn) || str(v.nameKo);
    ko.heroVenue = ko.heroLoc = ko.venueName = join([nameKo, v.hallName], " · ");
    en.heroVenue = en.heroLoc = nameEn.toUpperCase();
    en.venueName = nameEn;
    ko.venueHeading = nameKo || "예식 안내";
    en.venueHeading = nameEn || "The Wedding Day";
    show('[data-i18n="venueName"]', Boolean(ko.venueName));
    ko.venueAddr = ko.venueDesc = join([esc(v.address), dt && esc(dt.venueKo)], "<br />");
    en.venueAddr = en.venueDesc = join([esc(v.address), dt && esc(dt.venueEn)], "<br />");
    ko.footerMeta = en.footerMeta = join([nameEn.toUpperCase(), dt && dt.footerEn], " · ");
    ko.modalAddr = en.modalAddr = str(v.address);
    show("#copyAddrBtn", Boolean(ko.modalAddr));
    show(".map-svg-box", false); // a drawing of the sample venue

    ko.infoPark = "주차";
    en.infoPark = "Parking";
    [["infoSubVal", v.subwayInfo], ["infoParkVal", v.parkingInfo]].forEach(([key, val]) => {
      ko[key] = en[key] = str(val);
      const el = document.querySelector(`[data-i18n="${key}"]`);
      if (el) el.parentElement.hidden = !str(val);
    });

    const rows = (Array.isArray(v.timeline) ? v.timeline : []).filter((it) => it && (str(it.time) || str(it.title)));
    const prog = document.getElementById("programme");
    show(".timeline-grid", rows.length > 0);
    if (prog) {
      prog.hidden = !rows.length;
      if (/divider/.test(prog.previousElementSibling.className)) prog.previousElementSibling.hidden = !rows.length;
    }

    const colors = Array.isArray(v.dressSwatches) ? v.dressSwatches : [];
    const label = str(v.dressCodeLabel);
    ko.dressCodeLabel = en.dressCodeLabel = label || "DRESS CODE";
    ko.dressTitle = en.dressTitle = label.replace(/^dress code\s*[·:-]?\s*/i, "");
    ko.dressSub = en.dressSub = "";
    show('[data-i18n="dressTitle"]', Boolean(ko.dressTitle));
    show('[data-i18n="dressSub"]', false);
    show(".swatch-row", colors.length > 0);
    show(".dress-code-box, .dress-block", Boolean(label) || colors.length > 0);
    show(".venue-editorial-card .atelier-rule", rows.length > 0 || Boolean(label) || colors.length > 0);

    const d = str(b.rsvpDeadline).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    ko.rsvpNote = d ? `${d[1]}년 ${Number(d[2])}월 ${Number(d[3])}일까지 참석 여부를 알려주세요.` : "참석 여부를 알려주세요.";
    en.rsvpNote = d ? `Kindly reply by ${MONTHS[d[2] - 1]} ${Number(d[3])}, ${d[1]}.` : "Kindly let us know if you can attend.";

    photos(COPY, ((cfg.gallery && cfg.gallery.photos) || []).filter((x) => x && x.url), false);
    let n = 0;
    document.querySelectorAll(".section-num").forEach((el) => {
      if (!el.closest("[hidden]")) el.textContent = String(++n).padStart(2, "0");
    });
  }

  function mealLabel(opt) {
    return /^식사|안 함/.test(opt) ? opt : `식사: ${opt}`;
  }

  // Calendar file. Without cfg (the demo page) it uses the given sample.
  function downloadIcs(cfg, date, sample) {
    const b = (cfg && cfg.basic) || {}, v = (cfg && cfg.venue) || {};
    const t = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, " ");
    const utc = (d) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const names = cfg ? `${b.brideKo} & ${b.groomKo} 결혼식` : sample.title;
    const place = cfg ? join([v.nameKo || v.nameEn, v.hallName, v.address], ", ") : sample.place;
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//pledio//invitation//KO", "BEGIN:VEVENT",
      `UID:${utc(date)}-${Math.random().toString(36).slice(2)}@pledio.studio`, `DTSTAMP:${utc(new Date())}`,
      `DTSTART:${utc(date)}`, `DTEND:${utc(new Date(date.getTime() + 3.5 * 3600 * 1000))}`,
      `SUMMARY:${t(names)}`];
    if (place) lines.push(`LOCATION:${t(place)}`);
    lines.push("END:VEVENT", "END:VCALENDAR");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
    a.download = "pledio-wedding.ics";
    a.click();
  }

  // Covers a real couple's page until their details are in, so guests never see the sample couple.
  function load(id, onData) {
    const box = document.createElement("div");
    box.id = "invitationGate";
    box.setAttribute("role", "status");
    box.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:32px;text-align:center;background:#f6f1ea;color:#2b2925;line-height:1.7";
    document.body.appendChild(box);
    const fail = (title, text, retry) => {
      box.innerHTML = `<p style="font-size:19px;font-weight:700">${title}</p><p style="font-size:14px;color:#5f5a52">${text}</p>`;
      if (!retry) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "다시 시도";
      btn.style.cssText = "margin-top:8px;padding:11px 26px;border:1px solid #2b2925;border-radius:999px;background:none;color:inherit;font:inherit;font-size:14px;cursor:pointer";
      btn.onclick = () => window.location.reload();
      box.appendChild(btn);
    };
    fetch(`/api/invitations/public?id=${encodeURIComponent(id)}`)
      .then((res) => res.ok ? res.json() : Promise.reject(new Error(String(res.status))))
      .then((data) => {
        if (!data.config) return fail("아직 준비 중이거나 찾을 수 없는 청첩장입니다", "받으신 링크가 맞는지 신랑·신부님께 확인해 주십시오.");
        if (onData(data) !== false) box.remove();
      })
      .catch(() => fail("청첩장을 불러오지 못했습니다", "잠시 후 다시 시도해 주십시오.", true));
  }

  window.pledioInvitation = { sample, fill, photos, music, mealLabel, downloadIcs, load, relabel: () => album && album.label() };
})();
