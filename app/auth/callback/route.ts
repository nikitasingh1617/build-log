import { admin, encrypt } from "@/lib/collab";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/supabase/site-url";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}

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
  const code = requestUrl.searchParams.get("code");
  const nextPath = safeNextPath(requestUrl.searchParams.get("next"), siteUrl);

  if (!code) {
    return noStore(NextResponse.redirect(new URL("/?auth=error", siteUrl)));
  }

  const supabase = await createClient();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    console.error("GitHub authentication error:", exchangeError.message);
    return noStore(NextResponse.redirect(new URL("/?auth=error", siteUrl)));
  }

  // The provider token is issued by GitHub, not the Supabase access token.
  // It is used server-side only to inspect the authenticated GitHub account.
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  const providerToken = session?.provider_token;

  if (sessionError || !providerToken) {
    console.error("GitHub provider token was unavailable after OAuth.");
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=verification_unavailable", siteUrl)
    ));
  }

  let twoFactorEnabled = false;
  let githubLogin = "";
  try {
    const githubResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${providerToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });

    if (!githubResponse.ok) {
      throw new Error(`GitHub user API returned ${githubResponse.status}`);
    }

    const githubUser = await githubResponse.json();
    twoFactorEnabled = githubUser.two_factor_authentication === true;
    githubLogin = typeof githubUser.login === "string" ? githubUser.login : "";
    // `repo` is broader than `public_repo` and also grants public-repository
    // write access. Accept either scope, but never persist a read-only token.
    const grantedScopes = new Set(
      (githubResponse.headers.get("x-oauth-scopes") || "")
        .split(",")
        .map((scope) => scope.trim())
        .filter(Boolean),
    );
    const canWritePublicRepos = grantedScopes.has("public_repo") || grantedScopes.has("repo");
    if (canWritePublicRepos && session) {
      try {
        const { error: tokenError } = await admin().from("github_tokens").upsert({ user_id: session.user.id, token_enc: encrypt(providerToken), updated_at: new Date().toISOString() });
        if (tokenError) console.error("Could not store the collaboration token:", tokenError.message);
      } catch (error) {
        console.error("Collaboration token was not saved:", error instanceof Error ? error.message : error);
      }
    } else {
      console.error("GitHub collaboration token was not saved: required public_repo or repo scope was not granted.", {
        grantedScopes: [...grantedScopes],
        hasSession: Boolean(session),
      });
    }
  } catch (error) {
    console.error("Could not verify GitHub 2FA status:", error);
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=verification_unavailable", siteUrl)
    ));
  }

  if (!twoFactorEnabled) {
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=two_factor_disabled", siteUrl)
    ));
  }

  // GitHub handles can be renamed, so refresh the stored one on every sign-in.
  // A failure here is logged and never blocks the sign-in.
  if (githubLogin && session) {
    for (const column of ["username", "github_username"]) {
      const { error } = await supabase.from("profiles").update({ [column]: githubLogin }).eq("id", session.user.id);
      if (error) console.error(`Could not sync GitHub handle to ${column}:`, error.message);
    }
  }

  return noStore(NextResponse.redirect(new URL(nextPath, siteUrl)));
}
