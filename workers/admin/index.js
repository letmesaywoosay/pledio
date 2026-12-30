// admin.pledio.studio: orders, originals and inquiries for the owner.
//
// Cloudflare Access asks who the visitor is before this Worker runs, and the Worker checks Access's
// signed token again, so nothing is shown if Access is ever removed or misconfigured.
// Set these as secrets in Cloudflare (this repository is public); while one is missing, everyone is refused:
//   ACCESS_TEAM    the team name in https://<team>.cloudflareaccess.com
//   ACCESS_AUD     the application's "Application Audience (AUD) Tag"
//   ADMIN_EMAILS   allowed email addresses, separated by commas
//
// Pushing to GitHub does not deploy this Worker; run `npx wrangler deploy` in this folder.

import { page } from "./page.js";
import { listOriginals, confirmOriginal, deleteOriginal, zipOriginal } from "./originals.js";

const ORDER_STAGES = ["new", "photos", "making", "delivered", "refunded"];
const INQUIRY_STATUSES = ["new", "done"];
const LIST_LIMIT = 300;
const INQUIRY_KEEP_YEARS = 3; // promised in the privacy policy

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function b64urlBytes(text) {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const b64urlJson = text => JSON.parse(new TextDecoder().decode(b64urlBytes(text)));

let keyCache = { team: "", at: 0, keys: [] };

async function accessKey(team, kid) {
  const find = () => keyCache.keys.find(k => k.kid === kid);
  const age = Date.now() - keyCache.at;
  // Access replaces its keys every few weeks, so an unknown key id is looked up again, at most once a minute.
  if (keyCache.team !== team || age > 3600_000 || (!find() && age > 60_000)) {
    const res = await fetch(`https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error(`access certs ${res.status}`);
    keyCache = { team, at: Date.now(), keys: (await res.json()).keys };
  }
  return find();
}

// Returns the admin's email, or null.
async function readAdmin(request, env) {
  const allowed = (env.ADMIN_EMAILS || "").toLowerCase().split(",").map(e => e.trim()).filter(Boolean);
  if (!/^[a-z0-9-]+$/i.test(env.ACCESS_TEAM || "") || !env.ACCESS_AUD || !allowed.length) return null;
  try {
    const [head, body, sig, extra] = (request.headers.get("Cf-Access-Jwt-Assertion") || "").split(".");
    if (!head || !body || !sig || extra !== undefined) return null;
    const { alg, kid } = b64urlJson(head);
    if (alg !== "RS256") return null;
    const jwk = await accessKey(env.ACCESS_TEAM, kid);
    if (!jwk) return null;
    const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ["verify"]);
    if (!await crypto.subtle.verify(rsa, key, b64urlBytes(sig), new TextEncoder().encode(`${head}.${body}`))) return null;

    const claims = b64urlJson(body);
    const now = Date.now() / 1000;
    if (claims.iss !== `https://${env.ACCESS_TEAM}.cloudflareaccess.com`) return null;
    if (![claims.aud].flat().includes(env.ACCESS_AUD)) return null;
    if (!(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return null;
    const email = String(claims.email || "").toLowerCase();
    return allowed.includes(email) ? email : null;
  } catch (err) {
    console.error(JSON.stringify({ event: "access_check_error", message: String(err) }));
    return null;
  }
}

async function listAll(db) {
  // Made by the site too; first, so that nothing is left running if the database is down.
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS invitation_access (owner_user_id TEXT PRIMARY KEY, opened_at TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS invitation_paywall (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL)")
  ]);
  const inquiries = db.prepare(
    `SELECT id, created_at, status, topic, name, contact, message FROM inquiries ORDER BY id DESC LIMIT ${LIST_LIMIT}`
  ).all();
  // The orders table appears with the first order.
  const orders = db.prepare(`
    SELECT id, created_at, status, stage, memo, is_test, name, phone, email, wedding_date, address, note,
      items_json, order_name, amount, method, paid_at, receipt_url, fail_code
    FROM orders ORDER BY created_at DESC LIMIT ${LIST_LIMIT}
  `).all().catch(err => {
    if (/no such table/i.test(String(err))) return { results: [] };
    throw err;
  });
  // Which links guests can open. The same rules as isLinkOpen in functions/api/[[route]].js.
  const paidFor = `SELECT 1 FROM orders o, json_each(o.items_json) l
    WHERE o.user_id = i.owner_user_id AND o.is_test = 0 AND o.stage <> 'refunded'
      AND (o.status = 'paid' OR (o.status = 'waiting_deposit' AND o.stage <> 'new'))
      AND json_extract(l.value, '$.id') = 'obj-invitation'`;
  const list = paid => db.prepare(`
    SELECT i.id, i.slug, i.created_at, r.couple_title AS name,
      CASE WHEN a.owner_user_id IS NOT NULL THEN 'opened'
        WHEN EXISTS (${paid}) THEN 'paid'
        WHEN i.created_at < COALESCE((SELECT since FROM invitation_paywall), '9') THEN 'early'
        ELSE 'closed' END AS link
    FROM invitations i LEFT JOIN rsvp_invitations r ON r.id = i.id
      LEFT JOIN invitation_access a ON a.owner_user_id = i.owner_user_id
    ORDER BY i.created_at DESC LIMIT ${LIST_LIMIT}
  `).all();
  const missing = fallback => err => {
    if (/no such table/i.test(String(err))) return fallback();
    throw err;
  };
  const invitations = list(paidFor)
    .catch(missing(() => list("SELECT 1 WHERE 0"))) // no orders yet
    .catch(missing(() => ({ results: [] }))); // no invitations yet
  const [i, o, v, originals] = await Promise.all([inquiries, orders, invitations, listOriginals(db, LIST_LIMIT)]);
  const oldest = new Date();
  oldest.setUTCFullYear(oldest.getUTCFullYear() - INQUIRY_KEEP_YEARS);
  return {
    limit: LIST_LIMIT,
    orders: o.results.map(({ items_json, ...rest }) => ({ ...rest, items: JSON.parse(items_json) })),
    invitations: v.results,
    originals,
    inquiries: i.results.map(q => ({ ...q, expired: q.created_at < oldest.toISOString() }))
  };
}

async function change(request, env, origin, [kind, id, action]) {
  // Other sites must not be able to send changes with the admin's cookies.
  if (request.headers.get("Origin") !== origin) return json({ error: "forbidden" }, 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "invalid_json" }, 400);

  if (kind === "originals") {
    if (action === "update" && typeof body.confirmed !== "boolean") return json({ error: "invalid_field" }, 400);
    const done = action === "update" ? await confirmOriginal(env.DB, id, body.confirmed) : await deleteOriginal(env, id);
    return done ? json({ ok: true }) : json({ error: "not_found" }, 404);
  }
  let query;
  if (kind === "orders" && action === "update") {
    if (!ORDER_STAGES.includes(body.stage) || typeof body.memo !== "string" || body.memo.length > 2000) {
      return json({ error: "invalid_field" }, 400);
    }
    query = env.DB.prepare("UPDATE orders SET stage = ?1, memo = ?2 WHERE id = ?3").bind(body.stage, body.memo.trim() || null, id);
  } else if (kind === "inquiries" && action === "update") {
    if (!INQUIRY_STATUSES.includes(body.status)) return json({ error: "invalid_field" }, 400);
    query = env.DB.prepare("UPDATE inquiries SET status = ?1 WHERE id = ?2").bind(body.status, Number(id));
  } else if (kind === "inquiries" && action === "delete") {
    query = env.DB.prepare("DELETE FROM inquiries WHERE id = ?1").bind(Number(id));
  } else if (kind === "invitations" && action === "update") {
    if (typeof body.open !== "boolean") return json({ error: "invalid_field" }, 400);
    query = body.open
      ? env.DB.prepare(`INSERT OR REPLACE INTO invitation_access (owner_user_id, opened_at)
          SELECT owner_user_id, ?2 FROM invitations WHERE id = ?1`).bind(id, new Date().toISOString())
      : env.DB.prepare("DELETE FROM invitation_access WHERE owner_user_id = (SELECT owner_user_id FROM invitations WHERE id = ?1)").bind(id);
  } else {
    return json({ error: "not_found" }, 404);
  }
  const { meta } = await query.run();
  return meta.changes ? json({ ok: true }) : json({ error: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    const email = await readAdmin(request, env);
    if (!email) {
      return new Response("접근 권한이 없습니다.", {
        status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
    const { origin, pathname } = new URL(request.url);
    try {
      if (request.method === "GET" && pathname === "/") return page(email);
      if (request.method === "GET" && pathname === "/api/list") return json(await listAll(env.DB));
      const zip = pathname.match(/^\/api\/originals\/([0-9a-f]{32})\/zip$/);
      if (request.method === "GET" && zip) return await zipOriginal(env, zip[1]) || json({ error: "not_found" }, 404);
      const target = pathname.match(/^\/api\/(orders|originals|inquiries|invitations)\/([\w-]{1,64})\/(update|delete)$/);
      if (request.method === "POST" && target) return await change(request, env, origin, target.slice(1));
      return json({ error: "not_found" }, 404);
    } catch (err) {
      console.error(JSON.stringify({ event: "admin_error", path: pathname, message: String(err) }));
      return json({ error: "failed" }, 500);
    }
  }
};
