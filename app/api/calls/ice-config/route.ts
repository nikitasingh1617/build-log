import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "no-store" } });

  const iceServers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  // TURN credentials are generated per signed-in user and expire after one hour.
  // The shared secret stays server-side; no long-lived TURN credential is shipped to the browser.
  const turnUrl = process.env.TURN_URL;
  const turnSecret = process.env.TURN_SHARED_SECRET;
  if (turnUrl && turnSecret) {
    const expires = Math.floor(Date.now() / 1000) + 60 * 60;
    const username = `${expires}:${user.id}`;
    const credential = createHmac("sha1", turnSecret).update(username).digest("base64");
    iceServers.push({ urls: turnUrl, username, credential });
  }

  return NextResponse.json({ iceServers }, { headers: { "Cache-Control": "no-store" } });
}
