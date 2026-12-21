import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clientIp, limited } from "@/lib/collab";
import { getSiteUrl } from "@/lib/supabase/site-url";

function safeNextPath(value: string | null, siteUrl: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const target = new URL(value, siteUrl);
    if (target.origin !== siteUrl) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);

const siteUrl =
  requestUrl.hostname === "localhost" ||
  requestUrl.hostname === "127.0.0.1"
    ? requestUrl.origin
    : new URL(getSiteUrl(request)).origin;
  
  const nextPath = safeNextPath(requestUrl.searchParams.get("next"), siteUrl);
  if (await limited(`login:${clientIp(request)}`, 20, 60)) return NextResponse.redirect(new URL("/?auth=error", siteUrl));
  const supabase = await createClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) console.error("Could not check current Supabase user:", userError.message);

  if (user) {
    // Require a fresh GitHub authentication so the callback can check the
    // provider token and GitHub 2FA status instead of trusting an old session.
    await supabase.auth.signOut({ scope: "local" });
  }

  const callbackUrl = new URL("/auth/callback", siteUrl);
  callbackUrl.searchParams.set("next", nextPath);
  const collaborationRequested = requestUrl.searchParams.get("collab") === "1";
  if (collaborationRequested) callbackUrl.searchParams.set("collab", "1");

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: callbackUrl.toString(),
      // Only owners enabling collaboration are asked for write access to public repositories.
      scopes: collaborationRequested ? "read:user public_repo" : "read:user",
    },
  });

  if (error || !data.url) {
    console.error("GitHub OAuth start failed:", error?.message);
    return NextResponse.redirect(new URL("/?auth=error", siteUrl));
  }

  return NextResponse.redirect(data.url);
}
