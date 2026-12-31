import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import webpush from "web-push";
import { admin } from "@/lib/collab";
import { categoryFor, isQuietNow } from "@/lib/notification-rules";

export const runtime = "nodejs";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// Called by a Supabase Database Webhook on every INSERT into public.notifications.
export async function POST(request: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!secret || !publicKey || !privateKey) return fail("Push is not configured.", 503);
  if (!same(request.headers.get("x-webhook-secret") || "", secret)) return fail("Unauthorized.", 401);

  const id = (await request.json().catch(() => null))?.record?.id;
  if (typeof id !== "string") return fail("Bad request.");
  const db = admin();
  const { data: notice } = await db.from("notifications")
    .select("id,recipient_id,event_type,title,body,href").eq("id", id).maybeSingle();
  if (!notice) return fail("Notification not found.", 404);

  const [{ data: prefs }, { data: subs }] = await Promise.all([
    db.from("notification_preferences").select("enabled_categories,desktop_enabled,call_desktop_enabled,sound_enabled,quiet_start,quiet_end").eq("user_id", notice.recipient_id).maybeSingle(),
    db.from("push_subscriptions").select("endpoint,p256dh,auth,timezone").eq("user_id", notice.recipient_id),
  ]);
  // A saved subscription means this person allowed alerts; saved preferences can still switch them off.
  const isCallAlert = notice.event_type === "call_incoming" || notice.event_type.startsWith("call_");
  if (prefs && (!prefs.desktop_enabled || (isCallAlert && prefs.call_desktop_enabled === false) || prefs.enabled_categories?.[categoryFor(notice.event_type)] === false)) {
    return NextResponse.json({ sent: 0 });
  }

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", publicKey, privateKey);
  const callRoom = notice.event_type === "call_incoming"
    ? notice.href?.match(/[?&]incomingCall=([0-9a-f-]{36})/i)?.[1]
    : null;
  const payload = JSON.stringify({
    id: notice.id,
    tag: callRoom ? `phoenix-call-${callRoom}` : `phoenix-${notice.id}`,
    title: notice.title,
    body: notice.body,
    href: notice.href,
    silent: prefs ? !prefs.sound_enabled : false,
  });

  const results = await Promise.all((subs || []).map(async (sub) => {
    if (prefs && isQuietNow(prefs.quiet_start, prefs.quiet_end, sub.timezone)) return 0;
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 86400, urgency: "high" });
      return 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      else console.error("[push] delivery failed", status || error);
      return 0;
    }
  }));
  return NextResponse.json({ sent: results.reduce<number>((a, b) => a + b, 0) });
}
