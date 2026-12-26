// Cloudflare Pages Function helper: AI Image Upscaling (/api/upscale)
// Supports FAL_KEY (fal-ai/esrgan), REPLICATE_API_TOKEN (nightmareai/real-esrgan),
// and CLIPDROP_API_KEY (clipdrop image-upscaling). Pure Web Standard APIs only.

const MAX_DATA_URL_LEN = 10_000_000; // ~7.5MB binary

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

export function upscaleStatus(env) {
  const provider = detectProvider(env);
  return Response.json({
    ok: true,
    configured: Boolean(provider),
    provider
  });
}

export async function handleUpscale(request, env) {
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

  try {
    if (provider === "fal") {
      const res = await fetch("https://fal.run/fal-ai/esrgan", {
        method: "POST",
        headers: {
          "Authorization": `Key ${env.FAL_KEY}`,
          "Content-Type": "application/json"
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

    return Response.json({ ok: false, code: "NO_PROVIDER", message: "No provider matched." }, { status: 500 });
  } catch (err) {
    console.error(JSON.stringify({ event: "upscale_error", provider, message: String(err) }));
    return Response.json(
      { ok: false, code: "UPSTREAM_ERROR", provider, message: String(err && err.message || err) },
      { status: 502 }
    );
  }
}
