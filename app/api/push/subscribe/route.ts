import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/collab";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
// The server later POSTs to this URL, so only real browser push services are accepted.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const validEndpoint = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch { return false; }
};

async function signedIn(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return null;
  return (await (await createClient()).auth.getUser()).data.user;
}

export async function POST(request: Request) {
  const user = await signedIn(request);
  if (!user) return fail("Sign in first.", 401);
  const body = await request.json().catch(() => null);
  const sub = body?.subscription;
  if (!validEndpoint(sub?.endpoint) || typeof sub?.keys?.p256dh !== "string" || typeof sub?.keys?.auth !== "string") return fail("Bad subscription.");
  const { error } = await admin().from("push_subscriptions").upsert({
    endpoint: sub.endpoint,
    user_id: user.id,
    p256dh: sub.keys.p256dh.slice(0, 200),
    auth: sub.keys.auth.slice(0, 100),
    timezone: typeof body.timezone === "string" ? body.timezone.slice(0, 64) : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });
  if (error) return fail("Could not save this device. Run migration 0014 and check SUPABASE_SERVICE_ROLE_KEY.", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await signedIn(request);
  if (!user) return fail("Sign in first.", 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.endpoint !== "string") return fail("Bad request.");
  await admin().from("push_subscriptions").delete().eq("endpoint", body.endpoint).eq("user_id", user.id);
  return NextResponse.json({ ok: true });
}
