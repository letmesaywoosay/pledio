// Emails each new 1:1 inquiry to the owner. Cloudflare runs this every minute (see wrangler.jsonc).
// Once an hour it also deletes the studio items of former members whose 90 days are over.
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

export default {
  async scheduled(controller, env) {
    if (new Date(controller.scheduledTime).getUTCMinutes() === 0) await deleteExpiredStudios(env);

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
