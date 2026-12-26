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
// True once the person passed the 2FA check. Before migration 0016 exists, nobody is blocked here.
export async function verified(userId: string) {
  const { data, error } = await admin().from("member_checks").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) return error.code === "PGRST205" || error.code === "42P01";
  return Boolean(data);
}
export const tooMany = () => new Response(JSON.stringify({ error: "Too many requests. Please wait a minute and try again." }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } });


/**
 * Return a usable GitHub access token for a Phoenix user. GitHub OAuth Apps
 * configured for expiring user tokens issue refresh tokens; those must be
 * rotated and persisted before the access token expires. Legacy, non-expiring
 * tokens continue to work without a refresh token.
 */
export async function githubTokenForUser(userId: string): Promise<{ token: string | null; reason?: string }> {
  const db = admin();
  const { data: row, error } = await db
    .from("github_tokens")
    .select("token_enc, refresh_token_enc, expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("Could not load saved GitHub credentials:", error.message);
    return { token: null, reason: "storage" };
  }
  if (!row?.token_enc) return { token: null, reason: "missing" };

  let accessToken: string;
  let refreshToken: string | null = null;
  try {
    accessToken = decrypt(row.token_enc);
    refreshToken = row.refresh_token_enc ? decrypt(row.refresh_token_enc) : null;
  } catch (error) {
    console.error("Could not decrypt saved GitHub credentials:", error instanceof Error ? error.message : error);
    return { token: null, reason: "unreadable" };
  }

  const expiry = row.expires_at ? new Date(row.expires_at).getTime() : 0;
  let needsRefresh = !!expiry && expiry <= Date.now() + 120_000;
  if (!needsRefresh) {
    // Detect revocation/early expiry rather than letting every downstream GitHub
    // request fail with a generic 401. This also validates the stored credential.
    try {
      const check = await fetch("https://api.github.com/user", {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${accessToken}`, "X-GitHub-Api-Version": "2022-11-28" },
      });
      if (check.status === 401) needsRefresh = true;
      else if (!check.ok) return { token: null, reason: "identity_check" };
    } catch {
      return { token: null, reason: "refresh_network" };
    }
  }
  if (!needsRefresh) return { token: accessToken };
  if (!refreshToken) return { token: null, reason: "expired_no_refresh" };

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error("GitHub token refresh is required, but OAuth client credentials are not configured.");
    return { token: null, reason: "refresh_not_configured" };
  }

  try {
    const response = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      cache: "no-store",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: refreshToken }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || typeof payload.access_token !== "string") {
      console.error("GitHub access-token refresh failed:", payload.error_description || payload.error || `HTTP ${response.status}`);
      return { token: null, reason: "refresh_rejected" };
    }
    const nextRefresh = typeof payload.refresh_token === "string" ? payload.refresh_token : refreshToken;
    const expiresIn = Number(payload.expires_in);
    const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
      ? new Date(Date.now() + expiresIn * 1000).toISOString()
      : null;
    const update: Record<string, string | null> = {
      token_enc: encrypt(payload.access_token),
      refresh_token_enc: encrypt(nextRefresh),
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    };
    const { error: saveError } = await db.from("github_tokens").update(update).eq("user_id", userId);
    if (saveError) {
      console.error("GitHub refreshed token could not be persisted:", saveError.message);
      return { token: null, reason: "refresh_save_failed" };
    }
    return { token: payload.access_token };
  } catch (error) {
    console.error("GitHub token refresh request failed:", error instanceof Error ? error.message : error);
    return { token: null, reason: "refresh_network" };
  }
}
