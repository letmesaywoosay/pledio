// Cloudflare Pages Function: /api/*
// Handles Google OAuth 2.0, Kakao OAuth 2.0, HMAC-SHA256 HttpOnly sessions, D1 Studio Bag sync,
// 1:1 inquiries, and orders (see _orders.js).
//
// D1 table used by inquiries (already created in pledio-db):
//   CREATE TABLE inquiries (
//     id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL,
//     status TEXT NOT NULL DEFAULT 'new', topic TEXT NOT NULL, name TEXT NOT NULL,
//     contact TEXT NOT NULL, message TEXT NOT NULL, user_id TEXT, notified_at TEXT);
//   CREATE INDEX idx_inquiries_created ON inquiries(created_at);
//   CREATE INDEX idx_inquiries_unnotified ON inquiries(id) WHERE notified_at IS NULL;
// workers/inquiry-alert emails the rows whose notified_at is empty.

import { payConfig, quoteOrder, createOrder, confirmPayment, unlinkOrders } from "./_orders.js";

// ---- Real-time Mobile Invitation RSVP (Cloudflare D1) ----
const CREATE_RSVP_INVITATIONS = `CREATE TABLE IF NOT EXISTS rsvp_invitations (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL UNIQUE,
  share_token TEXT NOT NULL,
  couple_title TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
)`;

const CREATE_RSVP_RESPONSES = `CREATE TABLE IF NOT EXISTS rsvp_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invitation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  side TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  attending INTEGER NOT NULL,
  party_size INTEGER NOT NULL,
  meal INTEGER NOT NULL,
  bus INTEGER NOT NULL,
  message TEXT NOT NULL DEFAULT ''
)`;

const CREATE_RSVP_RESPONSES_IDX = `CREATE INDEX IF NOT EXISTS idx_rsvp_inv_created
  ON rsvp_responses(invitation_id, created_at DESC)`;

const MAX_RSVP_PER_INV_HOUR = 60;
const MAX_RSVP_TOTAL_HOUR = 400;

async function ensureRsvpTables(db) {
  await db.batch([
    db.prepare(CREATE_RSVP_INVITATIONS),
    db.prepare(CREATE_RSVP_RESPONSES),
    db.prepare(CREATE_RSVP_RESPONSES_IDX)
  ]);
}

function normalizeInvitationId(raw) {
  if (typeof raw !== "string") return "demo";
  const cleaned = raw.trim();
  if (!cleaned) return "demo";
  if (/^[a-zA-Z0-9_-]{2,40}$/.test(cleaned)) return cleaned;
  return null;
}

function normalizeRsvpSide(raw) {
  if (typeof raw !== "string") return "groom";
  const s = raw.trim().toLowerCase();
  if (s === "bride" || s.includes("신부")) return "bride";
  return "groom";
}

async function getOrCreateInvitation(db, userId, fallbackTitle = "") {
  await ensureRsvpTables(db);
  let row = await db.prepare(
    "SELECT id, owner_user_id, share_token, couple_title, created_at FROM rsvp_invitations WHERE owner_user_id = ?1"
  ).bind(userId).first();
  if (row) return row;

  const id = `inv_${randomHex(5)}`;
  const shareToken = randomHex(12);
  const now = new Date().toISOString();
  await db.prepare(
    "INSERT OR IGNORE INTO rsvp_invitations (id, owner_user_id, share_token, couple_title, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"
  ).bind(id, userId, shareToken, fallbackTitle || "", now).run();

  row = await db.prepare(
    "SELECT id, owner_user_id, share_token, couple_title, created_at FROM rsvp_invitations WHERE owner_user_id = ?1"
  ).bind(userId).first();
  return row || { id, owner_user_id: userId, share_token: shareToken, couple_title: fallbackTitle, created_at: now };
}

function computeRsvpSummary(rows) {
  let attendingResponses = 0;
  let declinedResponses = 0;
  let attendingGuests = 0;
  let mealGuests = 0;
  let busGuests = 0;
  let groomGuests = 0;
  let brideGuests = 0;

  for (const r of rows) {
    const attending = Number(r.attending) === 1;
    const size = attending ? Math.max(1, Number(r.party_size) || 1) : 0;
    if (attending) {
      attendingResponses += 1;
      attendingGuests += size;
      if (Number(r.meal) === 1) mealGuests += size;
      if (Number(r.bus) === 1) busGuests += size;
      if (r.side === "bride") brideGuests += size;
      else groomGuests += size;
    } else {
      declinedResponses += 1;
    }
  }

  return {
    totalResponses: rows.length,
    attendingResponses,
    declinedResponses,
    attendingGuests,
    mealGuests,
    busGuests,
    groomGuests,
    brideGuests
  };
}

async function submitRsvp(request, env, origin) {
  if (request.headers.get("Origin") !== origin) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (!env.DB) {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  const text = await request.text();
  if (text.length > 10000) {
    return Response.json({ error: "payload_too_large" }, { status: 413 });
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  if (body.website) {
    return Response.json({ ok: true }, { status: 201 });
  }

  const invitationId = normalizeInvitationId(body.invitationId);
  if (!invitationId) {
    return Response.json({ error: "invalid_field", field: "invitationId" }, { status: 400 });
  }

  const guestName = typeof body.name === "string" ? body.name.trim() : "";
  if (!guestName || guestName.length > 50) {
    return Response.json({ error: "invalid_field", field: "name" }, { status: 400 });
  }

  const side = normalizeRsvpSide(body.side);
  const attending = body.attending !== false && body.attending !== "no" && body.attending !== 0;
  let partySize = 0;
  if (attending) {
    const n = Number(body.partySize);
    partySize = Number.isFinite(n) ? Math.max(1, Math.min(10, Math.round(n))) : 1;
  }
  const meal = attending && Boolean(body.meal) ? 1 : 0;
  const bus = attending && Boolean(body.bus) ? 1 : 0;
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 500) : "";

  try {
    await ensureRsvpTables(env.DB);

    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total, COALESCE(SUM(invitation_id = ?1), 0) AS mine FROM rsvp_responses WHERE created_at > ?2"
    ).bind(invitationId, hourAgo).first();

    if (recent && (recent.mine >= MAX_RSVP_PER_INV_HOUR || recent.total >= MAX_RSVP_TOTAL_HOUR)) {
      return Response.json({ error: "too_many" }, { status: 429 });
    }

    const now = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO rsvp_responses
        (invitation_id, created_at, side, guest_name, attending, party_size, meal, bus, message)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
    ).bind(invitationId, now, side, guestName, attending ? 1 : 0, partySize, meal, bus, message).run();

    return Response.json({
      ok: true,
      id: res?.meta?.last_row_id || null,
      invitationId,
      createdAt: now
    }, { status: 201 });
  } catch (err) {
    console.error(JSON.stringify({ event: "rsvp_submit_error", message: String(err) }));
    return Response.json({ error: "save_failed" }, { status: 500 });
  }
}

async function listRsvp(request, env, origin, sess) {
  if (!env.DB) {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }

  const url = new URL(request.url);
  const invParam = url.searchParams.get("inv");
  const tokenParam = url.searchParams.get("token");

  try {
    await ensureRsvpTables(env.DB);

    let invitationId = null;
    let mode = "demo";
    let canDelete = false;
    let shareToken = null;

    if (invParam && tokenParam) {
      const inv = await env.DB.prepare(
        "SELECT id, share_token FROM rsvp_invitations WHERE id = ?1 AND share_token = ?2"
      ).bind(invParam, tokenParam).first();
      if (!inv) {
        return Response.json({ error: "invalid_share_link" }, { status: 403 });
      }
      invitationId = inv.id;
      shareToken = inv.share_token;
      mode = "family";
      canDelete = false;
    } else if (invParam === "demo") {
      invitationId = "demo";
      mode = "demo";
      canDelete = false;
    } else if (sess) {
      const inv = await getOrCreateInvitation(env.DB, sess.sub, sess.name || "");
      invitationId = inv.id;
      shareToken = inv.share_token;
      mode = "owner";
      canDelete = true;
    } else {
      invitationId = "demo";
      mode = "demo";
      canDelete = false;
    }

    const result = await env.DB.prepare(
      `SELECT id, invitation_id, created_at, side, guest_name, attending, party_size, meal, bus, message
       FROM rsvp_responses
       WHERE invitation_id = ?1
       ORDER BY id DESC
       LIMIT 500`
    ).bind(invitationId).all();

    const rows = result?.results || [];
    const items = rows.map(r => ({
      id: r.id,
      createdAt: r.created_at,
      side: r.side,
      name: r.guest_name,
      attending: Number(r.attending) === 1,
      partySize: Number(r.party_size) || 0,
      meal: Number(r.meal) === 1,
      bus: Number(r.bus) === 1,
      message: r.message || ""
    }));

    const guestUrl = invitationId === "demo"
      ? `${origin}/pledio_invitation_demo.html`
      : `${origin}/pledio_invitation_demo.html?inv=${encodeURIComponent(invitationId)}`;
    const familyUrl = shareToken
      ? `${origin}/pledio_mypage.html?inv=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(shareToken)}#rsvp`
      : null;

    return Response.json({
      ok: true,
      mode,
      canDelete,
      invitation: {
        id: invitationId,
        guestUrl,
        familyUrl
      },
      summary: computeRsvpSummary(rows),
      items
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "rsvp_list_error", message: String(err) }));
    return Response.json({ error: "load_failed" }, { status: 500 });
  }
}

async function deleteRsvp(request, env, origin, sess, idStr) {
  if (request.headers.get("Origin") !== origin) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (!sess) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!env.DB) {
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
  const rowId = Number(idStr);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    return Response.json({ error: "invalid_id" }, { status: 400 });
  }

  try {
    await ensureRsvpTables(env.DB);
    const inv = await env.DB.prepare(
      "SELECT id FROM rsvp_invitations WHERE owner_user_id = ?1"
    ).bind(sess.sub).first();
    if (!inv) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    const res = await env.DB.prepare(
      "DELETE FROM rsvp_responses WHERE id = ?1 AND invitation_id = ?2"
    ).bind(rowId, inv.id).run();
    return Response.json({ ok: true, deleted: res?.meta?.changes || 0 });
  } catch (err) {
    console.error(JSON.stringify({ event: "rsvp_delete_error", message: String(err) }));
    return Response.json({ error: "delete_failed" }, { status: 500 });
  }
}

function unlinkRsvp(db, userId) {
  return [
    db.prepare(CREATE_RSVP_INVITATIONS),
    db.prepare("DELETE FROM rsvp_invitations WHERE owner_user_id = ?1").bind(userId)
  ];
}

const SESSION_COOKIE = "pledio_session";
const STATE_COOKIE = "pledio_oauth_state";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

function b64urlEncodeBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlEncodeStr(str) {
  return b64urlEncodeBytes(new TextEncoder().encode(str));
}

function b64urlDecodeStr(b64url) {
  const pad = "=".repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function getHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signToken(payloadObj, secret) {
  const body = b64urlEncodeStr(JSON.stringify(payloadObj));
  const key = await getHmacKey(secret);
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const sig = b64urlEncodeBytes(new Uint8Array(sigBuf));
  return `${body}.${sig}`;
}

async function verifyToken(token, secret) {
  if (!token || !secret || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const key = await getHmacKey(secret);
    const pad = "=".repeat((4 - (sig.length % 4)) % 4);
    const b64 = (sig + pad).replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    const sigBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) sigBytes[i] = bin.charCodeAt(i);

    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(body));
    if (!valid) return null;
    const payload = JSON.parse(b64urlDecodeStr(body));
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function sanitizeNext(nextParam) {
  if (!nextParam || typeof nextParam !== "string") return "/";
  if (!nextParam.startsWith("/") || nextParam.startsWith("//")) return "/";
  return nextParam;
}

function randomHex(byteLen = 16) {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
}

function makeCookie(name, value, maxAgeSec, isSecure) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

async function kakaoAuthorize(env, origin, secret, state, isSecure, scope) {
  const nonce = randomHex(16);
  const stateTok = await signToken({ ...state, nonce, exp: Math.floor(Date.now() / 1000) + 600 }, secret);
  const authUrl = new URL("https://kauth.kakao.com/oauth/authorize");
  authUrl.searchParams.set("client_id", env.KAKAO_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", `${origin}/api/auth/kakao/callback`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", nonce);
  if (scope) authUrl.searchParams.set("scope", scope);
  return { location: authUrl.toString(), cookie: makeCookie(STATE_COOKIE, stateTok, 600, isSecure) };
}

// name may be null (Kakao members who have not agreed to share it): keep the stored name then.
async function upsertUser(db, { provider, providerId, email, name, fallbackName = "회원", avatarUrl }) {
  const now = new Date().toISOString();
  const userId = `${provider}_${providerId}`;
  if (!db) {
    return { id: userId, provider, email, name: name || fallbackName, avatar_url: avatarUrl, studio_bag_json: null };
  }
  await db.prepare(`
    INSERT INTO users (id, provider, provider_id, email, name, avatar_url, created_at, last_login_at)
    VALUES (?1, ?2, ?3, ?4, COALESCE(?5, ?8), ?6, ?7, ?7)
    ON CONFLICT(provider, provider_id) DO UPDATE SET
      email = COALESCE(?4, users.email),
      name = COALESCE(?5, users.name),
      avatar_url = COALESCE(?6, users.avatar_url),
      last_login_at = ?7
  `).bind(userId, provider, String(providerId), email || null, name || null, avatarUrl || null, now, fallbackName).run();

  const row = await db.prepare("SELECT id, provider, email, name, avatar_url, studio_bag_json FROM users WHERE id = ?1")
    .bind(userId).first();
  return row || { id: userId, provider, email, name: name || fallbackName, avatar_url: avatarUrl, studio_bag_json: null };
}

function appendQuery(path, key, val) {
  const hashIdx = path.indexOf("#");
  const base = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const hash = hashIdx >= 0 ? path.slice(hashIdx) : "";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}${encodeURIComponent(key)}=${encodeURIComponent(val)}${hash}`;
}

const INQUIRY_LIMITS = { topic: 80, name: 50, contact: 100, message: 3000 };
const INQUIRY_MAX_PER_CONTACT_HOUR = 5;
const INQUIRY_MAX_TOTAL_HOUR = 200;

async function saveInquiry(request, env, origin, sess) {
  // Browsers always send Origin on POST, so this blocks forms hosted on other sites.
  if (request.headers.get("Origin") !== origin) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });

  const text = await request.text();
  if (text.length > 20000) return Response.json({ error: "payload_too_large" }, { status: 413 });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") return Response.json({ error: "invalid_json" }, { status: 400 });

  // Hidden field that people never see: only bots fill it in. Answer as if it worked.
  if (body.website) return Response.json({ ok: true });

  const data = {};
  for (const [key, max] of Object.entries(INQUIRY_LIMITS)) {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    if (!value || value.length > max) return Response.json({ error: "invalid_field", field: key }, { status: 400 });
    data[key] = value;
  }

  try {
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total, COALESCE(SUM(contact = ?1), 0) AS mine FROM inquiries WHERE created_at > ?2"
    ).bind(data.contact, hourAgo).first();
    if (recent.mine >= INQUIRY_MAX_PER_CONTACT_HOUR || recent.total >= INQUIRY_MAX_TOTAL_HOUR) {
      return Response.json({ error: "too_many" }, { status: 429 });
    }

    await env.DB.prepare(
      "INSERT INTO inquiries (created_at, topic, name, contact, message, user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ).bind(new Date().toISOString(), data.topic, data.name, data.contact, data.message, sess?.sub || null).run();
  } catch (err) {
    console.error(JSON.stringify({ event: "inquiry_error", message: String(err) }));
    return Response.json({ error: "save_failed" }, { status: 500 });
  }
  return Response.json({ ok: true }, { status: 201 });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = url.origin;
  const isSecure = url.protocol === "https:";
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();
  // Never fall back to a value in this (public) repo: without the secret, login stays off.
  const secret = env.SESSION_SECRET || "";
  const cookies = parseCookies(request.headers.get("Cookie"));

  const googleReady = Boolean(secret && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const kakaoReady = Boolean(secret && env.KAKAO_CLIENT_ID);

  // 1. GET /api/auth/me
  if (path === "/api/auth/me" && method === "GET") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    const signedOut = () => ({
      authenticated: false,
      user: null,
      providers: { google: googleReady, kakao: kakaoReady },
      callbacks: {
        google: `${origin}/api/auth/google/callback`,
        kakao: `${origin}/api/auth/kakao/callback`
      }
    });
    if (!sess) return Response.json(signedOut());

    let studioBag = null;
    if (env.DB) {
      let row;
      try {
        row = await env.DB.prepare("SELECT studio_bag_json FROM users WHERE id = ?1").bind(sess.sub).first();
        if (row && row.studio_bag_json) studioBag = JSON.parse(row.studio_bag_json);
      } catch {}
      // The member withdrew (perhaps on another device): sign this browser out too.
      // A failed query leaves row undefined, which must not sign anyone out.
      if (row === null) {
        return Response.json(signedOut(), {
          headers: { "Set-Cookie": makeCookie(SESSION_COOKIE, "", 0, isSecure) }
        });
      }
    }

    return Response.json({
      authenticated: true,
      user: {
        id: sess.sub,
        provider: sess.prv,
        name: sess.name,
        email: sess.email,
        avatarUrl: sess.pic
      },
      studioBag,
      providers: { google: googleReady, kakao: kakaoReady },
      callbacks: {
        google: `${origin}/api/auth/google/callback`,
        kakao: `${origin}/api/auth/kakao/callback`
      }
    });
  }

  // 2. POST /api/auth/logout
  if (path === "/api/auth/logout" && method === "POST") {
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.append("Set-Cookie", makeCookie(SESSION_COOKIE, "", 0, isSecure));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  // 2-1. POST /api/auth/withdraw (delete the member; their inquiries stay, no longer linked to the member)
  if (path === "/api/auth/withdraw" && method === "POST") {
    if (request.headers.get("Origin") !== origin) return Response.json({ error: "forbidden" }, { status: 403 });
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    if (!sess) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE inquiries SET user_id = NULL WHERE user_id = ?1").bind(sess.sub),
        ...unlinkOrders(env.DB, sess.sub),
        ...unlinkRsvp(env.DB, sess.sub),
        env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(sess.sub)
      ]);
    } catch (err) {
      console.error(JSON.stringify({ event: "withdraw_error", message: String(err) }));
      return Response.json({ error: "failed" }, { status: 500 });
    }
    return Response.json({ ok: true }, {
      headers: { "Set-Cookie": makeCookie(SESSION_COOKIE, "", 0, isSecure) }
    });
  }

  // 3. POST /api/studio/bag (Cloud sync for logged-in user's My Studio items)
  if (path === "/api/studio/bag" && method === "POST") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    if (!sess) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (!env.DB) return Response.json({ ok: false, reason: "no_db" });

    const text = await request.text();
    if (text.length > 120000) return Response.json({ error: "payload_too_large" }, { status: 413 });
    let parsed;
    try {
      parsed = JSON.parse(text);
      if (!Array.isArray(parsed.items)) throw new Error("invalid");
    } catch {
      return Response.json({ error: "invalid_json" }, { status: 400 });
    }

    await env.DB.prepare("UPDATE users SET studio_bag_json = ?1 WHERE id = ?2")
      .bind(JSON.stringify(parsed.items), sess.sub).run();
    return Response.json({ ok: true });
  }

  // 4. GET /api/auth/google (Start Google OAuth 2.0)
  if (path === "/api/auth/google" && method === "GET") {
    const next = sanitizeNext(url.searchParams.get("next"));
    if (!googleReady) {
      return Response.redirect(`${origin}${appendQuery(next, "auth_setup", "google")}`, 302);
    }
    const nonce = randomHex(16);
    const stateTok = await signToken({ nonce, next, exp: Math.floor(Date.now() / 1000) + 600 }, secret);
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", nonce);
    authUrl.searchParams.set("prompt", "select_account");

    const headers = new Headers({ Location: authUrl.toString() });
    headers.append("Set-Cookie", makeCookie(STATE_COOKIE, stateTok, 600, isSecure));
    return new Response(null, { status: 302, headers });
  }

  // 5. GET /api/auth/google/callback
  if (path === "/api/auth/google/callback" && method === "GET") {
    const code = url.searchParams.get("code");
    const stateParam = url.searchParams.get("state");
    const savedState = await verifyToken(cookies[STATE_COOKIE], secret);
    const next = sanitizeNext(savedState?.next);

    if (!code || !savedState || savedState.nonce !== stateParam) {
      return Response.redirect(`${origin}${appendQuery(next, "auth_error", "state_mismatch")}`, 302);
    }

    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: `${origin}/api/auth/google/callback`,
          grant_type: "authorization_code"
        })
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return Response.redirect(`${origin}${appendQuery(next, "auth_error", "google_token")}`, 302);
      }

      const profRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      const prof = await profRes.json();
      if (!profRes.ok || !prof.sub) {
        return Response.redirect(`${origin}${appendQuery(next, "auth_error", "google_profile")}`, 302);
      }

      const user = await upsertUser(env.DB, {
        provider: "google",
        providerId: prof.sub,
        email: prof.email || null,
        name: prof.name || (prof.email ? prof.email.split("@")[0] : "Google 회원"),
        avatarUrl: prof.picture || null
      });

      const sessTok = await signToken({
        sub: user.id,
        prv: "google",
        name: user.name,
        email: user.email,
        pic: user.avatar_url,
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
      }, secret);

      const headers = new Headers({ Location: `${origin}${appendQuery(next, "login", "google")}` });
      headers.append("Set-Cookie", makeCookie(SESSION_COOKIE, sessTok, SESSION_TTL_SEC, isSecure));
      headers.append("Set-Cookie", makeCookie(STATE_COOKIE, "", 0, isSecure));
      return new Response(null, { status: 302, headers });
    } catch (err) {
      console.error(JSON.stringify({ event: "google_oauth_error", message: String(err) }));
      return Response.redirect(`${origin}${appendQuery(next, "auth_error", "google_exception")}`, 302);
    }
  }

  // 6. GET /api/auth/kakao (Start KakaoTalk OAuth 2.0)
  if (path === "/api/auth/kakao" && method === "GET") {
    const next = sanitizeNext(url.searchParams.get("next"));
    if (!kakaoReady) {
      return Response.redirect(`${origin}${appendQuery(next, "auth_setup", "kakao")}`, 302);
    }
    const { location, cookie } = await kakaoAuthorize(env, origin, secret, { next }, isSecure);
    const headers = new Headers({ Location: location });
    headers.append("Set-Cookie", cookie);
    return new Response(null, { status: 302, headers });
  }

  // 7. GET /api/auth/kakao/callback
  if (path === "/api/auth/kakao/callback" && method === "GET") {
    const code = url.searchParams.get("code");
    const stateParam = url.searchParams.get("state");
    const savedState = await verifyToken(cookies[STATE_COOKIE], secret);
    const next = sanitizeNext(savedState?.next);

    // Declined the extra nickname request below: they are already logged in, just without a name.
    if (!code && savedState?.askedName) {
      const headers = new Headers({ Location: `${origin}${appendQuery(next, "login", "kakao")}` });
      headers.append("Set-Cookie", makeCookie(STATE_COOKIE, "", 0, isSecure));
      return new Response(null, { status: 302, headers });
    }

    if (!code || !savedState || savedState.nonce !== stateParam) {
      return Response.redirect(`${origin}${appendQuery(next, "auth_error", "state_mismatch")}`, 302);
    }

    try {
      const bodyParams = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: env.KAKAO_CLIENT_ID,
        redirect_uri: `${origin}/api/auth/kakao/callback`,
        code
      });
      if (env.KAKAO_CLIENT_SECRET) {
        bodyParams.set("client_secret", env.KAKAO_CLIENT_SECRET);
      }

      const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
        body: bodyParams
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return Response.redirect(`${origin}${appendQuery(next, "auth_error", "kakao_token")}`, 302);
      }

      const profRes = await fetch("https://kapi.kakao.com/v2/user/me", {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          "Content-Type": "application/x-www-form-urlencoded;charset=utf-8"
        }
      });
      const prof = await profRes.json();
      if (!profRes.ok || !prof.id) {
        return Response.redirect(`${origin}${appendQuery(next, "auth_error", "kakao_profile")}`, 302);
      }

      const kakaoAcc = prof.kakao_account || {};
      const kakaoProf = kakaoAcc.profile || prof.properties || {};
      const nickname = (!kakaoProf.is_default_nickname && kakaoProf.nickname) || null;
      const avatarUrl = kakaoProf.thumbnail_image_url || kakaoProf.profile_image_url || null;
      const email = kakaoAcc.email || null;

      const user = await upsertUser(env.DB, {
        provider: "kakao",
        providerId: String(prof.id),
        email,
        name: nickname,
        fallbackName: "카카오 회원",
        avatarUrl
      });

      const sessTok = await signToken({
        sub: user.id,
        prv: "kakao",
        name: user.name,
        email: user.email,
        pic: user.avatar_url,
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC
      }, secret);

      // Members who joined before the nickname consent item was turned on are not asked by Kakao again,
      // so ask once per login. The flag is only true when the item is enabled in the Kakao app.
      if (!nickname && kakaoAcc.profile_nickname_needs_agreement === true && !savedState.askedName) {
        const ask = await kakaoAuthorize(env, origin, secret, { next, askedName: true }, isSecure, "profile_nickname");
        const headers = new Headers({ Location: ask.location });
        headers.append("Set-Cookie", makeCookie(SESSION_COOKIE, sessTok, SESSION_TTL_SEC, isSecure));
        headers.append("Set-Cookie", ask.cookie);
        return new Response(null, { status: 302, headers });
      }

      const headers = new Headers({ Location: `${origin}${appendQuery(next, "login", "kakao")}` });
      headers.append("Set-Cookie", makeCookie(SESSION_COOKIE, sessTok, SESSION_TTL_SEC, isSecure));
      headers.append("Set-Cookie", makeCookie(STATE_COOKIE, "", 0, isSecure));
      return new Response(null, { status: 302, headers });
    } catch (err) {
      console.error(JSON.stringify({ event: "kakao_oauth_error", message: String(err) }));
      return Response.redirect(`${origin}${appendQuery(next, "auth_error", "kakao_exception")}`, 302);
    }
  }

  // 8. POST /api/inquiry (1:1 inquiry form on the support page, login not required)
  if (path === "/api/inquiry" && method === "POST") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    return saveInquiry(request, env, origin, sess);
  }

  // 9. Orders and payment
  if (path === "/api/pay/config" && method === "GET") return payConfig(env);
  if (path === "/api/orders/quote" && method === "POST") return quoteOrder(request);
  if (path === "/api/orders" && method === "POST") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    return createOrder(request, env, origin, sess);
  }
  if (path === "/api/pay/confirm" && method === "POST") return confirmPayment(request, env, origin);

  // 10. Real-time Mobile Invitation RSVP (D1)
  if (path === "/api/rsvp" && method === "POST") return submitRsvp(request, env, origin);
  if (path === "/api/rsvp" && method === "GET") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    return listRsvp(request, env, origin, sess);
  }
  const rsvpDel = path.match(/^\/api\/rsvp\/(\d+)$/);
  if (rsvpDel && method === "DELETE") {
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    return deleteRsvp(request, env, origin, sess, rsvpDel[1]);
  }

  return Response.json({ error: "not_found", path }, { status: 404 });
}
