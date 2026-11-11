
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();

  const url = new URL(request.url);
  const siteUrl = process.env.SITE_URL || url.origin;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: `${siteUrl}/auth/callback`,
    },
  });

  if (error || !data.url) {
    return NextResponse.redirect(
      new URL("/?auth=error", siteUrl)
    );
  }

  return NextResponse.redirect(data.url);
}
