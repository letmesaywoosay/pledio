// The couple's invitation photos, kept in the private R2 bucket bound as PHOTOS.
// Key: invitation/<invitation id>/<photo id>.f (full) and .t (thumbnail). The photo id is random and is only
// handed out with the invitation itself, so a photo is as private as the invitation link.
export const MAX_PHOTOS = 20;
const MAX_FULL = 1_500_000;
const MAX_THUMB = 150_000;
const MAX_STORED = MAX_PHOTOS * 2; // includes uploads that were never saved; saving clears those

const prefix = invitationId => `invitation/${invitationId}/`;
const isPhotoId = id => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);

export function cleanPhotos(list) {
  if (!Array.isArray(list)) return [];
  const side = n => Number.isInteger(n) && n > 0 && n <= 4000 ? n : 0;
  const seen = new Set();
  return list
    .filter(p => p && isPhotoId(p.id) && !seen.has(p.id) && seen.add(p.id))
    .slice(0, MAX_PHOTOS)
    .map(p => ({ id: p.id, w: side(p.w), h: side(p.h) }));
}

const links = (invitationId, id) => ({
  url: `/api/photos/${invitationId}/${id}`,
  thumb: `/api/photos/${invitationId}/${id}/s`
});

export function withPhotoLinks(config, invitationId) {
  const photos = config.gallery?.photos || [];
  return { ...config, gallery: { photos: photos.map(p => ({ ...p, ...links(invitationId, p.id) })) } };
}

async function storedKeys(bucket, invitationId) {
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix: prefix(invitationId), cursor });
    keys.push(...page.objects.map(o => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

// The browser re-encodes every picture, so only these two formats are expected. Go by content, not by the claimed type.
function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const tag = at => String.fromCharCode(...b.subarray(at, at + 4));
  return b.length > 12 && tag(0) === "RIFF" && tag(8) === "WEBP" ? "image/webp" : null;
}

export async function uploadPhoto(request, env, invitationId) {
  if (!env.PHOTOS) return Response.json({ error: "unavailable" }, { status: 503 });
  if (Number(request.headers.get("Content-Length")) > MAX_FULL + MAX_THUMB + 5000) {
    return Response.json({ error: "too_large" }, { status: 413 });
  }
  let full, thumb;
  try {
    const form = await request.formData();
    [full, thumb] = await Promise.all(["full", "thumb"].map(async k => new Uint8Array(await form.get(k).arrayBuffer())));
  } catch {
    return Response.json({ error: "invalid_photo" }, { status: 400 });
  }
  if (full.length > MAX_FULL || thumb.length > MAX_THUMB) return Response.json({ error: "too_large" }, { status: 413 });
  const types = [imageType(full), imageType(thumb)];
  if (!types[0] || !types[1]) return Response.json({ error: "invalid_photo" }, { status: 400 });

  try {
    const stored = await storedKeys(env.PHOTOS, invitationId);
    if (stored.length >= MAX_STORED * 2) return Response.json({ error: "too_many" }, { status: 409 });
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
    const key = prefix(invitationId) + id;
    await env.PHOTOS.put(`${key}.f`, full, { httpMetadata: { contentType: types[0] } });
    await env.PHOTOS.put(`${key}.t`, thumb, { httpMetadata: { contentType: types[1] } });
    return Response.json({ ok: true, id, ...links(invitationId, id) });
  } catch (err) {
    console.error(JSON.stringify({ event: "photo_upload_error", message: String(err) }));
    return Response.json({ error: "save_failed" }, { status: 500 });
  }
}

export async function servePhoto(env, invitationId, id, small) {
  const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!env.PHOTOS || !isPhotoId(id)) return missing();
  const file = await env.PHOTOS.get(`${prefix(invitationId)}${id}.${small ? "t" : "f"}`);
  if (!file) return missing();
  return new Response(file.body, {
    headers: {
      "Content-Type": file.httpMetadata?.contentType || "image/jpeg",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex"
    }
  });
}

// Before saving: drop photos that no longer exist, e.g. an old tab that still lists one deleted elsewhere.
export async function existingPhotos(env, invitationId, photos) {
  if (!env.PHOTOS || !photos.length) return [];
  const keys = new Set(await storedKeys(env.PHOTOS, invitationId));
  return photos.filter(p => keys.has(`${prefix(invitationId)}${p.id}.f`));
}

// After saving: whatever the invitation does not show is deleted for good.
export async function deleteUnusedPhotos(env, invitationId, photos) {
  if (!env.PHOTOS) return;
  const keep = new Set(photos.map(p => p.id));
  const drop = (await storedKeys(env.PHOTOS, invitationId)).filter(k => !keep.has(k.slice(prefix(invitationId).length, -2)));
  if (drop.length) await env.PHOTOS.delete(drop);
}
