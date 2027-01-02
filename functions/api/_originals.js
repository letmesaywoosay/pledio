// The originals (pictures and clips) of a cinema or royal film, sent from pledio_cinema.html or pledio_royal.html
// when the customer orders. A member has one send at a time, whichever film it is for.
//
// They are kept in the private R2 bucket bound as PHOTOS, in pieces, because Cloudflare refuses requests over 100 MB:
//   originals/<id>/<crc32>-<size>/<piece number, 4 digits>
// The site never serves them. Only the admin page can (workers/admin/originals.js), and workers/inquiry-alert
// deletes them on delete_on. All three have the same CREATE TABLE.
//
// start: the page says which files it will send and learns which pieces are already here, so an interrupted or
// repeated send continues. part: one piece. finish: everything is checked, and only then replaces what was sent before.
import { paymentsLive } from "./_orders.js";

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

export const PIECE = 8 * 1024 * 1024;
const MB = 1e6;
const MAX_VIDEO = 500 * MB, MAX_PICTURE = 60 * MB, MAX_TOTAL = 3000 * MB;
const MAX_ALL = 200_000 * MB; // of everyone together, so that misuse cannot run up a large bill
const COMMON = ["groom", "bride", "couple", "first1", "first2", ...[1, 2, 3, 4].flatMap(j => [`season${j}_1`, `season${j}_2`])];
const CINEMA_EXTRA = ["first3", "first4", ...[1, 2, 3, 4].flatMap(j => [`season${j}_3`, `season${j}_4`]), "quiet2", "climax5", "climax6", "climax7", "climax8", "climax9", "climax10"];
const THEMES = {
  cinema: { name: "시네마", slots: [...COMMON, ...CINEMA_EXTRA, "quiet", "climax1", "climax2", "climax3", "climax4", "poster"] },
  royal: { name: "로열", slots: [...COMMON, "quiet1", "quiet2", "wed1", "wed2", "wed3"] }
};
const SLOTS = [...new Set(Object.values(THEMES).flatMap(t => t.slots))];
const PICTURES = ["jpg", "png", "webp"], VIDEOS = ["mp4", "mov", "webm"];

const fail = (status, error, extra) => Response.json({ error, ...extra }, { status });
const prefix = id => `originals/${id}/`;
const fileKey = f => `${f.crc}-${f.size}`;
const pieces = size => Math.ceil(size / PIECE);
const pieceKey = (id, key, n) => `${prefix(id)}${key}/${String(n).padStart(4, "0")}`;
const sizes = files => new Map(files.map(f => [fileKey(f), f.size]));
const total = files => [...sizes(files).values()].reduce((a, b) => a + b, 0);
const day = 86400000;
const koreanDay = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

// 90 days after the wedding, as the privacy policy says. A send whose order is not confirmed goes after 30 days.
// Never sooner than 7 days, in case the wedding date was typed wrong. The admin page has the same rule.
export function deleteOn(weddingDate, confirmed, now = Date.now()) {
  const wedding = koreanDay(Date.parse(weddingDate + "T00:00:00+09:00") + 90 * day);
  const late = confirmed || wedding < koreanDay(now + 30 * day) ? wedding : koreanDay(now + 30 * day);
  const soonest = koreanDay(now + 7 * day);
  return late > soonest ? late : soonest;
}

async function stored(bucket, id) {
  const found = new Map();
  let cursor;
  do {
    const page = await bucket.list({ prefix: prefix(id), cursor });
    for (const o of page.objects) found.set(o.key, o.size);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found;
}

async function drop(bucket, keys) {
  for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
}

const row = (env, userId) => env.DB.prepare("SELECT * FROM originals WHERE user_id = ?1").bind(userId).first();

function cleanFiles(list) {
  if (!Array.isArray(list) || !list.length || list.length > SLOTS.length) return null;
  const seen = new Set(), files = [];
  for (const f of list) {
    const video = VIDEOS.includes(f?.ext);
    if (!SLOTS.includes(f?.slot) || seen.has(f.slot) || (!video && !PICTURES.includes(f.ext)) || (video && f.slot === "poster")) return null;
    if (!/^[0-9a-f]{8}$/.test(f.crc) || !Number.isInteger(f.size) || f.size < 1 || f.size > (video ? MAX_VIDEO : MAX_PICTURE)) return null;
    seen.add(f.slot);
    files.push({ slot: f.slot, name: String(f.name ?? "").slice(0, 120), ext: f.ext, size: f.size, crc: f.crc });
  }
  return files;
}

async function readJson(request, max) {
  const text = await request.text();
  if (text.length > max) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}

async function start(request, env, sess) {
  const files = cleanFiles((await readJson(request, 20000))?.files);
  if (!files) return fail(400, "invalid_files");
  if (total(files) > MAX_TOTAL) return fail(413, "too_large");
  await env.DB.prepare(CREATE_ORIGINALS).run();
  const old = await row(env, sess.sub);
  const bytes = total([...files, ...JSON.parse(old?.files_json || "[]")]);
  const others = await env.DB.prepare("SELECT COALESCE(SUM(bytes), 0) AS n FROM originals WHERE user_id <> ?1").bind(sess.sub).first();
  if (others.n + bytes > MAX_ALL) {
    console.error(JSON.stringify({ event: "originals_full", bytes: others.n }));
    return fail(503, "full");
  }
  const now = new Date().toISOString(), token = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO originals (id, user_id, created_at, updated_at, bytes, pending_json) VALUES (?1, ?2, ?3, ?3, ?4, ?5)
    ON CONFLICT (user_id) DO UPDATE SET updated_at = ?3, bytes = ?4, pending_json = ?5`)
    .bind(crypto.randomUUID().replaceAll("-", ""), sess.sub, now, bytes, JSON.stringify({ token, files })).run();
  const { id } = await row(env, sess.sub);
  // An earlier send that was given up may have left other files behind.
  const keep = sizes([...files, ...JSON.parse(old?.files_json || "[]")]), have = [], extra = [];
  for (const [k, size] of await stored(env.PHOTOS, id)) {
    const [key, n] = k.slice(prefix(id).length).split("/");
    if (!keep.has(key)) extra.push(k);
    else if (size === Math.min(PIECE, keep.get(key) - Number(n) * PIECE)) have.push(`${key}/${Number(n)}`);
  }
  await drop(env.PHOTOS, extra);
  return Response.json({ token, piece: PIECE, have });
}

// By content, not by the claimed type.
function looksRight(ext, b) {
  const tag = at => String.fromCharCode(...b.subarray(at, at + 4));
  if (ext === "jpg") return b[0] === 0xff && b[1] === 0xd8;
  if (ext === "png") return tag(0) === "\x89PNG";
  if (ext === "webp") return tag(0) === "RIFF" && tag(8) === "WEBP";
  if (ext === "webm") return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  return ["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"].includes(tag(4));
}

async function part(request, env, sess, key, n) {
  const own = await row(env, sess.sub);
  const file = JSON.parse(own?.pending_json || "null")?.files.find(f => fileKey(f) === key);
  if (!file || n >= pieces(file.size)) return fail(409, "start_again");
  const size = Math.min(PIECE, file.size - n * PIECE);
  if (Number(request.headers.get("Content-Length") || size) !== size) return fail(400, "wrong_size");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length !== size) return fail(400, "wrong_size");
  if (n === 0 && !looksRight(file.ext, bytes)) return fail(400, "wrong_type", { slot: file.slot });
  await env.PHOTOS.put(pieceKey(own.id, key, n), bytes);
  return Response.json({ ok: true });
}

async function finish(request, env, sess) {
  const body = await readJson(request, 40000);
  const contact = typeof body?.contact === "string" ? body.contact.replace(/\s+/g, " ").trim() : "";
  const d = body?.design;
  if (contact.length < 5 || contact.length > 100) return fail(400, "contact");
  if (body.agree !== true) return fail(400, "agree");
  if (!d || typeof d !== "object" || !Object.hasOwn(THEMES, d.theme) || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || Number.isNaN(Date.parse(d.date))) return fail(400, "design");
  const own = await row(env, sess.sub), pending = JSON.parse(own?.pending_json || "null");
  if (!pending || pending.token !== body.token) return fail(409, "start_again");
  const theme = THEMES[d.theme];
  if (pending.files.some(f => !theme.slots.includes(f.slot))) return fail(400, "invalid_files");
  const have = await stored(env.PHOTOS, own.id), wanted = sizes(pending.files);
  for (const [key, size] of wanted) {
    for (let n = 0; n < pieces(size); n++) {
      if (have.get(pieceKey(own.id, key, n)) !== Math.min(PIECE, size - n * PIECE)) return fail(409, "missing_pieces");
    }
  }

  const now = new Date().toISOString(), live = paymentsLive(env), bytes = total(pending.files);
  const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const names = `${text(d.groom, 12) || "신랑"} · ${text(d.bride, 12) || "신부"}`;
  const confirmed = Boolean(own.confirmed_at);
  const changes = [
    env.DB.prepare(`UPDATE originals SET updated_at = ?1, sent_at = ?1, delete_on = ?2, contact = ?3, bytes = ?4,
      files_json = ?5, design_json = ?6, pending_json = NULL WHERE id = ?7`)
      .bind(now, deleteOn(d.date, confirmed), contact, bytes, JSON.stringify(pending.files), JSON.stringify(d), own.id)
  ];
  // While online payment is closed, orders arrive as 1:1 inquiries, which are also emailed to the owner.
  // At most one inquiry an hour from the same member, so sending again does not flood the inbox.
  if (!live) {
    changes.push(env.DB.prepare(`INSERT INTO inquiries (created_at, topic, name, contact, message, user_id)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM inquiries WHERE user_id = ?6 AND topic = ?2 AND created_at > ?7)`)
      .bind(now, `${theme.name} ${own.sent_at ? "원본 다시 보냄" : "영상 주문 요청"}`, names, contact,
        [`${theme.name} 식전영상 '${text(d.title, 10)}'`, `예식: ${d.date} ${text(d.time, 12)} ${text(d.venue, 20)}`,
          `사진과 영상: ${pending.files.length}개, ${Math.max(1, Math.round(bytes / MB))}MB`, "관리자 페이지의 '원본'에서 내려받을 수 있습니다."].join("\n"),
        sess.sub, new Date(Date.now() - 3600000).toISOString()));
  }
  await env.DB.batch(changes);
  // Only now is the previous send no longer needed.
  await drop(env.PHOTOS, [...have.keys()].filter(k => !wanted.has(k.slice(prefix(own.id).length).split("/")[0])))
    .catch(err => console.error(JSON.stringify({ event: "originals_clean_error", message: String(err) })));
  return Response.json({ ok: true, live, sent: view({ ...own, sent_at: now, delete_on: deleteOn(d.date, confirmed), contact, bytes,
    files_json: JSON.stringify(pending.files), design_json: JSON.stringify(d) }) });
}

const view = r => r?.sent_at ? {
  at: r.sent_at, count: JSON.parse(r.files_json).length, bytes: r.bytes, deleteOn: r.delete_on,
  confirmed: Boolean(r.confirmed_at), contact: r.contact, designAt: JSON.parse(r.design_json).at || "", theme: JSON.parse(r.design_json).theme
} : null;

// Files first: once the row is gone, nothing would lead back to them.
export async function removeOriginals(env, userId) {
  if (!env.PHOTOS) return;
  await env.DB.prepare(CREATE_ORIGINALS).run();
  const own = await row(env, userId);
  if (!own) return;
  await drop(env.PHOTOS, [...(await stored(env.PHOTOS, own.id)).keys()]);
  await env.DB.prepare("DELETE FROM originals WHERE id = ?1").bind(own.id).run();
}

// A paid order for the film counts as confirmed, so the files stay until 90 days after the wedding.
export async function confirmOriginals(env, userId) {
  if (!userId) return;
  await env.DB.prepare(CREATE_ORIGINALS).run();
  const own = await row(env, userId);
  if (!own?.sent_at || own.confirmed_at) return;
  await env.DB.prepare("UPDATE originals SET confirmed_at = ?1, delete_on = ?2 WHERE id = ?3")
    .bind(new Date().toISOString(), deleteOn(JSON.parse(own.design_json).date, true), own.id).run();
}

// path: what follows /api/originals
export async function handleOriginals(request, env, sess, method, path) {
  if (!env.PHOTOS) return fail(503, "unavailable");
  try {
    if (path === "" && method === "GET") {
      await env.DB.prepare(CREATE_ORIGINALS).run();
      return Response.json({ sent: view(await row(env, sess.sub)) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (path === "" && method === "DELETE") { await removeOriginals(env, sess.sub); return Response.json({ ok: true }); }
    if (path === "/start" && method === "POST") return await start(request, env, sess);
    if (path === "/finish" && method === "POST") return await finish(request, env, sess);
    const piece = path.match(/^\/([0-9a-f]{8}-\d{1,10})\/(\d{1,3})$/);
    if (piece && method === "PUT") return await part(request, env, sess, piece[1], Number(piece[2]));
    return fail(404, "not_found");
  } catch (err) {
    console.error(JSON.stringify({ event: "originals_error", path, message: String(err) }));
    return fail(500, "failed");
  }
}
