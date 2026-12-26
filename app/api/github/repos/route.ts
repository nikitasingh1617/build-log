import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { limited, tooMany } from "@/lib/collab";
import { syncHandle } from "@/lib/handles";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

function validGitHubLogin(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9-]{1,39}$/.test(value.trim());
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return noStore({ error: "Please sign in with your GitHub account first." }, 401);
    }

    if (await limited(`repos:${user.id}`, 20, 60)) return tooMany();

    const current = await syncHandle(user.id).catch(() => null);

    // Public repository discovery does not require a GitHub OAuth access token.
    // Resolve the GitHub login belonging to THIS Phoenix user, then query only
    // repositories owned by that login. Never use a shared/admin GitHub token.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Could not read GitHub username from profile:", profileError.message);
    }

    const metadata = user.user_metadata || {};
    const identityLogin = user.identities
      ?.find((identity) => identity.provider === "github")
      ?.identity_data?.user_name;
    const candidates = [
      current,
      profile?.username,
      metadata.user_name,
      metadata.preferred_username,
      metadata.login,
      identityLogin,
    ];
    const username = candidates.find(validGitHubLogin)?.trim();

    if (!username) {
      return noStore({
        error: "We couldn't find your GitHub username. Please sign out of Phoenix and sign in again with your GitHub account.",
        code: "GITHUB_USERNAME_NOT_FOUND",
      }, 404);
    }

    // This is the public, owner-only endpoint. No provider token is needed,
    // so users with ordinary read:user GitHub sign-in can list their own public repos.
    const githubResponse = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=updated&per_page=100`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      }
    );

    if (!githubResponse.ok) {
      console.error(
        "GitHub public repository list failed:",
        githubResponse.status,
        githubResponse.headers.get("x-github-request-id")
      );
      return noStore({
        error: githubResponse.status === 404
          ? "That GitHub account could not be found. Please sign in with the correct GitHub account."
          : githubResponse.status === 403
            ? "GitHub is temporarily rate-limiting repository requests. Please wait and retry."
            : "GitHub could not retrieve your public repositories. Please retry.",
        code: "GITHUB_REPOSITORY_LIST_FAILED",
      }, githubResponse.status === 404 ? 404 : 502);
    }

    const repositories = await githubResponse.json();
    if (!Array.isArray(repositories)) {
      return noStore({ error: "GitHub returned an unexpected repository response. Please retry." }, 502);
    }

    const publicRepositories = repositories
      .filter((repo: any) => repo && repo.owner?.login?.toLowerCase() === username.toLowerCase() && repo.private === false && repo.archived !== true)
      .map((repo: any) => ({
        id: repo.id,
        name: repo.name,
        full_name: repo.full_name,
        description: repo.description,
        url: repo.html_url,
        language: repo.language,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        updated_at: repo.updated_at,
        default_branch: repo.default_branch,
        homepage: repo.homepage,
        license: repo.license
          ? { name: repo.license.name, spdx_id: repo.license.spdx_id }
          : null,
      }));

    return noStore({ username, repositories: publicRepositories });
  } catch (error) {
    console.error("GitHub repository fetch error:", error);
    return noStore({ error: "Something went wrong while fetching repositories. Please retry." }, 500);
  }
}
