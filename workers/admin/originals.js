// Originals of cinema and royal films (see functions/api/_originals.js): the list, and one ZIP per couple.
// The ZIP is the customer folder of the film tool: job.json and media/.

const CREATE_ORIGINALS = `CREATE TABLE IF NOT EXISTS originals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT,
  confirmed_at TEXT,
  delete_on TEXT,
  contact TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  files_json TEXT,
  design_json TEXT,
  pending_json TEXT
)`;
const PIECE = 8 * 1024 * 1024;
const day = 86400000;
const koreanDay = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const names = d => `${text(d.groom, 12) || "신랑"} · ${text(d.bride, 12) || "신부"}`;

export async function listOriginals(db, limit) {
  await db.prepare(CREATE_ORIGINALS).run();
  const { results } = await db.prepare(`SELECT id, sent_at, confirmed_at, delete_on, contact, bytes, files_json, design_json
    FROM originals WHERE sent_at IS NOT NULL ORDER BY sent_at DESC LIMIT ${limit}`).all();
  return results.map(({ files_json, design_json, ...r }) => {
    const d = JSON.parse(design_json);
    return { ...r, name: names(d), title: text(d.title, 10), theme: d.theme === "royal" ? "로열" : "시네마", wedding_date: d.date, time: text(d.time, 12), venue: text(d.venue, 20), count: JSON.parse(files_json).length };
  });
}

// Same rule as deleteOn in functions/api/_originals.js.
export async function confirmOriginal(db, id, confirmed) {
  const row = await db.prepare("SELECT sent_at, design_json FROM originals WHERE id = ?1 AND sent_at IS NOT NULL").bind(id).first();
  if (!row) return false;
  const wedding = koreanDay(Date.parse(JSON.parse(row.design_json).date + "T00:00:00+09:00") + 90 * day), month = koreanDay(Date.now() + 30 * day);
  const late = confirmed || wedding < month ? wedding : month, soonest = koreanDay(Date.now() + 7 * day);
  const { meta } = await db.prepare("UPDATE originals SET confirmed_at = ?1, delete_on = ?2 WHERE id = ?3")
    .bind(confirmed ? new Date().toISOString() : null, late > soonest ? late : soonest, id).run();
  return meta.changes > 0;
}

export async function deleteOriginal(env, id) {
  let cursor;
  do {
    const page = await env.PHOTOS.list({ prefix: `originals/${id}/`, cursor });
    if (page.objects.length) await env.PHOTOS.delete(page.objects.map(o => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return (await env.DB.prepare("DELETE FROM originals WHERE id = ?1").bind(id).run()).meta.changes > 0;
}

// job.json of the film tool (읽어보세요.txt there explains the keys).
export function filmJob(d, files) {
  const at = id => {
    const f = files.find(x => x.slot === id), p = d.pos?.[id];
    if (!f) return null;
    const out = { file: `${id}.${f.ext}` };
    if (Array.isArray(p?.focus) && p.focus.length === 2 && p.focus.every(Number.isFinite)) out.focus = p.focus;
    if (Number.isFinite(p?.start)) out.start = p.start;
    return out;
  };
  if (d.theme === "royal") return royalJob(d, at);
  const media = {};
  for (const k of ["groom", "bride", "couple", "quiet", "poster"]) media[k] = at(k);
  media.first = ["first1", "first2"].map(at).filter(Boolean);
  media.seasons = [1, 2, 3, 4].map(j => [at(`season${j}_1`), at(`season${j}_2`)].filter(Boolean));
  media.climax = [1, 2, 3, 4].map(j => at(`climax${j}`)).filter(Boolean);
  const credits = [["주연", `${text(d.groom, 12)}  ${text(d.bride, 12)}`]];
  for (const line of Array.isArray(d.credits) ? d.credits.slice(0, 10) : []) {
    // Two spaces between names are kept, as on the making screen.
    const [a, b] = Array.isArray(line) ? line.map(v => String(v ?? "").trim()) : [];
    if (!b) continue;
    if (a) credits.push(["", ""]);
    credits.push([a.slice(0, 12), b.slice(0, 24)]);
  }
  const met = Array.isArray(d.met) && d.met[0] && d.met[1] ? d.met : String(d.date).split("-").slice(1).map(Number);
  return {
    title: text(d.title, 10), groom: text(d.groom, 12), groom_en: text(d.groom_en, 24), bride: text(d.bride, 12), bride_en: text(d.bride_en, 24),
    groom_line: text(d.gl, 22), bride_line: text(d.bl, 18), date: d.date, time: text(d.time, 12), venue: text(d.venue, 20), hall: text(d.hall, 20),
    first_met: met, cap_first: text(d.cf, 24), cap_seasons: [1, 2, 3, 4].map(j => text(d["s" + j], 14)), cap_quiet: text(d.cq, 24),
    cap_last: text(d.cl, 24), closing: text(d.closing, 16), guide: d.guide === true, credits, media
  };
}

// For the royal film tool, whose slots and words differ. Empty words mean that the line stays empty.
function royalJob(d, at) {
  const media = Object.fromEntries(["groom", "bride", "couple"].map(k => [k, at(k)]));
  media.first = ["first1", "first2"].map(at).filter(Boolean);
  media.seasons = [1, 2, 3, 4].map(j => [at(`season${j}_1`), at(`season${j}_2`)].filter(Boolean));
  media.quiet = ["quiet1", "quiet2"].map(at).filter(Boolean);
  media.wed = ["wed1", "wed2", "wed3"].map(at).filter(Boolean);
  const letter = (own, name) => text(own, 2) || (text(name, 24).split(" ").pop() || "").slice(0, 1).toUpperCase();
  const [y, m, n] = String(d.date).split("-").map(Number), week = "일월화수목금토"[new Date(Date.UTC(y, m - 1, n)).getUTCDay()];
  return {
    theme: "royal", title: text(d.title, 10), groom: text(d.groom, 12), groom_en: text(d.groom_en, 24), groom_line: text(d.gl, 22), bride: text(d.bride, 12), bride_en: text(d.bride_en, 24), bride_line: text(d.bl, 22),
    initials: [letter(d.gi, d.groom_en), letter(d.bi, d.bride_en)].filter(Boolean), date: `${y}년 ${m}월 ${n}일 ${week}요일 ${text(d.time, 12)}`.trim(), place: [text(d.venue, 20), text(d.hall, 20)].filter(Boolean).join(" "),
    first: [text(d.f1, 14), text(d.f2, 14)], seasons: [1, 2, 3, 4].map(j => text(d["s" + j], 18)), quiet: text(d.cq, 24), last: text(d.cl, 24), closing: text(d.closing, 18), closing2: text(d.closing2, 20),
    thanks: (Array.isArray(d.credits) ? d.credits.slice(0, 10) : []).filter(Array.isArray).map(([a, b]) => [String(a ?? "").trim().slice(0, 12), String(b ?? "").trim().slice(0, 24)]).filter(([, b]) => b), media
  };
}

function crc32(bytes) {
  let c = ~0;
  for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); }
  return ~c >>> 0;
}

// Stored without compression: pictures and clips do not get smaller, and the bytes can pass straight through.
// The checksum of each file was made by the customer's browser, so the unzip program checks the whole way.
export async function zipOriginal(env, id) {
  const row = await env.DB.prepare("SELECT sent_at, files_json, design_json FROM originals WHERE id = ?1 AND sent_at IS NOT NULL").bind(id).first();
  if (!row) return null;
  const d = JSON.parse(row.design_json), files = JSON.parse(row.files_json), enc = new TextEncoder();
  const folder = names(d).replace(/[\\/:*?"<>|.\p{Cc}]/gu, "").replace(/ · /g, "_").trim() + "_" + String(d.date).replace(/[^\d-]/g, "");
  const job = enc.encode(JSON.stringify(filmJob(d, files), null, 1));
  const entries = [
    { name: `${folder}/job.json`, size: job.length, crc: crc32(job), data: job },
    ...files.map(f => ({ name: `${folder}/media/${f.slot}.${f.ext}`, size: f.size, crc: parseInt(f.crc, 16), key: `originals/${id}/${f.crc}-${f.size}/` }))
  ];
  const t = new Date(Date.parse(row.sent_at) + 9 * 3600000);
  const time = t.getUTCHours() << 11 | t.getUTCMinutes() << 5 | t.getUTCSeconds() >> 1, date = t.getUTCFullYear() - 1980 << 9 | t.getUTCMonth() + 1 << 5 | t.getUTCDate();
  const head = (e, central) => {
    const name = enc.encode(e.name), b = new Uint8Array((central ? 46 : 30) + name.length), v = new DataView(b.buffer);
    let at = 0;
    const n2 = x => { v.setUint16(at, x, true); at += 2; }, n4 = x => { v.setUint32(at, x, true); at += 4; };
    n4(central ? 0x02014b50 : 0x04034b50);
    if (central) n2(20);
    n2(20); n2(0x0800); n2(0); n2(time); n2(date); n4(e.crc); n4(e.size); n4(e.size); n2(name.length); n2(0);
    if (central) { n2(0); n2(0); n2(0); n4(0); n4(e.at); }
    b.set(name, at);
    return b;
  };
  let at = 0;
  for (const e of entries) { e.at = at; at += head(e).length + e.size; }
  const directory = entries.map(e => head(e, true)), size = directory.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
  v.setUint32(12, size, true); v.setUint32(16, at, true);
  const length = at + size + 22;

  const { readable, writable } = typeof FixedLengthStream === "undefined" ? new TransformStream() : new FixedLengthStream(length);
  const write = async bytes => { const w = writable.getWriter(); await w.write(bytes); w.releaseLock(); };
  (async () => {
    for (const e of entries) {
      await write(head(e));
      if (e.data) { await write(e.data); continue; }
      for (let n = 0; n * PIECE < e.size; n++) {
        const piece = await env.PHOTOS.get(e.key + String(n).padStart(4, "0"));
        if (!piece) throw new Error("missing piece " + e.name);
        await piece.body.pipeTo(writable, { preventClose: true });
      }
    }
    for (const b of directory) await write(b);
    await write(end);
    await writable.close();
  })().catch(err => {
    // The download breaks off, so a damaged ZIP is never taken for a complete one.
    console.error(JSON.stringify({ event: "zip_error", message: String(err) }));
    writable.abort(err).catch(() => {});
  });
  return new Response(readable, {
    headers: {
      "Content-Type": "application/zip", "Content-Length": String(length), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename="pledio.zip"; filename*=UTF-8''${encodeURIComponent(folder + ".zip")}`
    }
  });
}
