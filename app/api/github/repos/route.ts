
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { limited, tooMany } from "@/lib/collab";

export async function GET() {
  try {
    const supabase = await createClient();

    // Verify the signed-in student.
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please sign in with GitHub first." },
        { status: 401 }
      );
    }

    if (await limited(`repos:${user.id}`, 20, 60)) return tooMany();

    // Get the GitHub username saved in the student's profile.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .single();

    if (profileError || !profile?.username) {
      return NextResponse.json(
        { error: "GitHub username not found in your profile." },
        { status: 404 }
      );
    }

    const username = profile.username.trim();

    if (!/^[a-zA-Z0-9-]{1,39}$/.test(username)) {
      return NextResponse.json(
        { error: "Invalid GitHub username." },
        { status: 400 }
      );
    }

    // Fetch public repositories only.
    const githubResponse = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=updated&per_page=100`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        next: { revalidate: 300 },
      }
    );

    if (!githubResponse.ok) {
      return NextResponse.json(
        { error: "GitHub could not retrieve your repositories. Please try again." },
        { status: githubResponse.status === 404 ? 404 : 502 }
      );
    }

    const repositories = await githubResponse.json();

    const publicRepositories = repositories
      .filter((repo: any) => !repo.private && !repo.archived)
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
          ? {
              name: repo.license.name,
              spdx_id: repo.license.spdx_id,
            }
          : null,
      }));

    return NextResponse.json({
      username,
      repositories: publicRepositories,
    });
  } catch (error) {
    console.error("GitHub repository fetch error:", error);

    return NextResponse.json(
      { error: "Something went wrong while fetching repositories." },
      { status: 500 }
    );
  }
}
