import { admin, decrypt, encrypt } from "@/lib/collab";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { syncHandle } from "@/lib/handles";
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
  const collaborationRequested = requestUrl.searchParams.get("collab") === "1";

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
  const providerRefreshToken = session?.provider_refresh_token || null;
  // GitHub expiring user tokens are valid for 8 hours. Supabase session.expires_at is NOT the GitHub token expiry.
  const providerExpiresAt = providerRefreshToken ? new Date(Date.now() + 7 * 60 * 60 * 1000 + 50 * 60 * 1000).toISOString() : null;

  if (sessionError || !providerToken) {
    console.error("GitHub provider token was unavailable after OAuth.");
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=verification_unavailable", siteUrl)
    ));
  }

  let twoFactorEnabled = false;
  let githubLogin = "";
  let grantedScopes = new Set<string>();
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
    grantedScopes = new Set(
      (githubResponse.headers.get("x-oauth-scopes") || "")
        .split(",").map((scope) => scope.trim()).filter(Boolean),
    );
  } catch (error) {
    console.error("Could not verify GitHub account:", error);
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=verification_unavailable", siteUrl)
    ));
  }

  // 2FA is required to join. People who already passed are not checked again.
  const { data: member, error: memberError } = await admin()
    .from("member_checks").select("user_id").eq("user_id", session.user.id).maybeSingle();

  if (!member && !twoFactorEnabled) {
    await supabase.auth.signOut({ scope: "local" });
    return noStore(NextResponse.redirect(
      new URL("/auth/mfa?reason=two_factor_disabled", siteUrl)
    ));
  }

  if (!member) {
    const { error } = await admin().from("member_checks").upsert({ user_id: session.user.id }, { onConflict: "user_id", ignoreDuplicates: true });
    // A missing table only means migration 0016 has not been run yet.
    if (error && memberError?.code !== "PGRST205" && memberError?.code !== "42P01") {
      console.error("Could not record the 2FA check:", error.message);
      await supabase.auth.signOut({ scope: "local" });
      return noStore(NextResponse.redirect(new URL("/auth/mfa?reason=verification_unavailable", siteUrl)));
    }
  }

  // Save collaboration credentials only after account and MFA verification.
  // Never report a successful reconnect if scope or persistence checks fail.
  const canWritePublicRepos = grantedScopes.has("public_repo") || grantedScopes.has("repo");
  let collaborationSaveFailed = false;
  if (collaborationRequested && canWritePublicRepos && session) {
    try {
      const encrypted = encrypt(providerToken);
      const { error: tokenError } = await admin().from("github_tokens").upsert({
        user_id: session.user.id,
        token_enc: encrypted,
        refresh_token_enc: providerRefreshToken ? encrypt(providerRefreshToken) : null,
        expires_at: providerExpiresAt,
        github_login: githubLogin,
        updated_at: new Date().toISOString(),
      });
      if (tokenError) {
        collaborationSaveFailed = true;
        console.error("Could not store the collaboration token:", tokenError.message);
      } else {
        const { data: saved, error: readError } = await admin()
          .from("github_tokens").select("token_enc, refresh_token_enc, expires_at, github_login").eq("user_id", session.user.id).maybeSingle();
        if (readError || !saved?.token_enc) {
          collaborationSaveFailed = true;
          console.error("Could not verify the saved collaboration token:", readError?.message || "No token row returned.");
        } else {
          try {
            const roundTrip = decrypt(saved.token_enc);
            if (roundTrip !== providerToken) throw new Error("Stored token did not match the authenticated token.");
            if (providerRefreshToken && (!saved.refresh_token_enc || decrypt(saved.refresh_token_enc) !== providerRefreshToken)) {
              throw new Error("Stored refresh token did not match the authenticated token.");
            }
            if (saved.github_login && saved.github_login.toLowerCase() !== githubLogin.toLowerCase()) {
              throw new Error("Stored GitHub account did not match the authenticated account.");
            }
          } catch (error) {
            collaborationSaveFailed = true;
            console.error("Saved collaboration token failed its verification:", error instanceof Error ? error.message : error);
          }
        }
      }
    } catch (error) {
      collaborationSaveFailed = true;
      console.error("Collaboration token persistence failed:", error instanceof Error ? error.message : error);
    }
  }

  // GitHub usernames can be renamed. A failure here never blocks the sign-in.
  if (session) await syncHandle(session.user.id).catch((error) => console.error("Could not sync GitHub handle:", error));

  const destination = new URL(nextPath, siteUrl);
  if (collaborationRequested) {
    if (!canWritePublicRepos) destination.searchParams.set("github_collab", "missing_scope");
    else if (collaborationSaveFailed) destination.searchParams.set("github_collab", "save_failed");
    else destination.searchParams.set("github_collab", "verified");
  }
  return noStore(NextResponse.redirect(destination));
}
