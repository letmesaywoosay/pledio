// Clean short link for custom couple invitations: /i/:slug -> /pledio_invitation_demo.html?id=:slug
export async function onRequest(context) {
  const { request, params } = context;
  const slug = String(params?.slug || "").trim();
  const url = new URL(request.url);
  if (!slug || !/^[a-zA-Z0-9_-]{2,40}$/.test(slug)) {
    return Response.redirect(`${url.origin}/pledio_invitation_demo.html`, 302);
  }
  return Response.redirect(`${url.origin}/pledio_invitation_demo.html?id=${encodeURIComponent(slug)}`, 302);
}
