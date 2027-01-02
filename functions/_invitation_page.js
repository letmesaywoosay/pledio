// Serves the three invitation pages. On a couple's own link (?id=) the page head is rewritten, so that
// KakaoTalk and other link previews show the couple instead of the sample. Without an id the page is untouched.
import { findInvitation } from "./api/[[route]].js";

const PAGES = {
  atelier: { path: "/pledio_invitation_demo", image: "/assets/atelier/share-cover.jpg" },
  najeon: { path: "/pledio_invitation_najeon", image: "/assets/najeon/share-cover.jpg" },
  eleganza: { path: "/pledio_invitation_eleganza", image: "/assets/eleganza/share-cover.jpg" },
  marble: { path: "/pledio_invitation_marble", image: "/assets/marble/share-cover.jpg" }
};

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function when(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return "";
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const day = "일월화수목금토"[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${y}년 ${mo}월 ${d}일 ${day}요일 ${h >= 12 ? "오후" : "오전"} ${h % 12 || 12}시${mi ? ` ${mi}분` : ""}`;
}

export function headTags(origin, template, inv) {
  const page = PAGES[template];
  const { basic: b, venue: v } = inv ? inv.config : { basic: {}, venue: {} };
  const names = b.brideKo && b.groomKo ? `${b.brideKo} & ${b.groomKo} ` : "";
  const title = inv ? `${names}결혼식에 초대합니다` : "모바일 청첩장";
  const place = [v.nameKo || v.nameEn, v.hallName].filter(Boolean).join(" ");
  const text = [when(b.weddingDate), place].filter(Boolean).join(" · ") || "소중한 날에 함께해 주세요.";
  const og = {
    "og:type": "website", "og:locale": "ko_KR", "og:title": title, "og:description": text,
    "og:image": origin + page.image, "og:image:width": "800", "og:image:height": "420"
  };
  if (inv) og["og:url"] = `${origin}${page.path}?id=${encodeURIComponent(inv.slug)}`;
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(text)}" />`,
    '<meta name="robots" content="noindex" />', // private pages: names, phone and account numbers
    ...Object.entries(og).map(([k, val]) => `<meta property="${k}" content="${esc(val)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />'
  ].join("\n  ");
}

export function rewriteHead(head, tags) {
  return head
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+(?:name="(?:description|keywords|robots|twitter:[^"]*)"|property="og:[^"]*")[^>]*>\s*/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, "")
    .replace(/<\/head>/i, () => `  ${tags}\n</head>`);
}

// Only the head is touched; the rest (up to megabytes of pictures) is passed through as it is.
function withHead(body, tags) {
  const { readable, writable } = new TransformStream();
  const pump = async () => {
    const reader = body.getReader();
    const writer = writable.getWriter();
    try {
      let buf = new Uint8Array();
      let end = -1;
      while (end < 0) {
        const { done, value } = await reader.read();
        if (done) break;
        const next = new Uint8Array(buf.length + value.length);
        next.set(buf);
        next.set(value, buf.length);
        buf = next;
        end = headEnd(buf);
      }
      if (end < 0) await writer.write(buf);
      else {
        await writer.write(new TextEncoder().encode(rewriteHead(new TextDecoder().decode(buf.subarray(0, end)), tags)));
        await writer.write(buf.subarray(end));
      }
      reader.releaseLock();
      writer.releaseLock();
      await body.pipeTo(writable);
    } catch (err) {
      await writable.abort(err).catch(() => {});
    }
  };
  return { readable, finished: pump() };
}

const HEAD_END = new TextEncoder().encode("</head>");
function headEnd(buf) {
  for (let i = buf.indexOf(60); i >= 0; i = buf.indexOf(60, i + 1)) {
    if (HEAD_END.every((c, k) => buf[i + k] === c)) return i + HEAD_END.length;
  }
  return -1;
}

export const invitationPage = template => async context => {
  const { request, env } = context;
  const url = new URL(request.url);
  const id = (url.searchParams.get("id") || url.searchParams.get("inv") || "").trim();
  if (request.method !== "GET" || !id || id === "demo") return context.next();

  let inv = null;
  try { inv = env.DB ? await findInvitation(env, id) : null; }
  catch (err) { console.error(JSON.stringify({ event: "invitation_preview_error", message: String(err) })); }

  // The couple may have changed the design after sending the link.
  if (inv && inv.config.template !== template && PAGES[inv.config.template]) {
    return Response.redirect(`${url.origin}${PAGES[inv.config.template].path}?id=${encodeURIComponent(id)}`, 302);
  }

  // Asked for without the browser's cache headers, so the answer is always the full page.
  const res = await env.ASSETS.fetch(new Request(url.origin + url.pathname));
  if (!res.ok || !res.body) return res;
  const headers = new Headers(res.headers);
  headers.delete("ETag");
  headers.delete("Content-Length");
  headers.set("Cache-Control", "private, no-cache");
  // _headers only covers files, not answers made here.
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Content-Security-Policy", "frame-ancestors 'self'");
  const { readable, finished } = withHead(res.body, headTags(url.origin, template, inv));
  context.waitUntil(finished);
  return new Response(readable, { status: 200, headers });
};
