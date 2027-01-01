// Orders and Toss Payments (payment widget v2). Used by [[route]].js; this file is not a route itself.
//
// The browser only says which items it wants. Prices always come from CATALOG below, so when a price
// changes on a page, change it here too.
//
// Payments stay off until TOSS_CLIENT_KEY and TOSS_SECRET_KEY (the "payment widget" key pair) are set
// in Cloudflare. Keys that start with "test_" never charge anyone; such orders are saved with is_test = 1.

import { confirmOriginals } from "./_originals.js";

const film = (price, title) => ({ kind: "film", grade: "basic", prices: [price], title });
const theme = title => ({ kind: "film", grade: "signature", prices: [149000], title });

const CATALOG = {
  // The same prices as col-b1 to col-b6. The order shows which templates were paid for.
  "draft-studio-basic": {
    kind: "film", grade: "basic", prices: [19000, 24000], title: "BASIC 식전영상 (내 시안)",
    options: { 19000: "B1~B3 템플릿", 24000: "B4~B6 템플릿" }
  },
  "draft-studio-signature": theme("SIGNATURE 식전영상 (내 시안)"),
  "col-b1": film(19000, "미니멀 화이트 · 아이보리"),
  "col-b2": film(19000, "미니멀 화이트 · 웜 베이지"),
  "col-b3": film(19000, "미니멀 모노 · 느와르"),
  "col-b4": film(24000, "에디토리얼 매거진 · 모노"),
  "col-b5": film(24000, "보태니컬 가든 · 세이지"),
  "col-b6": film(24000, "미드나잇 네이비 · 골드"),
  "col-b7": film(29000, "필름 아날로그 · 코닥 35mm"),
  "col-b8": film(29000, "필름 아날로그 · 폴라로이드"),
  "col-b9": film(24000, "필름 스트립"),
  "col-b10": film(29000, "에디토리얼 매거진 · 화이트"),
  "col-b11": film(29000, "에디토리얼 매거진 · 샌드"),
  "col-b12": film(29000, "부모님 감사 인사 (식중)"),
  "col-s1": theme("로열 무도회"),
  "col-s2": theme("시네마 '오늘, 개봉'"),
  "col-s3": theme("런웨이 흑백"),
  "col-s4": theme("보딩패스"),
  "col-s5": theme("아너 에디션"),
  "col-s6": theme("볼파크"),
  "obj-invitation": { kind: "objet", prices: [29000], title: "모바일 청첩장" },
  "obj-ticket": {
    kind: "objet", ships: true, prices: [29000, 45000, 59000], title: "실물 식권",
    options: { 29000: "100매", 45000: "200매", 59000: "300매" }
  },
  "obj-music": { kind: "objet", prices: [69000], title: "커스텀 웨딩송 제작" },
  "obj-nfc": { kind: "objet", ships: true, prices: [39000], title: "커플 NFC 미니 CD (2개 세트)" },
  "obj-upscale": {
    kind: "objet", prices: [3000, 5000, 9900], title: "AI 화질 복원",
    options: { 3000: "3장", 5000: "5장", 9900: "30장" }
  }
};
// How many photos each obj-upscale price buys. The same numbers are on pledio_objet.html and pledio_filmmaker.html.
const RESTORATION_PHOTOS = { 3000: 3, 5000: 5, 9900: 30 };
// PREMIUM is paid only after the schedule is agreed, so it cannot be ordered here.
const PREMIUM_IDS = /^(draft-studio-premium|prem-allinone|col-p\d+)$/;

const CREATE_ORDERS = `CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  is_test INTEGER NOT NULL, user_id TEXT, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
  wedding_date TEXT NOT NULL, address TEXT, note TEXT, items_json TEXT NOT NULL,
  order_name TEXT NOT NULL, amount INTEGER NOT NULL, payment_key TEXT, method TEXT, paid_at TEXT,
  receipt_url TEXT, fail_code TEXT, notified_at TEXT,
  stage TEXT NOT NULL DEFAULT 'new', memo TEXT)`; // stage and memo are edited in workers/admin

const MAX_ORDERS_PER_PHONE_HOUR = 10;
const MAX_ORDERS_TOTAL_HOUR = 200;

const fail = (status, error, extra) => Response.json({ error, ...extra }, { status });

function payKeys(env) {
  const client = env.TOSS_CLIENT_KEY || "";
  const secret = env.TOSS_SECRET_KEY || "";
  for (const mode of ["test", "live"]) {
    if (client.startsWith(`${mode}_gck_`) && secret.startsWith(`${mode}_gsk_`)) {
      return { client, secret, test: mode === "test" };
    }
  }
  return null;
}

// Real payments are on. With test keys nobody can really pay, so nothing may be locked behind a payment.
export function paymentsLive(env) {
  const keys = payKeys(env);
  return Boolean(keys && !keys.test && env.DB);
}

export function payConfig(env) {
  const keys = payKeys(env);
  return Response.json(keys && env.DB ? { ready: true, test: keys.test, clientKey: keys.client } : { ready: false });
}

// The same discounts as renderBag() in pledio_mypage.html.
// The names on pledio_filmmaker.html for the codes that fmDraftDesign() there saves.
const DRAFT_NAMES = {
  theme: { cinema: "시네마 '오늘, 개봉'", royal: "로열 무도회", runway: "런웨이 흑백" },
  tpl: {
    b1: "미니멀 화이트 · 아이보리", b2: "미니멀 화이트 · 웜 베이지", b3: "미니멀 모노 · 느와르",
    b4: "에디토리얼 매거진 · 모노", b5: "보태니컬 가든 · 세이지", b6: "미드나잇 네이비 · 골드"
  },
  transition: { fade: "크로스 페이드", slide: "슬라이드", zoom: "줌 디졸브", flash: "화이트 플래시" },
  lut: { none: "원본", cinema: "필름", bw: "흑백", warm: "웜톤" },
  bgm: {
    ivory_piano: "아이보리 피아노", warm_beige: "웜 베이지 채플", mono_noir: "모노 느와르",
    editorial_chic: "에디토리얼 리비에라", botanical_violin: "보태니컬 바이올린", premiere: "Grand Premiere"
  }
};

// The saved draft as lines the owner can read on the admin page. It never changes the price.
function describeDraft(d, grade) {
  if (!d || typeof d !== "object") return "";
  const text = (v, max = 500) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
  const name = (kind, code) => typeof code === "string" && Object.hasOwn(DRAFT_NAMES[kind], code) ? DRAFT_NAMES[kind][code] : "";
  if (grade === "signature" && d.v === 2 && d.theme === "cinema") return describeCinema(d, text);
  if (grade === "signature" && d.v === 2 && d.theme === "royal") return describeRoyal(d, text);
  const basic = grade === "basic";
  const captions = Array.isArray(d.captions) ? d.captions.slice(0, basic ? 5 : 8) : [];
  const media = Array.isArray(d.media) ? d.media : [];
  const scene = i => basic ? `CH 0${i + 1}` : `S0${i + 1}`;
  const files = captions.map((_, i) => Number.isInteger(media[i]) && media[i] > 0 ? `${scene(i)} ${media[i]}개` : "").filter(Boolean);
  return [
    ["테마", basic ? "" : name("theme", d.theme)],
    ["템플릿", basic ? name("tpl", d.tpl) : ""],
    ["길이", basic && [3, 4, 5].includes(d.runtime) ? `${d.runtime}분` : ""],
    ["장면 전환", basic ? name("transition", d.transition) : ""],
    ["색감", name("lut", d.lut)],
    ["음악", text(d.ownMusic, 200) ? `직접 올린 음악 (${text(d.ownMusic, 200)})` : name("bgm", d.bgm) || "기본 음악"],
    ["신랑 · 신부", [text(d.groom, 100), text(d.bride, 100)].filter(Boolean).join(" · ")],
    ["날짜", text(d.date, 100)],
    ["예식장", text(d.venue, 200)],
    ["첫 문구", text(d.quote)],
    ...captions.map((c, i) => [`${scene(i)} 자막`, text(c)]),
    ["올린 사진·영상", files.join(", ")]
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
}

// The design that pledio-cinema.js saves. The names are the scenes on pledio_cinema.html.
const CINEMA_SLOTS = [
  ["groom", "신랑 소개"], ["bride", "신부 소개"], ["couple", "영화 제목"], ["first1", "첫 만남 1"], ["first2", "첫 만남 2"],
  ...[1, 2, 3, 4].flatMap(j => [[`season${j}_1`, `추억 ${j}의 첫째`], [`season${j}_2`, `추억 ${j}의 둘째`]]),
  ["quiet", "조용한 장면"], ["climax1", "하이라이트 1"], ["climax2", "하이라이트 2"], ["climax3", "하이라이트 3"], ["climax4", "하이라이트 4"], ["poster", "포스터"]
];
const draftCredits = (d, text) => (Array.isArray(d.credits) ? d.credits.slice(0, 10) : []).filter(Array.isArray).map(([a, b]) => [text(a, 12), text(b, 24)]).filter(([, b]) => b);
const draftFile = (d, text) => id => {
  const name = text(d.names?.[id], 120), p = d.pos?.[id];
  if (!name) return "";
  const at = Number.isFinite(p?.start) ? `${p.start.toFixed(1)}초부터` : "";
  const focus = Array.isArray(p?.focus) && p.focus.length === 2 && p.focus.every(Number.isFinite) ? `위치 ${p.focus.map(v => v.toFixed(3)).join(", ")}` : "";
  return [name, at, focus].filter(Boolean).join(" / ");
};
function describeCinema(d, text) {
  const met = Array.isArray(d.met) && d.met[0] > 0 && d.met[1] > 0 ? `${Math.floor(d.met[0])}월 ${Math.floor(d.met[1])}일` : "";
  const credits = draftCredits(d, text), file = draftFile(d, text);
  return [
    ["테마", DRAFT_NAMES.theme.cinema], ["제목", text(d.title, 10)], ["관람 안내 40초", typeof d.guide === "boolean" ? (d.guide ? "넣음" : "넣지 않음") : ""],
    ["신랑", [text(d.groom, 12), text(d.groom_en, 24)].filter(Boolean).join(" · ")], ["신부", [text(d.bride, 12), text(d.bride_en, 24)].filter(Boolean).join(" · ")],
    ["신랑 소개 글", text(d.gl, 22)], ["신부 소개 글", text(d.bl, 18)],
    ["예식", [text(d.date, 10), text(d.time, 12)].filter(Boolean).join(" ")], ["예식장", [text(d.venue, 20), text(d.hall, 20)].filter(Boolean).join(" · ")], ["처음 만난 날", met],
    ["첫 만남 자막", text(d.cf, 24)], ...[1, 2, 3, 4].map(j => [`추억 ${j} 자막`, text(d["s" + j], 14)]), ["조용한 장면 자막", text(d.cq, 24)], ["마지막 자막", text(d.cl, 24)],
    ...credits.map(([a, b]) => ["엔딩 크레딧", [a, b].filter(Boolean).join(" ")]), ["마무리 글", text(d.closing, 16)],
    ...CINEMA_SLOTS.map(([id, name]) => [`파일 ${name}`, file(id)])
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
}

// The design that pledio-cinema.js saves with the theme in pledio-royal.js, on pledio_royal.html.
const ROYAL_SLOTS = [
  ["groom", "신랑 소개"], ["bride", "신부 소개"], ["couple", "영상 제목"], ["first1", "첫 만남 1"], ["first2", "첫 만남 2"],
  ...[1, 2, 3, 4].flatMap(j => [[`season${j}_1`, `추억 ${j}의 첫째`], [`season${j}_2`, `추억 ${j}의 둘째`]]),
  ["quiet1", "약속 1"], ["quiet2", "약속 2"], ["wed1", "웨딩 사진 1"], ["wed2", "웨딩 사진 2"], ["wed3", "웨딩 사진 3"]
];
function describeRoyal(d, text) {
  const file = draftFile(d, text);
  return [
    ["테마", DRAFT_NAMES.theme.royal], ["제목", text(d.title, 10)],
    ["신랑", [text(d.groom, 12), text(d.groom_en, 24)].filter(Boolean).join(" · ")], ["신부", [text(d.bride, 12), text(d.bride_en, 24)].filter(Boolean).join(" · ")],
    ["인장 글자", [text(d.gi, 2), text(d.bi, 2)].some(Boolean) ? `${text(d.gi, 2) || "영문 이름"} · ${text(d.bi, 2) || "영문 이름"}` : "영문 이름에서"],
    ["신랑 소개 글", text(d.gl, 22)], ["신부 소개 글", text(d.bl, 22)],
    ["예식", [text(d.date, 10), text(d.time, 12)].filter(Boolean).join(" ")], ["예식장", [text(d.venue, 20), text(d.hall, 20)].filter(Boolean).join(" · ")],
    ["첫 만남 편지", [text(d.f1, 14), text(d.f2, 14)].filter(Boolean).join(" / ")], ...[1, 2, 3, 4].map(j => [`추억 ${j} 자막`, text(d["s" + j], 18)]),
    ["약속 자막", text(d.cq, 24)], ["마지막 자막", text(d.cl, 24)],
    ...draftCredits(d, text).map(([a, b]) => ["감사한 분들", [a, b].filter(Boolean).join(" ")]), ["마지막 글", [text(d.closing, 18), text(d.closing2, 20)].filter(Boolean).join(" / ")],
    ...ROYAL_SLOTS.map(([id, name]) => [`파일 ${name}`, file(id)])
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
}

export function priceItems(requested) {
  if (!Array.isArray(requested) || !requested.length) return { error: "empty" };
  if (requested.length > 30) return { error: "too_many_items" };
  const lines = [];
  for (const item of requested) {
    const id = String(item?.id ?? "");
    if (PREMIUM_IDS.test(id)) return { error: "premium_consult" };
    const product = Object.hasOwn(CATALOG, id) ? CATALOG[id] : null;
    if (!product || lines.some(l => l.id === id)) return { error: "unknown_item", id };
    const price = product.prices.length === 1 ? product.prices[0] : Number(item.price);
    if (!product.prices.includes(price)) return { error: "unknown_item", id };
    const option = product.options?.[price];
    lines.push({
      id, price, kind: product.kind, grade: product.grade, ships: Boolean(product.ships),
      title: option ? `${product.title} ${option}` : product.title,
      // What the customer picked or typed on the page (song mood, couple names). Only for reading.
      detail: [
        [item.title, item.meta].filter(x => typeof x === "string").join(" / ").slice(0, 300),
        id.startsWith("draft-studio-") ? describeDraft(item.design, product.grade) : ""
      ].filter(Boolean).join("\n")
    });
  }

  const hasSignature = lines.some(l => l.grade === "signature");
  const hasBasic = lines.some(l => l.grade === "basic");
  if (lines.some(l => l.id === "obj-nfc") && !hasSignature) return { error: "nfc_needs_signature" };

  const subtotal = lines.reduce((sum, l) => sum + l.price, 0);
  let discount = 0;
  if (hasSignature) {
    // 100 tickets are included; 200 or 300 cost the difference.
    discount = lines.filter(l => l.id === "obj-ticket").reduce((sum, l) => sum + Math.min(l.price, CATALOG["obj-ticket"].prices[0]), 0);
  }
  // The invitation is an option for BASIC and SIGNATURE: 29,000 alone, 19,000 with a film.
  if ((hasSignature || hasBasic) && lines.some(l => l.id === "obj-invitation")) discount += 10000;
  const first = lines[0].title;
  return {
    lines, subtotal, discount, amount: subtotal - discount,
    orderName: lines.length > 1 ? `${first} 외 ${lines.length - 1}건` : first,
    // SIGNATURE includes printed tickets, so the address is asked for but may be given later.
    address: lines.some(l => l.ships) ? "required" : hasSignature ? "optional" : "none"
  };
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 30000) return null;
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

export async function quoteOrder(request) {
  const priced = priceItems((await readJson(request))?.items);
  return priced.error ? fail(400, priced.error) : Response.json(priced);
}

function readCustomer(body, addressRule) {
  const text = (key, max) => {
    const value = typeof body[key] === "string" ? body[key].trim() : "";
    return value.length <= max ? value : null;
  };
  const c = {
    name: text("name", 50),
    phone: (text("phone", 30) || "").replace(/[\s-]/g, ""),
    email: text("email", 100),
    weddingDate: text("weddingDate", 10),
    address: addressRule === "none" ? "" : text("address", 200),
    note: text("note", 1000)
  };
  if (!c.name) return { field: "name" };
  if (!/^0\d{8,10}$/.test(c.phone)) return { field: "phone" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email || "")) return { field: "email" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.weddingDate || "") || Number.isNaN(Date.parse(c.weddingDate))) return { field: "weddingDate" };
  if (c.address === null || (addressRule === "required" && !c.address)) return { field: "address" };
  if (c.note === null) return { field: "note" };
  if (body.agree !== true) return { field: "agree" };
  return { customer: c };
}

// Members only: [[route]].js checks the member and the Origin first.
export async function createOrder(request, env, sess) {
  const keys = payKeys(env);
  if (!keys || !env.DB) return fail(503, "unavailable");
  const body = await readJson(request);
  if (!body) return fail(400, "invalid_json");
  const priced = priceItems(body.items);
  if (priced.error) return fail(400, priced.error);
  // The customer must never pay an amount other than the one on their screen.
  if (body.amount !== priced.amount) return fail(409, "price_changed", { amount: priced.amount });
  const { customer: c, field } = readCustomer(body, priced.address);
  if (field) return fail(400, "invalid_field", { field });

  try {
    await env.DB.prepare(CREATE_ORDERS).run();
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS total, COALESCE(SUM(phone = ?1), 0) AS mine FROM orders WHERE created_at > ?2"
    ).bind(c.phone, hourAgo).first();
    if (recent.mine >= MAX_ORDERS_PER_PHONE_HOUR || recent.total >= MAX_ORDERS_TOTAL_HOUR) return fail(429, "too_many");

    const id = `pledio-${crypto.randomUUID()}`;
    await env.DB.prepare(`
      INSERT INTO orders (id, created_at, is_test, user_id, name, phone, email, wedding_date, address, note,
        items_json, order_name, amount)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
    `).bind(id, new Date().toISOString(), keys.test ? 1 : 0, sess.sub, c.name, c.phone, c.email,
      c.weddingDate, c.address || null, c.note || null, JSON.stringify(priced.lines), priced.orderName, priced.amount).run();
    return Response.json({ orderId: id, orderName: priced.orderName, amount: priced.amount });
  } catch (err) {
    console.error(JSON.stringify({ event: "order_create_error", message: String(err) }));
    return fail(500, "failed");
  }
}

// The member's own paid orders. The owner's memo (workers/admin) is never sent.
export async function myOrders(env, sess) {
  try {
    await env.DB.prepare(CREATE_ORDERS).run();
    const { results } = await env.DB.prepare(`
      SELECT id, created_at, status, stage, is_test, items_json, amount, method, paid_at, receipt_url
      FROM orders WHERE user_id = ?1 AND status IN ('paid', 'waiting_deposit')
      ORDER BY created_at DESC LIMIT 100
    `).bind(sess.sub).all();
    return Response.json({
      ok: true,
      orders: results.map(o => ({
        id: o.id, date: o.paid_at || o.created_at, status: o.status, stage: o.stage, test: o.is_test === 1,
        items: JSON.parse(o.items_json).map(l => l.title), amount: o.amount, method: o.method, receiptUrl: o.receipt_url
      }))
    });
  } catch (err) {
    console.error(JSON.stringify({ event: "order_list_error", message: String(err) }));
    return fail(500, "failed");
  }
}

// How many AI restorations a member has bought. Test payments charge nobody, but every restoration costs
// real money, so they give none. A bank transfer counts once the owner has moved the order on in workers/admin.
async function paidLines(db, userId) {
  await db.prepare(CREATE_ORDERS).run();
  const { results } = await db.prepare(`
    SELECT items_json FROM orders WHERE user_id = ?1 AND is_test = 0 AND stage <> 'refunded'
      AND (status = 'paid' OR (status = 'waiting_deposit' AND stage <> 'new'))
  `).bind(userId).all();
  return results.flatMap(o => JSON.parse(o.items_json));
}

export async function boughtInvitation(db, userId) {
  return (await paidLines(db, userId)).some(l => l.id === "obj-invitation");
}

export async function boughtRestorations(db, userId) {
  return (await paidLines(db, userId))
    .reduce((sum, l) => sum + (l.id === "obj-upscale" ? RESTORATION_PHOTOS[l.price] || 0 : 0), 0);
}

const receipt = order => Response.json({
  ok: true, status: order.status, orderId: order.id, orderName: order.order_name, amount: order.amount,
  method: order.method, receiptUrl: order.receipt_url, test: order.is_test === 1,
  itemIds: JSON.parse(order.items_json).map(l => l.id)
});

// Called when Toss sends the customer back. Nothing is charged until Toss accepts this confirmation.
// No login needed: a payment app may return to another browser. The order ID is secret and the amount is checked.
export async function confirmPayment(request, env, origin) {
  if (request.headers.get("Origin") !== origin) return fail(403, "forbidden");
  const keys = payKeys(env);
  if (!keys || !env.DB) return fail(503, "unavailable");
  const body = await readJson(request);
  const { paymentKey, orderId } = body || {};
  const amount = Number(body?.amount);
  if (typeof paymentKey !== "string" || !paymentKey || paymentKey.length > 200 || typeof orderId !== "string") {
    return fail(400, "invalid_request");
  }

  let order;
  try {
    order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?1").bind(orderId).first();
  } catch (err) {
    console.error(JSON.stringify({ event: "order_read_error", message: String(err) }));
    return fail(500, "retry");
  }
  if (!order) return fail(404, "order_not_found");
  if (order.amount !== amount || (order.is_test === 1) !== keys.test) return fail(400, "amount_mismatch");
  // Reloading the finished page must not confirm twice.
  if (order.payment_key) return order.payment_key === paymentKey ? receipt(order) : fail(409, "already_paid");

  let res, payment;
  try {
    res = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${keys.secret}:`)}`,
        "Content-Type": "application/json",
        // The same key returns the same answer, so a retry after a lost reply cannot charge twice.
        "Idempotency-Key": paymentKey
      },
      body: JSON.stringify({ paymentKey, orderId, amount })
    });
    payment = await res.json();
  } catch (err) {
    console.error(JSON.stringify({ event: "toss_unreachable", orderId, message: String(err) }));
    return fail(502, "retry");
  }

  if (!res.ok) {
    const code = String(payment?.code || res.status);
    console.error(JSON.stringify({ event: "toss_refused", orderId, code }));
    if (res.status >= 500 || res.status === 409) return fail(502, "retry");
    await env.DB.prepare("UPDATE orders SET status = 'failed', fail_code = ?1 WHERE id = ?2 AND payment_key IS NULL")
      .bind(code, orderId).run().catch(() => {});
    return fail(400, "payment_refused", { code, message: String(payment?.message || "").slice(0, 200) });
  }

  const status = { DONE: "paid", WAITING_FOR_DEPOSIT: "waiting_deposit" }[payment.status];
  if (!status || payment.orderId !== orderId || payment.totalAmount !== amount) {
    console.error(JSON.stringify({ event: "toss_unexpected", orderId, status: payment.status }));
    return fail(502, "check_needed");
  }
  const done = {
    ...order, status, payment_key: paymentKey,
    method: [payment.method, payment.easyPay?.provider].filter(Boolean).join(" · ") || null,
    paid_at: payment.approvedAt || null, receipt_url: payment.receipt?.url || null
  };
  try {
    await env.DB.prepare(`
      UPDATE orders SET status = ?1, payment_key = ?2, method = ?3, paid_at = ?4, receipt_url = ?5, fail_code = NULL
      WHERE id = ?6 AND payment_key IS NULL
    `).bind(status, paymentKey, done.method, done.paid_at, done.receipt_url, orderId).run();
  } catch (err) {
    // Charged but not saved. The page retries, and the idempotency key makes that safe.
    console.error(JSON.stringify({ event: "order_save_error", orderId, message: String(err) }));
    return fail(500, "retry");
  }
  if (status === "paid" && JSON.parse(order.items_json).some(l => l.id === "draft-studio-signature")) {
    await confirmOriginals(env, order.user_id).catch(err => console.error(JSON.stringify({ event: "originals_confirm_error", message: String(err) })));
  }
  return receipt(done);
}

// Statements that detach a withdrawing member from their orders (kept as sales records).
export const unlinkOrders = (db, userId) => [
  db.prepare(CREATE_ORDERS),
  db.prepare("UPDATE orders SET user_id = NULL WHERE user_id = ?1").bind(userId)
];
