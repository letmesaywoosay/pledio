// Cloudflare Pages Function helper: AI Image Upscaling (/api/upscale)
// Supports FAL_KEY (fal-ai/esrgan), REPLICATE_API_TOKEN (nightmareai/real-esrgan),
// and CLIPDROP_API_KEY (clipdrop image-upscaling). Pure Web Standard APIs only.

import { boughtRestorations } from "./_orders.js";

const MAX_DATA_URL_LEN = 10_000_000; // ~7.5MB binary

// Every call costs real money, so the server decides who may use it.
const FREE_PER_MEMBER = 1;      // matches the "1장 무료 체험(회원당 1회)" policy page
const TRIES_PER_MEMBER_DAY = 5; // failed tries count too; two more for each photo bought
const TRIES_TOTAL_DAY = 100;    // whole site, last 24 hours; does not stop members who still have bought photos

const CREATE_USAGE = `CREATE TABLE IF NOT EXISTS upscale_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ok INTEGER NOT NULL
)`;

const deny = (status, code, message) => Response.json({ ok: false, code, message }, { status });

// The free photo is used first, then the bought ones.
async function photosLeft(db, userId) {
  await db.prepare(CREATE_USAGE).run();
  const bought = await boughtRestorations(db, userId);
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM upscale_usage WHERE user_id = ?1 AND ok = 1").bind(userId).first();
  const free = Math.max(0, FREE_PER_MEMBER - n);
  return { bought, free, paid: Math.max(0, FREE_PER_MEMBER + bought - n) - free };
}

// Takes one use in a single statement, so parallel requests cannot slip past the limits.
async function takeUse(db, userId) {
  const left = await photosLeft(db, userId);
  const now = Date.now();
  const res = await db.prepare(`
    INSERT INTO upscale_usage (user_id, created_at, ok)
    SELECT ?1, ?2, 1
    WHERE (SELECT COUNT(*) FROM upscale_usage WHERE user_id = ?1 AND ok = 1) < ?4
      AND (SELECT COUNT(*) FROM upscale_usage WHERE user_id = ?1 AND created_at > ?3) < ?5
      AND (SELECT COUNT(*) FROM upscale_usage WHERE created_at > ?3) < ?6
  `).bind(userId, new Date(now).toISOString(), new Date(now - 86400000).toISOString(),
    FREE_PER_MEMBER + left.bought, TRIES_PER_MEMBER_DAY + left.bought * 2,
    left.paid ? Number.MAX_SAFE_INTEGER : TRIES_TOTAL_DAY).run();
  return res.meta.changes ? res.meta.last_row_id : null;
}

// Statements for a withdrawing member: keep the anonymous count for the daily limit, drop the link.
export const unlinkUpscale = (db, userId) => [
  db.prepare(CREATE_USAGE),
  db.prepare("UPDATE upscale_usage SET user_id = '' WHERE user_id = ?1").bind(userId)
];

function detectProvider(env) {
  if (env && env.FAL_KEY) return "fal";
  if (env && env.REPLICATE_API_TOKEN) return "replicate";
  if (env && env.CLIPDROP_API_KEY) return "clipdrop";
  return null;
}

function bytesToBase64(uint8) {
  let binary = "";
  const chunkSize = 8192;
  for (let i = 0; i < uint8.length; i += chunkSize) {
    const chunk = uint8.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function fetchAsDataUrl(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch upscaled output (${res.status})`);
  }
  const ct = res.headers.get("content-type") || "image/png";
  const buf = new Uint8Array(await res.arrayBuffer());
  return `data:${ct.split(";")[0]};base64,${bytesToBase64(buf)}`;
}

export async function upscaleStatus(env, sess) {
  const provider = detectProvider(env);
  let left = { free: 0, paid: 0 };
  if (sess && env.DB) {
    try { left = await photosLeft(env.DB, sess.sub); } catch {}
  }
  return Response.json({
    ok: true,
    configured: Boolean(provider),
    provider,
    signedIn: Boolean(sess),
    freeLeft: left.free,
    paidLeft: left.paid
  });
}

export async function handleUpscale(request, env, origin, sess) {
  if (request.headers.get("Origin") !== origin) return deny(403, "FORBIDDEN", "허용되지 않은 요청입니다.");
  if (!sess) return deny(401, "LOGIN_REQUIRED", "로그인이 필요합니다.");
  if (!env.DB) return deny(503, "UNAVAILABLE", "잠시 후 다시 시도해 주세요.");

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, code: "BAD_REQUEST", message: "Invalid JSON body." }, { status: 400 });
  }

  const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : "";
  const scale = Number(body.scale) === 4 ? 4 : 2;
  const faceEnhance = body.faceEnhance !== false;

  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/.test(imageDataUrl)) {
    return Response.json(
      { ok: false, code: "BAD_IMAGE", message: "지원되지 않는 이미지 형식입니다. (JPEG/PNG/WebP base64 필요)" },
      { status: 400 }
    );
  }
  if (imageDataUrl.length > MAX_DATA_URL_LEN) {
    return Response.json(
      { ok: false, code: "IMAGE_TOO_LARGE", message: "이미지 용량이 너무 큽니다. (최대 약 7MB)" },
      { status: 413 }
    );
  }

  const provider = detectProvider(env);
  if (!provider) {
    return Response.json({
      ok: false,
      code: "API_KEY_REQUIRED",
      providers: ["FAL_KEY", "REPLICATE_API_TOKEN", "CLIPDROP_API_KEY"],
      message: "AI 업스케일 API 키가 아직 Cloudflare Pages에 설정되지 않았습니다."
    });
  }

  let useId;
  try {
    // A login cookie can outlive the account, so check the member still exists.
    const member = await env.DB.prepare("SELECT id FROM users WHERE id = ?1").bind(sess.sub).first();
    if (!member) return deny(401, "LOGIN_REQUIRED", "로그인이 필요합니다.");
    useId = await takeUse(env.DB, sess.sub);
    if (useId === null) {
      const left = await photosLeft(env.DB, sess.sub);
      return left.free + left.paid
        ? deny(429, "DAILY_LIMIT", "오늘 이용 가능한 횟수를 넘었습니다. 내일 다시 시도해 주세요.")
        : deny(403, "NONE_LEFT", "이용할 수 있는 AI 복원 장수를 모두 사용하셨습니다.");
    }
  } catch (err) {
    console.error(JSON.stringify({ event: "upscale_limit_error", message: String(err) }));
    return deny(503, "UNAVAILABLE", "잠시 후 다시 시도해 주세요.");
  }

  try {
    if (provider === "fal") {
      const res = await fetch("https://fal.run/fal-ai/esrgan", {
        method: "POST",
        headers: {
          "Authorization": `Key ${env.FAL_KEY}`,
          "Content-Type": "application/json",
          // Promised in pledio_legal.html#privacy-ai: no request history, result file deleted after an hour.
          "X-Fal-Store-IO": "0",
          "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 3600 })
        },
        body: JSON.stringify({
          image_url: imageDataUrl,
          scale,
          model: scale === 4 ? "RealESRGAN_x4plus" : "RealESRGAN_x2plus",
          face: faceEnhance
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`fal.ai ${res.status}: ${errText.slice(0, 200)}`);
      }
      const result = await res.json();
      const outUrl = result && result.image && result.image.url;
      if (!outUrl) throw new Error("fal.ai response missing image.url");
      const upscaledDataUrl = await fetchAsDataUrl(outUrl);
      return Response.json({
        ok: true,
        provider: "fal",
        upscaledDataUrl,
        width: result.image.width || null,
        height: result.image.height || null
      });
    }

    if (provider === "replicate") {
      const res = await fetch("https://api.replicate.com/v1/models/nightmareai/real-esrgan/predictions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.REPLICATE_API_TOKEN}`,
          "Content-Type": "application/json",
          "Prefer": "wait=55"
        },
        body: JSON.stringify({
          input: {
            image: imageDataUrl,
            scale,
            face_enhance: faceEnhance
          }
        })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`replicate ${res.status}: ${errText.slice(0, 200)}`);
      }
      const pred = await res.json();
      const outUrl = Array.isArray(pred.output) ? pred.output[0] : pred.output;
      if (!outUrl) throw new Error(`replicate prediction incomplete (status=${pred.status || "unknown"})`);
      const upscaledDataUrl = await fetchAsDataUrl(outUrl);
      return Response.json({
        ok: true,
        provider: "replicate",
        upscaledDataUrl,
        width: null,
        height: null
      });
    }

    if (provider === "clipdrop") {
      const m = imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
      const mime = m[1] === "image/jpg" ? "image/jpeg" : m[1];
      const bytes = base64ToUint8(m[2]);
      const targetW = Math.min(4096, Math.max(512, Math.round((Number(body.width) || 1000) * scale)));
      const targetH = Math.min(4096, Math.max(512, Math.round((Number(body.height) || 750) * scale)));
      const form = new FormData();
      form.append("image_file", new Blob([bytes], { type: mime }), "photo.jpg");
      form.append("target_width", String(targetW));
      form.append("target_height", String(targetH));
      const res = await fetch("https://clipdrop-api.co/image-upscaling/v1/upscale", {
        method: "POST",
        headers: { "x-api-key": env.CLIPDROP_API_KEY },
        body: form
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`clipdrop ${res.status}: ${errText.slice(0, 200)}`);
      }
      const ct = res.headers.get("content-type") || "image/jpeg";
      const outBytes = new Uint8Array(await res.arrayBuffer());
      return Response.json({
        ok: true,
        provider: "clipdrop",
        upscaledDataUrl: `data:${ct.split(";")[0]};base64,${bytesToBase64(outBytes)}`,
        width: targetW,
        height: targetH
      });
    }

    throw new Error("No provider matched.");
  } catch (err) {
    // The member got nothing, so give the use back.
    try { await env.DB.prepare("UPDATE upscale_usage SET ok = 0 WHERE id = ?1").bind(useId).run(); } catch {}
    console.error(JSON.stringify({ event: "upscale_error", provider, message: String(err) }));
    return Response.json(
      { ok: false, code: "UPSTREAM_ERROR", provider, message: String(err && err.message || err) },
      { status: 502 }
    );
  }
}
