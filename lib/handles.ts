import "server-only";
import { admin } from "@/lib/collab";

// Public GitHub lookups. The app credentials raise the hourly limit from 60 to 5,000.
export async function githubUser(path: string): Promise<{ id: number; login: string } | null> {
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = process.env;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (id && secret) headers.Authorization = `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
  try {
    const res = await fetch(`https://api.github.com${path}`, { headers, cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// A person's workspace branch is chosen once, so renaming never strands their commits.
export async function branchFor(userId: string, username: string): Promise<string> {
  const db = admin();
  const branch = `pin/${username.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
  const { data: row, error } = await db.from("member_checks").select("branch").eq("user_id", userId).maybeSingle();
  if (error || !row) return branch;
  if (row.branch) return row.branch;
  const save = (value: string) => db.from("member_checks").update({ branch: value }).eq("user_id", userId).is("branch", null);
  const { error: taken } = await save(branch);
  if (!taken) return branch;
  // Someone who held this username earlier already owns that branch.
  const unique = `${branch}-${userId.slice(0, 5)}`;
  await save(unique);
  return unique;
}

// Brings the stored username in line with GitHub. Returns the current one, or null if unknown.
export async function syncHandle(userId: string, depth = 0): Promise<string | null> {
  const db = admin();
  const { data: profile } = await db.from("profiles").select("username").eq("id", userId).maybeSingle();
  if (!profile) return null;
  const old: string = profile.username;
  const { data: githubId } = await db.rpc("github_id_of", { p_user: userId });
  if (!githubId) return old;
  const login = (await githubUser(`/user/${encodeURIComponent(githubId)}`))?.login;
  if (!login || login === old) return old;

  // Someone else may still be stored under this name because they renamed away from it.
  const { data: holder } = await db.from("profiles").select("id").eq("username", login).neq("id", userId).maybeSingle();
  if (holder && depth < 2) await syncHandle(holder.id, depth + 1);

  await branchFor(userId, old);
  const { error } = await db.from("profiles").update({ username: login }).eq("id", userId);
  if (error) {
    console.error("Could not update the GitHub username:", error.message);
    return old;
  }
  const { error: ghError } = await db.from("profiles").update({ github_username: login }).eq("id", userId);
  if (ghError) console.error("Could not update github_username:", ghError.message);
  await db.from("previous_handles").upsert({ handle: old.toLowerCase(), user_id: userId });

  // Point their published projects at the renamed repositories.
  const { data: projects } = await db.from("projects").select("id, github_repo_url").eq("author_id", userId);
  const prefix = `github.com/${old}/`.toLowerCase();
  for (const project of projects || []) {
    const url: string = project.github_repo_url || "";
    const at = url.toLowerCase().indexOf(prefix);
    if (at < 0) continue;
    await db.from("projects").update({ github_repo_url: `${url.slice(0, at)}github.com/${login}/${url.slice(at + prefix.length)}` }).eq("id", project.id);
  }
  return login;
}
