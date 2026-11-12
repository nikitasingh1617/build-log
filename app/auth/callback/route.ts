import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/site-url";

// Auth routes must never be cached or shared between visitors.
export const dynamic = "force-dynamic";
export const revalidate = 0;

function noStore(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  return res;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const siteUrl = getSiteUrl(request);
  const code = url.searchParams.get("code");

  if (!code) {
    return noStore(NextResponse.redirect(new URL("/?auth=error", siteUrl)));
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("GitHub authentication error:", error.message);

    return noStore(NextResponse.redirect(
      new URL(
        `/?auth=error&reason=${encodeURIComponent(error.message)}`,
        siteUrl
      )
    ));
  }

  // Every login must pass the authenticator-app check before entering the site.
  return noStore(NextResponse.redirect(new URL("/auth/mfa", siteUrl)));
}