import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { limited, tooMany } from "@/lib/collab";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return noStore({ error: "Please sign in with GitHub again to refresh your repository access." }, 401);
    }

    if (await limited(`repos:${user.id}`, 20, 60)) return tooMany();

    // Use the GitHub identity attached to this live OAuth session instead of
    // relying on profiles.username, which can be stale after a GitHub rename
    // or an incomplete profile update.
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    const providerToken = session?.provider_token;

    if (sessionError || !providerToken) {
      return noStore({
        error: "Your GitHub connection needs to be refreshed. Sign out and sign in with GitHub again, then retry.",
        code: "GITHUB_RECONNECT_REQUIRED",
      }, 401);
    }

    const githubUserResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${providerToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });

    if (!githubUserResponse.ok) {
      console.error("GitHub identity lookup failed:", githubUserResponse.status);
      return noStore({ error: "GitHub could not verify the connected account. Please reconnect GitHub and try again." }, 502);
    }

    const githubUser = await githubUserResponse.json();
    const username = typeof githubUser.login === "string" ? githubUser.login.trim() : "";

    if (!/^[a-zA-Z0-9-]{1,39}$/.test(username)) {
      return noStore({ error: "GitHub returned an invalid account name. Please reconnect GitHub." }, 502);
    }

    // This endpoint lists the current GitHub account's public owned repos.
    // Do not cache it: the picker has an explicit Refresh repositories action.
    const githubResponse = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=updated&per_page=100`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${providerToken}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      }
    );

    if (!githubResponse.ok) {
      console.error("GitHub repository list failed:", githubResponse.status, githubResponse.headers.get("x-github-request-id"));
      return noStore({
        error: githubResponse.status === 403
          ? "GitHub rate-limited this request or restricted the connection. Please wait a moment and retry."
          : "GitHub could not retrieve this account's repositories. Please retry.",
        code: "GITHUB_REPOSITORY_LIST_FAILED",
      }, githubResponse.status === 404 ? 404 : 502);
    }

    const repositories = await githubResponse.json();
    if (!Array.isArray(repositories)) {
      return noStore({ error: "GitHub returned an unexpected repository response. Please retry." }, 502);
    }

    const publicRepositories = repositories
      .filter((repo: any) => repo && repo.private === false && repo.archived !== true)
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
