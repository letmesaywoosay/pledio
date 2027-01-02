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

import { payConfig, quoteOrder, createOrder, myOrders, confirmPayment, unlinkOrders, paymentsLive, boughtInvitation } from "./_orders.js";
import { upscaleStatus, handleUpscale, unlinkUpscale } from "./_upscale.js";
import { cleanPhotos, withPhotoLinks, uploadPhoto, servePhoto, existingPhotos, deleteUnusedPhotos } from "./_photos.js";
import { handleOriginals, removeOriginals } from "./_originals.js";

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

const CREATE_INVITATIONS = `CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_user_id TEXT NOT NULL UNIQUE,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`;

const CREATE_INVITATIONS_SLUG_IDX = `CREATE INDEX IF NOT EXISTS idx_invitations_slug
  ON invitations(slug)`;

// Links that the owner opened by hand in workers/admin, for couples who paid outside the site (PREMIUM).
const CREATE_INVITATION_ACCESS = `CREATE TABLE IF NOT EXISTS invitation_access (
  owner_user_id TEXT PRIMARY KEY,
  opened_at TEXT NOT NULL
)`;
// One row: when real payments were first seen. Invitations saved before that stay open for good,
// because their links may already be with the guests.
const CREATE_INVITATION_PAYWALL = `CREATE TABLE IF NOT EXISTS invitation_paywall (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  since TEXT NOT NULL
)`;

// Studio items of members who withdrew, kept so they can carry on if they join again (see keepStudio).
// workers/inquiry-alert deletes rows past delete_after and has the same CREATE TABLE.
const KEEP_DAYS = 90;
const MAX_BAG_CHARS = 120000;
const CREATE_WITHDRAWN_STUDIO = `CREATE TABLE IF NOT EXISTS withdrawn_studio (
  member_key TEXT PRIMARY KEY,
  studio_bag_json TEXT NOT NULL,
  delete_after TEXT NOT NULL
)`;

const CREATE_USER_ONBOARDING = `CREATE TABLE IF NOT EXISTS user_onboarding (
  user_id TEXT PRIMARY KEY,
  completed_at TEXT NOT NULL
)`;

const MAX_RSVP_PER_INV_HOUR = 60;
const MAX_RSVP_TOTAL_HOUR = 400;

async function ensureRsvpTables(db) {
  await db.batch([
    db.prepare(CREATE_RSVP_INVITATIONS),
    db.prepare(CREATE_RSVP_RESPONSES),
    db.prepare(CREATE_RSVP_RESPONSES_IDX),
    db.prepare(CREATE_INVITATIONS),
    db.prepare(CREATE_INVITATIONS_SLUG_IDX)
  ]);
}

// What a new couple starts from. No made-up people or places: they would reach real guests.
const DEFAULT_INVITATION_CONFIG = {
  basic: {
    brideKo: "",
    groomKo: "",
    brideEn: "",
    groomEn: "",
    weddingDate: "",
    rsvpDeadline: "",
    greetingQuote: "서로 다른 두 계절이 만나\n하나의 이름으로 피어납니다.",
    greetingBody: "가장 찬란한 계절, 두 사람이 평생을 약속하는 자리에\n소중한 분들을 정중히 모시고자 합니다.\n따뜻한 축복으로 자리를 빛내주시면 감사하겠습니다.",
    parents: {
      brideFather: "", brideMother: "", brideFatherPhone: "", brideRole: "",
      groomFather: "", groomMother: "", groomFatherPhone: "", groomRole: ""
    },
    accounts: { bride: [], groom: [] },
    bilingual: true
  },
  venue: {
    nameKo: "", nameEn: "", hallName: "", address: "", naverMapUrl: "", kakaoMapUrl: "",
    timeline: [], dressCodeLabel: "", dressSwatches: [],
    subwayInfo: "", parkingInfo: "", shuttleInfo: ""
  },
  rsvp: {
    enabled: true,
    showSide: true,
    allowCompanions: true,
    maxCompanions: 4,
    showMeal: true,
    mealOptions: ["식사함", "식사 안 함"],
    showAllergy: true,
    showShuttle: true,
    showMessage: true
  },
  gallery: { photos: [] }
};

function cleanStr(val, max, fallback = "") {
  if (typeof val !== "string") return fallback;
  return val.trim().slice(0, max);
}

// The editor used to start with these made-up numbers. Never show them to real guests.
const SAMPLE_NUMBERS = new Set(["1002123456789", "0101234567801", "110987654321", "220555888999", "01012345678", "01098765432"]);
const isSampleNumber = val => SAMPLE_NUMBERS.has(String(val ?? "").replace(/\D/g, ""));

// Same for the made-up venue, programme, transport and menu.
const SAMPLE_TEXTS = new Set([
  "더 글래스 컨서버토리", "The Glass Conservatory", "글래스 하우스 홀", "서울특별시 성북구 성북로 128",
  "글래스 하우스 본식 · Ceremony", "샴페인 리셉션 · Champagne Aperitivo", "캔들라이트 코스 디너 · Tasting Dinner",
  "DRESS CODE · GARDEN FORMAL", "4호선 한성대입구역 6번 출구 전용 셔틀 10분 간격",
  "본관 정문 무료 발렛 파킹 및 지하 주차 3시간 지원", "예식 1시간 전부터 10분 간격 순환 운행"
]);
const SAMPLE_MAP = encodeURIComponent("서울특별시 성북구 성북로 128");
const SAMPLE_PARENTS = "김현수,박은정,이정민,최수진";
const SAMPLE_SWATCHES = "#F5EFE6,#D4C1A8,#9AA389,#4A5240,#1C1C1B";
const SAMPLE_MEALS = "이탈리안 양식 코스,프리미엄 한식 코스,비건 / 알레르기 맞춤,식사 안 함";

function cleanVenue(val, max) {
  const s = cleanStr(val, max);
  return SAMPLE_TEXTS.has(s) ? "" : s;
}

function cleanMap(val) {
  const s = cleanUrl(val);
  return s.endsWith(SAMPLE_MAP) ? "" : s;
}

function cleanPhone(val) {
  return isSampleNumber(val) ? "" : cleanStr(val, 30);
}

function cleanUrl(val, fallback = "") {
  const s = cleanStr(val, 400, fallback);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return fallback;
}

function cleanHex(val) {
  if (typeof val !== "string") return null;
  const s = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : null;
}

function sanitizeSlug(raw) {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (s.length < 3 || s.length > 40) return null;
  if (s === "demo" || s === "me" || s === "public" || s === "api") return null;
  return s;
}

function sanitizeInvitationConfig(input) {
  const src = input && typeof input === "object" ? input : {};
  const b = src.basic && typeof src.basic === "object" ? src.basic : {};
  const p = b.parents && typeof b.parents === "object" ? b.parents : {};
  const acc = b.accounts && typeof b.accounts === "object" ? b.accounts : {};
  const v = src.venue && typeof src.venue === "object" ? src.venue : {};
  const r = src.rsvp && typeof src.rsvp === "object" ? src.rsvp : {};
  const def = DEFAULT_INVITATION_CONFIG;

  const cleanAccList = (list, fallbackList) => {
    if (!Array.isArray(list)) return fallbackList;
    return list.slice(0, 6).filter(item => !isSampleNumber(item?.number)).map(item => ({
      label: cleanStr(item?.label, 40),
      bank: cleanStr(item?.bank, 30),
      number: cleanStr(item?.number, 50),
      holder: cleanStr(item?.holder, 30)
    })).filter(x => x.bank || x.number || x.holder);
  };

  const cleanTimeline = Array.isArray(v.timeline)
    ? v.timeline.slice(0, 8).map(item => ({
        time: cleanStr(item?.time, 20),
        title: cleanStr(item?.title, 100)
      })).filter(x => (x.time || x.title) && !SAMPLE_TEXTS.has(x.title))
    : [];

  const cleanSwatches = Array.isArray(v.dressSwatches)
    ? v.dressSwatches.slice(0, 6).map(cleanHex).filter(Boolean)
    : [];
  // Names like these are common, so only the untouched set of four counts as the sample.
  const sampleParents = [p.brideFather, p.brideMother, p.groomFather, p.groomMother].join() === SAMPLE_PARENTS;
  const parent = val => sampleParents ? "" : cleanStr(val, 30);

  const cleanMeals = Array.isArray(r.mealOptions)
    ? r.mealOptions.slice(0, 8).map(x => cleanStr(x, 60)).filter(Boolean)
    : def.rsvp.mealOptions;

  const maxCompNum = Number(r.maxCompanions);

  return {
    template: ["atelier", "najeon", "eleganza", "marble"].includes(src.template) ? src.template : "atelier",
    basic: {
      brideKo: cleanStr(b.brideKo, 30),
      groomKo: cleanStr(b.groomKo, 30),
      brideEn: cleanStr(b.brideEn, 40),
      groomEn: cleanStr(b.groomEn, 40),
      weddingDate: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(b.weddingDate || ""))
        ? String(b.weddingDate).slice(0, 16)
        : "",
      rsvpDeadline: /^\d{4}-\d{2}-\d{2}$/.test(String(b.rsvpDeadline || ""))
        ? String(b.rsvpDeadline)
        : "",
      greetingQuote: cleanStr(b.greetingQuote, 300, def.basic.greetingQuote),
      greetingBody: cleanStr(b.greetingBody, 800, def.basic.greetingBody),
      parents: {
        brideFather: parent(p.brideFather),
        brideMother: parent(p.brideMother),
        brideFatherPhone: cleanPhone(p.brideFatherPhone),
        brideRole: cleanStr(p.brideRole, 20),
        groomFather: parent(p.groomFather),
        groomMother: parent(p.groomMother),
        groomFatherPhone: cleanPhone(p.groomFatherPhone),
        groomRole: cleanStr(p.groomRole, 20)
      },
      accounts: {
        bride: cleanAccList(acc.bride, def.basic.accounts.bride),
        groom: cleanAccList(acc.groom, def.basic.accounts.groom)
      },
      bilingual: b.bilingual !== false
    },
    venue: {
      nameKo: cleanVenue(v.nameKo, 80),
      nameEn: cleanVenue(v.nameEn, 100),
      hallName: cleanVenue(v.hallName, 80),
      address: cleanVenue(v.address, 200),
      naverMapUrl: cleanMap(v.naverMapUrl),
      kakaoMapUrl: cleanMap(v.kakaoMapUrl),
      timeline: cleanTimeline,
      dressCodeLabel: cleanVenue(v.dressCodeLabel, 100),
      dressSwatches: cleanSwatches.join() === SAMPLE_SWATCHES ? [] : cleanSwatches,
      subwayInfo: cleanVenue(v.subwayInfo, 200),
      parkingInfo: cleanVenue(v.parkingInfo, 200),
      shuttleInfo: cleanVenue(v.shuttleInfo, 200)
    },
    rsvp: {
      enabled: r.enabled !== false,
      showSide: r.showSide !== false,
      allowCompanions: r.allowCompanions !== false,
      maxCompanions: Number.isFinite(maxCompNum) ? Math.max(1, Math.min(10, Math.round(maxCompNum))) : 4,
      showMeal: r.showMeal !== false,
      mealOptions: cleanMeals.length && cleanMeals.join() !== SAMPLE_MEALS ? cleanMeals : def.rsvp.mealOptions,
      showAllergy: r.showAllergy !== false,
      showShuttle: r.showShuttle !== false,
      showMessage: r.showMessage !== false
    },
    gallery: { photos: cleanPhotos(src.gallery?.photos) }
  };
}

async function resolveCanonicalInvitationId(db, rawIdOrSlug) {
  if (!rawIdOrSlug || rawIdOrSlug === "demo") return "demo";
  const row = await db.prepare(
    "SELECT id FROM invitations WHERE slug = ?1 OR id = ?1 UNION SELECT id FROM rsvp_invitations WHERE id = ?1"
  ).bind(rawIdOrSlug).first();
  return row ? row.id : null;
}

// Making and saving an invitation is free; guests can open the link once the couple has paid for it.
async function isLinkOpen(env, ownerId, savedAt) {
  if (!paymentsLive(env)) return true;
  const db = env.DB;
  await db.batch([
    db.prepare(CREATE_INVITATION_ACCESS),
    db.prepare(CREATE_INVITATION_PAYWALL),
    db.prepare("INSERT OR IGNORE INTO invitation_paywall (id, since) VALUES (1, ?1)").bind(new Date().toISOString())
  ]);
  const row = await db.prepare(
    "SELECT since, EXISTS (SELECT 1 FROM invitation_access WHERE owner_user_id = ?1) AS opened FROM invitation_paywall"
  ).bind(ownerId).first();
  return Boolean(row.opened) || Boolean(savedAt && savedAt < row.since) || boughtInvitation(db, ownerId);
}

async function getMyInvitation(env, origin, sess) {
  if (!sess) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });

  try {
    const rsvpInv = await getOrCreateInvitation(env.DB, sess.sub, sess.name || "");
    const row = await env.DB.prepare(
      "SELECT id, slug, config_json, created_at, updated_at FROM invitations WHERE owner_user_id = ?1"
    ).bind(sess.sub).first();

    let config = DEFAULT_INVITATION_CONFIG;
    if (row && row.config_json) {
      try { config = sanitizeInvitationConfig(JSON.parse(row.config_json)); } catch {}
    }
    const slug = row ? row.slug : rsvpInv.id;
    const shareUrl = `${origin}/i/${encodeURIComponent(slug)}`;
    const directUrl = `${origin}/pledio_invitation_demo?id=${encodeURIComponent(slug)}`;
    const familyUrl = `${origin}/pledio_mypage?inv=${encodeURIComponent(rsvpInv.id)}&token=${encodeURIComponent(rsvpInv.share_token)}#rsvp`;

    return Response.json({
      ok: true,
      exists: Boolean(row),
      invitationId: rsvpInv.id,
      slug,
      shareUrl,
      directUrl,
      familyUrl,
      linkOpen: await isLinkOpen(env, sess.sub, row?.created_at),
      updatedAt: row ? row.updated_at : null,
      config: withPhotoLinks(config, rsvpInv.id)
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "invitation_get_error", message: String(err) }));
    return Response.json({ error: "load_failed" }, { status: 500 });
  }
}

async function saveMyInvitation(request, env, origin, sess) {
  if (request.headers.get("Origin") !== origin) return Response.json({ error: "forbidden" }, { status: 403 });
  if (!sess) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });

  const text = await request.text();
  if (text.length > 60000) return Response.json({ error: "payload_too_large" }, { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  if (!body || typeof body !== "object") return Response.json({ error: "invalid_json" }, { status: 400 });

  try {
    const rsvpInv = await getOrCreateInvitation(env.DB, sess.sub, sess.name || "");
    const config = sanitizeInvitationConfig(body.config || body);
    const missing = !config.basic.brideKo ? "brideKo" : !config.basic.groomKo ? "groomKo"
      : !config.basic.weddingDate ? "weddingDate" : !(config.venue.nameKo || config.venue.nameEn) ? "venueKo" : null;
    if (missing) return Response.json({ error: "missing_field", field: missing }, { status: 400 });
    const requestedSlug = typeof body.slug === "string" && body.slug.trim() ? sanitizeSlug(body.slug) : rsvpInv.id;
    if (!requestedSlug) {
      return Response.json({ error: "invalid_slug" }, { status: 400 });
    }

    const conflict = await env.DB.prepare(
      "SELECT owner_user_id FROM invitations WHERE slug = ?1 AND owner_user_id != ?2"
    ).bind(requestedSlug, sess.sub).first();
    if (conflict) {
      return Response.json({ error: "slug_taken" }, { status: 409 });
    }

    config.gallery.photos = await existingPhotos(env, rsvpInv.id, config.gallery.photos);

    // Asked before saving, so that a first save can never look older than the start of payments.
    const before = await env.DB.prepare("SELECT created_at FROM invitations WHERE owner_user_id = ?1").bind(sess.sub).first();
    const linkOpen = await isLinkOpen(env, sess.sub, before?.created_at);
    const now = new Date().toISOString();
    const coupleTitle = `${config.basic.brideKo} & ${config.basic.groomKo}`;
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO invitations (id, slug, owner_user_id, config_json, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?5)
        ON CONFLICT(owner_user_id) DO UPDATE SET
          slug = ?2,
          config_json = ?4,
          updated_at = ?5
      `).bind(rsvpInv.id, requestedSlug, sess.sub, JSON.stringify(config), now),
      env.DB.prepare("UPDATE rsvp_invitations SET couple_title = ?1 WHERE owner_user_id = ?2")
        .bind(coupleTitle, sess.sub)
    ]);
    // The invitation is saved; a failure here only leaves files that the next save clears.
    try { await deleteUnusedPhotos(env, rsvpInv.id, config.gallery.photos); }
    catch (err) { console.error(JSON.stringify({ event: "photo_cleanup_error", message: String(err) })); }

    return Response.json({
      ok: true,
      invitationId: rsvpInv.id,
      slug: requestedSlug,
      shareUrl: `${origin}/i/${encodeURIComponent(requestedSlug)}`,
      directUrl: `${origin}/pledio_invitation_demo?id=${encodeURIComponent(requestedSlug)}`,
      familyUrl: `${origin}/pledio_mypage?inv=${encodeURIComponent(rsvpInv.id)}&token=${encodeURIComponent(rsvpInv.share_token)}#rsvp`,
      linkOpen,
      updatedAt: now,
      config: withPhotoLinks(config, rsvpInv.id)
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "invitation_save_error", message: String(err) }));
    return Response.json({ error: "save_failed" }, { status: 500 });
  }
}

// What guests may see: null when there is no such invitation or its link is not open yet.
// Also used by functions/_invitation_page.js for the link preview.
export async function findInvitation(env, idOrSlug) {
  const row = await env.DB.prepare(
    "SELECT id, slug, owner_user_id, config_json, created_at, updated_at FROM invitations WHERE slug = ?1 OR id = ?1"
  ).bind(idOrSlug).first();
  if (!row || !await isLinkOpen(env, row.owner_user_id, row.created_at)) return null;
  let config = DEFAULT_INVITATION_CONFIG;
  try { config = sanitizeInvitationConfig(JSON.parse(row.config_json)); } catch {}
  return { ...row, config };
}

async function getPublicInvitation(request, env) {
  if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });
  const url = new URL(request.url);
  const idOrSlug = (url.searchParams.get("id") || url.searchParams.get("inv") || "").trim();
  if (!idOrSlug || idOrSlug === "demo") {
    return Response.json({ ok: true, isDemo: true, invitationId: "demo", slug: "demo", config: null });
  }
  try {
    await ensureRsvpTables(env.DB);
    const row = await findInvitation(env, idOrSlug);
    if (!row) {
      return Response.json({ ok: true, isDemo: true, notFound: true, invitationId: idOrSlug, slug: idOrSlug, config: null });
    }
    return Response.json({
      ok: true,
      isDemo: false,
      invitationId: row.id,
      slug: row.slug,
      updatedAt: row.updated_at,
      config: withPhotoLinks(row.config, row.id)
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "invitation_public_error", message: String(err) }));
    return Response.json({ error: "load_failed" }, { status: 500 });
  }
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

  // The sample page: thank the visitor but keep nothing, because anyone could read it.
  if (invitationId === "demo") return Response.json({ ok: true, saved: false }, { status: 201 });

  try {
    await ensureRsvpTables(env.DB);
    const canonicalInvitationId = await resolveCanonicalInvitationId(env.DB, invitationId);
    // No such invitation (for example, the couple withdrew): do not keep the guest's details.
    if (!canonicalInvitationId) return Response.json({ error: "not_found" }, { status: 404 });
    if (paymentsLive(env) && !await findInvitation(env, canonicalInvitationId)) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total, COALESCE(SUM(invitation_id = ?1), 0) AS mine FROM rsvp_responses WHERE created_at > ?2"
    ).bind(canonicalInvitationId, hourAgo).first();

    if (recent && (recent.mine >= MAX_RSVP_PER_INV_HOUR || recent.total >= MAX_RSVP_TOTAL_HOUR)) {
      return Response.json({ error: "too_many" }, { status: 429 });
    }

    const now = new Date().toISOString();
    const res = await env.DB.prepare(
      `INSERT INTO rsvp_responses
        (invitation_id, created_at, side, guest_name, attending, party_size, meal, bus, message)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
    ).bind(canonicalInvitationId, now, side, guestName, attending ? 1 : 0, partySize, meal, bus, message).run();

    return Response.json({
      ok: true,
      id: res?.meta?.last_row_id || null,
      invitationId: canonicalInvitationId,
      createdAt: now
    }, { status: 201 });
  } catch (err) {
    console.error(JSON.stringify({ event: "rsvp_submit_error", message: String(err) }));
    return Response.json({ error: "save_failed" }, { status: 500 });
  }
}

// The Korean date on which workers/inquiry-alert deletes the replies: 90 days after the wedding,
// but at least 7 days after the couple last changed the invitation.
function rsvpDeleteOn(row) {
  const day = 24 * 3600 * 1000;
  let wedding = NaN;
  try { wedding = Date.parse(String(JSON.parse(row.config_json).basic.weddingDate).slice(0, 10)); } catch {}
  if (!Number.isFinite(wedding)) return null;
  const edited = Date.parse(row.updated_at) + 7 * day + 9 * 3600 * 1000;
  return new Date(Math.max(wedding + 90 * day, edited || 0)).toISOString().slice(0, 10);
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

    // The sample invitation has no guest list.
    const result = invitationId === "demo" ? null : await env.DB.prepare(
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

    let customSlug = null, deleteOn = null;
    if (invitationId !== "demo") {
      const cust = await env.DB.prepare("SELECT slug, config_json, updated_at FROM invitations WHERE id = ?1").bind(invitationId).first();
      if (cust && cust.slug) customSlug = cust.slug;
      if (cust) deleteOn = rsvpDeleteOn(cust);
    }

    const guestUrl = invitationId === "demo"
      ? `${origin}/pledio_invitation_demo`
      : (customSlug
          ? `${origin}/i/${encodeURIComponent(customSlug)}`
          : `${origin}/pledio_invitation_demo?id=${encodeURIComponent(invitationId)}`);
    const familyUrl = shareToken
      ? `${origin}/pledio_mypage?inv=${encodeURIComponent(invitationId)}&token=${encodeURIComponent(shareToken)}#rsvp`
      : null;

    return Response.json({
      ok: true,
      mode,
      canDelete,
      deleteOn,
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

// A new family link. The old one stops working at once.
async function resetShareLink(env, origin, sess) {
  try {
    const inv = await getOrCreateInvitation(env.DB, sess.sub, sess.name || "");
    const token = randomHex(12);
    await env.DB.prepare("UPDATE rsvp_invitations SET share_token = ?1 WHERE owner_user_id = ?2").bind(token, sess.sub).run();
    return Response.json({
      ok: true,
      familyUrl: `${origin}/pledio_mypage?inv=${encodeURIComponent(inv.id)}&token=${encodeURIComponent(token)}#rsvp`
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "share_link_error", message: String(err) }));
    return Response.json({ error: "failed" }, { status: 500 });
  }
}

function unlinkRsvp(db, userId) {
  return [
    db.prepare(CREATE_RSVP_INVITATIONS),
    db.prepare(CREATE_RSVP_RESPONSES),
    db.prepare(CREATE_INVITATIONS),
    db.prepare(CREATE_INVITATION_ACCESS),
    db.prepare("DELETE FROM invitation_access WHERE owner_user_id = ?1").bind(userId),
    // Guests' names and messages go first: they are found through the invitation.
    db.prepare("DELETE FROM rsvp_responses WHERE invitation_id IN (SELECT id FROM rsvp_invitations WHERE owner_user_id = ?1)").bind(userId),
    db.prepare("DELETE FROM rsvp_invitations WHERE owner_user_id = ?1").bind(userId),
    db.prepare("DELETE FROM invitations WHERE owner_user_id = ?1").bind(userId)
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

// Finds a former member's items when the same person joins again. The member ID itself is not kept.
async function withdrawnKey(userId, secret) {
  const sig = await crypto.subtle.sign("HMAC", await getHmacKey(secret), new TextEncoder().encode("withdrawn:" + userId));
  return b64urlEncodeBytes(new Uint8Array(sig));
}

// Runs in the withdrawal batch, before the member is deleted.
async function keepStudio(db, userId, secret, keep) {
  const memberKey = await withdrawnKey(userId, secret);
  const deleteAfter = new Date(Date.now() + KEEP_DAYS * 86400000).toISOString();
  return [
    db.prepare(CREATE_WITHDRAWN_STUDIO),
    keep
      ? db.prepare(`INSERT OR REPLACE INTO withdrawn_studio (member_key, studio_bag_json, delete_after)
          SELECT ?1, studio_bag_json, ?2 FROM users
          WHERE id = ?3 AND studio_bag_json IS NOT NULL AND studio_bag_json <> '[]'`).bind(memberKey, deleteAfter, userId)
      : db.prepare("DELETE FROM withdrawn_studio WHERE member_key = ?1").bind(memberKey)
  ];
}

function findKeptStudio(db, memberKey) {
  return db.prepare("SELECT studio_bag_json, delete_after FROM withdrawn_studio WHERE member_key = ?1 AND delete_after > ?2")
    .bind(memberKey, new Date().toISOString()).first();
}

// The member joined again: { restore: true } puts the kept items back, { restore: false } deletes them now.
async function restoreStudio(request, env, sess, secret) {
  let restore;
  try { restore = (await request.json()).restore; } catch {}
  if (typeof restore !== "boolean") return Response.json({ error: "invalid_json" }, { status: 400 });
  try {
    const memberKey = await withdrawnKey(sess.sub, secret);
    const drop = env.DB.prepare("DELETE FROM withdrawn_studio WHERE member_key = ?1").bind(memberKey);
    if (!restore) {
      await drop.run();
      return Response.json({ ok: true });
    }
    const kept = await findKeptStudio(env.DB, memberKey);
    if (!kept) return Response.json({ error: "not_found" }, { status: 404 });
    const row = await env.DB.prepare("SELECT studio_bag_json FROM users WHERE id = ?1").bind(sess.sub).first();
    const items = JSON.parse(row?.studio_bag_json || "[]");
    for (const item of JSON.parse(kept.studio_bag_json)) {
      if (!items.some(x => x?.id === item?.id)) items.push(item);
    }
    const json = JSON.stringify(items);
    if (json.length > MAX_BAG_CHARS) return Response.json({ error: "payload_too_large" }, { status: 413 });
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET studio_bag_json = ?1 WHERE id = ?2").bind(json, sess.sub),
      drop
    ]);
    return Response.json({ ok: true, items });
  } catch (err) {
    console.error(JSON.stringify({ event: "studio_restore_error", message: String(err) }));
    return Response.json({ error: "failed" }, { status: 500 });
  }
}

// For everything that only members may do. A login cookie lasts 30 days and can outlive the account,
// so the member must still exist. Returns { sess } or { denied: Response }.
async function requireMember(env, token, secret) {
  const sess = await verifyToken(token, secret);
  if (!sess) return { denied: Response.json({ error: "unauthorized" }, { status: 401 }) };
  if (!env.DB) return { denied: Response.json({ error: "unavailable" }, { status: 503 }) };
  try {
    const row = await env.DB.prepare("SELECT id FROM users WHERE id = ?1").bind(sess.sub).first();
    return row ? { sess } : { denied: Response.json({ error: "unauthorized" }, { status: 401 }) };
  } catch (err) {
    console.error(JSON.stringify({ event: "member_check_error", message: String(err) }));
    return { denied: Response.json({ error: "unavailable" }, { status: 503 }) };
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
  const member = () => requireMember(env, cookies[SESSION_COOKIE], secret);
  const sameOrigin = request.headers.get("Origin") === origin;
  const forbidden = () => Response.json({ error: "forbidden" }, { status: 403 });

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
    let studioBagRead = false;
    let onboardingDone = false;
    let keptStudio = null;
    if (env.DB) {
      let row;
      try {
        row = await env.DB.prepare("SELECT studio_bag_json FROM users WHERE id = ?1").bind(sess.sub).first();
        if (row && row.studio_bag_json) studioBag = JSON.parse(row.studio_bag_json);
        studioBagRead = true;
      } catch {}
      // The member withdrew (perhaps on another device): sign this browser out too.
      // A failed query leaves row undefined, which must not sign anyone out.
      if (row === null) {
        return Response.json(signedOut(), {
          headers: { "Set-Cookie": makeCookie(SESSION_COOKIE, "", 0, isSecure) }
        });
      }
      try {
        await env.DB.prepare(CREATE_USER_ONBOARDING).run();
        const ob = await env.DB.prepare("SELECT completed_at FROM user_onboarding WHERE user_id = ?1").bind(sess.sub).first();
        onboardingDone = Boolean(ob);
      } catch {}
      try {
        const kept = await findKeptStudio(env.DB, await withdrawnKey(sess.sub, secret));
        if (kept) keptStudio = { deleteAfter: kept.delete_after };
      } catch {} // No table until the first member withdraws.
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
      studioBagRead,
      keptStudio,
      onboardingDone,
      providers: { google: googleReady, kakao: kakaoReady },
      callbacks: {
        google: `${origin}/api/auth/google/callback`,
        kakao: `${origin}/api/auth/kakao/callback`
      }
    });
  }

  // 2. POST /api/auth/logout
  if (path === "/api/auth/logout" && method === "POST") {
    if (!sameOrigin) return forbidden();
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.append("Set-Cookie", makeCookie(SESSION_COOKIE, "", 0, isSecure));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  // 2-0. POST /api/auth/onboarding (Mark first-time member onboarding complete in D1)
  if (path === "/api/auth/onboarding" && method === "POST") {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    if (denied) return denied;
    try {
      await env.DB.prepare(CREATE_USER_ONBOARDING).run();
      await env.DB.prepare("INSERT OR REPLACE INTO user_onboarding (user_id, completed_at) VALUES (?1, ?2)")
        .bind(sess.sub, new Date().toISOString()).run();
    } catch (err) {
      console.error(JSON.stringify({ event: "onboarding_error", message: String(err) }));
      return Response.json({ error: "failed" }, { status: 500 });
    }
    return Response.json({ ok: true, onboardingDone: true });
  }

  // 2-1. POST /api/auth/withdraw (delete the member; inquiries stay, unlinked; studio items may be kept for 90 days)
  if (path === "/api/auth/withdraw" && method === "POST") {
    if (request.headers.get("Origin") !== origin) return Response.json({ error: "forbidden" }, { status: 403 });
    const sess = await verifyToken(cookies[SESSION_COOKIE], secret);
    if (!sess) return Response.json({ error: "unauthorized" }, { status: 401 });
    if (!env.DB) return Response.json({ error: "unavailable" }, { status: 503 });
    // Kept only when the page asked for it: pages opened before this change say everything is deleted.
    let keep = false;
    try { keep = (await request.json()).keepStudio === true; } catch {}
    try {
      // Photos first: once the member is gone, nothing would lead back to them.
      if (env.PHOTOS) {
        await env.DB.prepare(CREATE_RSVP_INVITATIONS).run();
        const inv = await env.DB.prepare("SELECT id FROM rsvp_invitations WHERE owner_user_id = ?1").bind(sess.sub).first();
        if (inv) await deleteUnusedPhotos(env, inv.id, []);
        await removeOriginals(env, sess.sub);
      }
      await env.DB.batch([
        ...await keepStudio(env.DB, sess.sub, secret, keep),
        env.DB.prepare("UPDATE inquiries SET user_id = NULL WHERE user_id = ?1").bind(sess.sub),
        ...unlinkOrders(env.DB, sess.sub),
        ...unlinkRsvp(env.DB, sess.sub),
        ...unlinkUpscale(env.DB, sess.sub),
        env.DB.prepare("DELETE FROM users WHERE id = ?1").bind(sess.sub)
      ]);
      try {
        await env.DB.prepare("DELETE FROM user_onboarding WHERE user_id = ?1").bind(sess.sub).run();
      } catch {}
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
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    if (denied) return denied;

    const text = await request.text();
    if (text.length > MAX_BAG_CHARS) return Response.json({ error: "payload_too_large" }, { status: 413 });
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
  if (path === "/api/studio/restore" && method === "POST") {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || restoreStudio(request, env, sess, secret);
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
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || createOrder(request, env, sess);
  }
  if (path === "/api/orders/mine" && method === "GET") {
    const { sess, denied } = await member();
    return denied || myOrders(env, sess);
  }
  if (path === "/api/pay/confirm" && method === "POST") return confirmPayment(request, env, origin);

  // 10. Real-time Mobile Invitation RSVP (D1)
  if (path === "/api/rsvp" && method === "POST") return submitRsvp(request, env, origin);
  if (path === "/api/rsvp" && method === "GET") {
    // Open to family links and to visitors (who get the empty sample), so a missing login is not an error.
    const { sess, denied } = await member();
    if (denied && denied.status !== 401) return denied;
    return listRsvp(request, env, origin, sess || null);
  }
  if (path === "/api/rsvp/share-link" && method === "POST") {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || resetShareLink(env, origin, sess);
  }
  const rsvpDel = path.match(/^\/api\/rsvp\/(\d+)$/);
  if (rsvpDel && method === "DELETE") {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || deleteRsvp(request, env, origin, sess, rsvpDel[1]);
  }

  // 11. Custom Mobile Invitation Builder (D1)
  if (path === "/api/invitations/me" && method === "GET") {
    const { sess, denied } = await member();
    return denied || getMyInvitation(env, origin, sess);
  }
  if ((path === "/api/invitations/me" || path === "/api/invitations") && (method === "PUT" || method === "POST")) {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || saveMyInvitation(request, env, origin, sess);
  }
  if (path === "/api/invitations/photos" && method === "POST") {
    if (!sameOrigin) return forbidden();
    const { sess, denied } = await member();
    if (denied) return denied;
    let inv;
    try { inv = await getOrCreateInvitation(env.DB, sess.sub, sess.name || ""); }
    catch { return Response.json({ error: "save_failed" }, { status: 500 }); }
    return uploadPhoto(request, env, inv.id);
  }
  const photo = path.match(/^\/api\/photos\/([A-Za-z0-9_-]{2,40})\/([0-9a-f]{32})(\/s)?$/);
  if (photo && method === "GET") return servePhoto(env, photo[1], photo[2], Boolean(photo[3]));
  if (path === "/api/invitations/public" && method === "GET") {
    return getPublicInvitation(request, env);
  }

  // 12. Originals for a cinema film
  if (path === "/api/originals" || path.startsWith("/api/originals/")) {
    if (method !== "GET" && !sameOrigin) return forbidden();
    const { sess, denied } = await member();
    return denied || handleOriginals(request, env, sess, method, path.slice("/api/originals".length));
  }

  // 13. AI Image Upscaling
  if (path === "/api/upscale/status" && method === "GET") {
    return upscaleStatus(env, await verifyToken(cookies[SESSION_COOKIE], secret));
  }
  if (path === "/api/upscale" && method === "POST") {
    return handleUpscale(request, env, origin, await verifyToken(cookies[SESSION_COOKIE], secret));
  }

  return Response.json({ error: "not_found", path }, { status: 404 });
}
