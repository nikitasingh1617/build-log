import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/site-url";

export async function GET(request: Request) {
  const siteUrl = getSiteUrl(request);
  const supabase = await createClient();

  // Already signed in? Don't start another OAuth round trip.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    return NextResponse.redirect(new URL("/", siteUrl));
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: `${siteUrl}/auth/callback`,
    },
  });

  if (error || !data.url) {
    return NextResponse.redirect(new URL("/?auth=error", siteUrl));
  }

  return NextResponse.redirect(data.url);
}