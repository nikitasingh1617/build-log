import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function key() {
  const k = Buffer.from(process.env.COLLAB_TOKEN_KEY || "", "base64");
  if (k.length !== 32) throw new Error("COLLAB_TOKEN_KEY must be 32 random bytes, base64 encoded");
  return k;
}
export function encrypt(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
export function decrypt(value: string) {
  const [iv, tag, body] = value.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
// Service-role client: bypasses row security, so it is used only in server routes after checking who is asking.
export const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
export const repoOf = (url?: string | null) => {
  const m = url?.trim().match(/^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? { owner: m[1], repo: m[2] } : null;
};
export const gh = (token: string, path: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com${path}`, {
    ...init, cache: "no-store",
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
  });

// Counted in Supabase so the limit holds across serverless instances. Returns true when the caller must slow down.
export async function limited(key: string, max: number, seconds: number) {
  try {
    const { data, error } = await admin().rpc("hit_rate_limit", { p_key: key, p_max: max, p_seconds: seconds });
    return !error && data === false; // if the limiter itself is unavailable, do not lock everyone out
  } catch {
    return false;
  }
}
export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
export const tooMany = () => new Response(JSON.stringify({ error: "Too many requests. Please wait a minute and try again." }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } });
