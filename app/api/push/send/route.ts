import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// Called by a Supabase Database Webhook on every INSERT into public.notifications.
export async function POST(request: Request) {
  // Phoenix uses a single in-app ringing surface for incoming calls.
  // Desktop/browser push is intentionally disabled to prevent duplicate alerts.
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  if (!secret) return fail("Push is disabled.", 503);
  if (!same(request.headers.get("x-webhook-secret") || "", secret)) return fail("Unauthorized.", 401);
  return NextResponse.json({ sent: 0, disabled: true });
}
