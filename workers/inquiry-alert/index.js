// Emails each new 1:1 inquiry to the owner. Cloudflare runs this every minute (see wrangler.jsonc).
// Once an hour it also deletes the studio items of former members whose 90 days are over, and the
// guest replies of weddings held 90 days ago, and the originals of cinema films whose day has come.
//
// The site only saves inquiries to D1, so a mail problem never blocks an inquiry: a row keeps
// notified_at empty until its email is sent, and is tried again a minute later.
//
// Pushing to GitHub does not deploy this Worker; run `npx wrangler deploy` in this folder.
// NOTIFY_TO, the address that receives the alerts, is a secret in Cloudflare because this
// repository is public.

const FROM = { email: "inquiry@pledio.studio", name: "pledio 문의 알림" };
const EMAIL_ADDRESS = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

// For the subject: line breaks are not allowed in mail headers.
function oneLine(text) {
  return text.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

function multiLine(text) {
  return text.replace(/\r\n?/g, "\n").replace(/(?![\n\t])\p{Cc}/gu, "");
}

function koreanTime(iso) {
  return new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 16).replace("T", " ");
}

function buildMail(to, inquiry, canReply) {
  return {
    to,
    from: FROM,
    ...(canReply && { replyTo: inquiry.contact }),
    subject: `[pledio] 새 문의: ${oneLine(inquiry.topic)} (${oneLine(inquiry.name)})`,
    text: [
      "새 문의가 접수됐어요.",
      "",
      `이름: ${oneLine(inquiry.name)}`,
      `연락처: ${oneLine(inquiry.contact)}`,
      `주제: ${oneLine(inquiry.topic)}`,
      `접수: ${koreanTime(inquiry.created_at)}`,
      "",
      "[문의 내용]",
      multiLine(inquiry.message),
      "",
      "----------",
      canReply
        ? "이 메일에 답장하면 고객에게 바로 전달돼요."
        : "이 메일에 답장해도 고객에게 전달되지 않아요. 위 연락처로 연락해 주세요."
    ].join("\n")
  };
}

async function sendAlert(env, inquiry) {
  const canReply = EMAIL_ADDRESS.test(inquiry.contact);
  try {
    await env.EMAIL.send(buildMail(env.NOTIFY_TO, inquiry, canReply));
  } catch (err) {
    // The mail service may refuse the customer's address. Getting the alert matters more.
    if (!canReply) throw err;
    await env.EMAIL.send(buildMail(env.NOTIFY_TO, inquiry, false));
  }
}

// The site (functions/api/[[route]].js) saves these rows and has the same CREATE TABLE.
async function deleteExpiredStudios(env) {
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS withdrawn_studio (
  member_key TEXT PRIMARY KEY,
  studio_bag_json TEXT NOT NULL,
  delete_after TEXT NOT NULL
)`).run();
    await env.DB.prepare("DELETE FROM withdrawn_studio WHERE delete_after <= ?1").bind(new Date().toISOString()).run();
  } catch (err) {
    console.error(JSON.stringify({ event: "studio_delete_error", message: String(err) }));
  }
}

// Guest replies go 90 days after the wedding (Korean date). A date typed wrong must not wipe the list at
// once, so nothing is deleted within 7 days of the couple's last change to the invitation.
// rsvpDeleteOn in functions/api/[[route]].js shows the couple the same day.
async function deleteOldReplies(env) {
  const day = 24 * 3600 * 1000, now = Date.now();
  try {
    await env.DB.prepare(`DELETE FROM rsvp_responses WHERE invitation_id IN (
  SELECT id FROM (
    SELECT id, updated_at, CASE WHEN json_valid(config_json) THEN json_extract(config_json, '$.basic.weddingDate') END AS wedding
    FROM invitations
  )
  WHERE wedding GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*' AND substr(wedding, 1, 10) <= ?1 AND updated_at <= ?2
)`).bind(
      new Date(now + 9 * 3600 * 1000 - 90 * day).toISOString().slice(0, 10),
      new Date(now - 7 * day).toISOString()
    ).run();
  } catch (err) {
    console.error(JSON.stringify({ event: "reply_delete_error", message: String(err) }));
  }
}

// functions/api/_originals.js sets delete_on and explains the storage. A send that was never finished goes after 7 days.
async function deleteOldOriginals(env) {
  if (!env.PHOTOS) return;
  const day = 24 * 3600 * 1000, now = Date.now();
  let rows;
  try {
    rows = (await env.DB.prepare(`SELECT id, files_json, pending_json, delete_on <= ?1 AS due FROM originals
      WHERE delete_on <= ?1 OR (pending_json IS NOT NULL AND updated_at <= ?2) LIMIT 20`)
      .bind(new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10), new Date(now - 7 * day).toISOString()).all()).results;
  } catch (err) {
    if (!/no such table/i.test(String(err))) console.error(JSON.stringify({ event: "originals_delete_error", message: String(err) }));
    return;
  }
  for (const row of rows) {
    try {
      const files = row.due ? [] : JSON.parse(row.files_json || "[]"), keep = new Set(files.map(f => `${f.crc}-${f.size}`)), prefix = `originals/${row.id}/`, drop = [];
      let cursor;
      do {
        const page = await env.PHOTOS.list({ prefix, cursor });
        drop.push(...page.objects.map(o => o.key).filter(k => !keep.has(k.slice(prefix.length).split("/")[0])));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      for (let i = 0; i < drop.length; i += 1000) await env.PHOTOS.delete(drop.slice(i, i + 1000));
      await (files.length ? env.DB.prepare("UPDATE originals SET pending_json = NULL WHERE id = ?1") : env.DB.prepare("DELETE FROM originals WHERE id = ?1")).bind(row.id).run();
    } catch (err) {
      console.error(JSON.stringify({ event: "originals_delete_error", id: row.id, message: String(err) }));
    }
  }
}

export default {
  async scheduled(controller, env) {
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) {
      await deleteExpiredStudios(env);
      await deleteOldReplies(env);
      await deleteOldOriginals(env);
    }

    const { results } = await env.DB.prepare(
      "SELECT id, created_at, topic, name, contact, message FROM inquiries WHERE notified_at IS NULL ORDER BY id LIMIT 20"
    ).all();

    for (const inquiry of results) {
      try {
        await sendAlert(env, inquiry);
        await env.DB.prepare("UPDATE inquiries SET notified_at = ?1 WHERE id = ?2")
          .bind(new Date().toISOString(), inquiry.id).run();
      } catch (err) {
        console.error(JSON.stringify({ event: "inquiry_alert_error", id: inquiry.id, code: err.code, message: String(err) }));
      }
    }
  }
};
