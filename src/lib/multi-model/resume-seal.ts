// Protects the state that travels through the browser while it runs a local Ollama step.
// The server encrypts it, so the browser can carry it back but cannot read or change it.
// The only plain-text part is what the browser needs: the images for its Ollama call.
// Pure module (no alias imports) so it can be unit-tested with node --test.
import crypto from "crypto";
import zlib from "zlib";

const TTL_MS = 60 * 60 * 1000;
const INVALID = "This local model step is invalid or has expired. Send the message again.";

type Image = { data: string; mimeType: string; sha?: string };
type Msg = { role?: string; image?: Image };
type Pending = { stepId: string; resumeContext?: Record<string, unknown> };

function key(): Buffer {
  const secret = process.env.NOX_AI_SECRET || process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("NOX_AI_SECRET or AUTH_SECRET must be set in production.");
  }
  return crypto.createHash("sha256").update(`resume:${secret || "nox-ai-dev-only"}`).digest();
}

const sha = (data: string) => crypto.createHash("sha256").update(data).digest("base64");

const isImage = (v: unknown): v is Image =>
  !!v && typeof v === "object" && typeof (v as Image).data === "string" && typeof (v as Image).mimeType === "string";

/** Images the browser already holds are stored as a hash; API keys are never stored. */
function strip(k: string, v: unknown): unknown {
  if (k === "apiKey") return undefined;
  if (k === "image" && isImage(v)) return { mimeType: v.mimeType, data: "", sha: sha(v.data) };
  return v;
}

export function sealPending<T extends Pending>(userId: string, pending: T): T {
  const ctx = pending.resumeContext || {};
  const messages = Array.isArray(ctx.messages) ? (ctx.messages as Msg[]) : [];
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");

  // Images only present in finalMessages are also in messages, except after a
  // specialist step, so collect from both.
  const all = [...messages, ...(Array.isArray(ctx.finalMessages) ? (ctx.finalMessages as Msg[]) : [])];
  const seen = new Set<string>();
  const forBrowser: Msg[] = [];
  all.forEach((m, i) => {
    const fresh = !!m.image && !seen.has(m.image.data);
    if (m.image) seen.add(m.image.data);
    if (fresh || i === lastUser) forBrowser.push({ role: m.role, image: m.image });
  });
  // The browser uses the image of the last "user" entry, so that one must stay last.
  const wanted = messages[lastUser];
  if (wanted && forBrowser.filter((m) => m.role === "user").pop()?.image !== wanted.image) {
    forBrowser.push({ role: "user", image: wanted.image });
  }

  const payload = JSON.stringify({ userId, stepId: pending.stepId, exp: Date.now() + TTL_MS, ctx }, strip);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(zlib.gzipSync(payload)), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");

  return { ...pending, resumeContext: { messages: forBrowser, sealed } };
}

/** Returns the original context, or throws if it was altered, expired or belongs to another step or user. */
export function openResume(userId: string, stepId: string, fromBrowser: unknown): Record<string, any> {
  const input = (fromBrowser || {}) as { sealed?: unknown; messages?: unknown };
  if (typeof input.sealed !== "string") throw new Error(INVALID);

  let data: { userId: string; stepId: string; exp: number; ctx: Record<string, any> };
  try {
    const raw = Buffer.from(input.sealed, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const zipped = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    data = JSON.parse(zlib.gunzipSync(zipped).toString("utf8"));
  } catch {
    throw new Error(INVALID);
  }
  if (data.userId !== userId || data.stepId !== stepId || Date.now() > data.exp) throw new Error(INVALID);

  const images = new Map<string, string>();
  for (const m of Array.isArray(input.messages) ? (input.messages as Msg[]) : []) {
    if (m && isImage(m.image)) images.set(sha(m.image.data), m.image.data);
  }
  for (const list of [data.ctx.messages, data.ctx.finalMessages]) {
    if (!Array.isArray(list)) continue;
    for (const m of list as Msg[]) {
      if (!m.image?.sha) continue;
      const original = images.get(m.image.sha);
      if (original === undefined) throw new Error(INVALID);
      m.image = { mimeType: m.image.mimeType, data: original };
    }
  }
  return data.ctx;
}
