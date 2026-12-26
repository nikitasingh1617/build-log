import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { branchFor } from "@/lib/handles";
import { admin, githubTokenForUser, gh, limited, repoOf, verified } from "@/lib/collab";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("Bad origin.", 403);
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user) return fail("Sign in first.", 401);
  if (!(await verified(user.id))) return fail("Sign in again with GitHub two-factor authentication enabled.", 403);
  if (await limited(`terminal-session:${user.id}`, 5, 60)) return fail("Too many terminal sessions. Wait a minute and try again.", 429);

  const body = await request.json().catch(() => null) as { projectId?: string } | null;
  if (!body?.projectId || typeof body.projectId !== "string") return fail("A project is required.");
  const gateway = process.env.TERMINAL_GATEWAY_URL;
  const secret = process.env.TERMINAL_GATEWAY_SECRET;
  if (!gateway || !secret) return fail("The isolated terminal service has not been configured yet. No shell commands are executed on the application server.", 503);

  const db = admin();
  const { data: project } = await db.from("projects").select("id, author_id, github_repo_url, sharing_mode, collab_status").eq("id", body.projectId).maybeSingle();
  const repo = repoOf(project?.github_repo_url);
  if (!project || !repo || (project.sharing_mode !== "open_source" && project.collab_status !== "open")) return fail("This project is not open for collaboration.", 404);
  const owner = project.author_id === user.id;
  if (!owner) {
    const { data: approved } = await db.from("collab_requests").select("id").eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
    if (!approved) return fail("The owner must approve your collaboration request first.", 403);
  }

  const credential = await githubTokenForUser(project.author_id);
  const githubToken = credential.token;
  if (!githubToken) return fail("The project owner's GitHub connection is unavailable or expired. Ask them to reconnect if Phoenix cannot renew it.", 401);
  const repoResponse = await gh(githubToken, `/repos/${repo.owner}/${repo.repo}`);
  if (!repoResponse.ok) return fail("Could not verify the GitHub repository.", 502);
  const repoInfo = await repoResponse.json() as { private?: boolean; default_branch?: string; license?: { spdx_id?: string } | null };
  if (repoInfo.private || (!repoInfo.license && project.sharing_mode === "open_source" && project.collab_status !== "open")) return fail("The repository must be public, and open-source projects must have a license.", 403);
  const { data: profile } = await db.from("profiles").select("username").eq("id", user.id).maybeSingle();
  const login = profile?.username || "contributor";
  const branch = await branchFor(user.id, login);

  let response: Response;
  try {
    response = await fetch(`${gateway.replace(/\/$/, "")}/v1/sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        projectId: project.id,
        userId: user.id,
        repository: { owner: repo.owner, name: repo.repo, cloneUrl: `https://github.com/${repo.owner}/${repo.repo}.git` },
        branch,
        baseBranch: repoInfo.default_branch || "main",
        limits: { cpu: 2, memoryMb: 2048, diskMb: 4096, idleTimeoutSeconds: 1800, maxLifetimeSeconds: 3600 },
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch { return fail("The isolated terminal service could not be reached.", 502); }
  if (!response.ok) return fail("The isolated terminal service refused to create a workspace.", 502);
  const session = await response.json().catch(() => null) as { websocketUrl?: string; ticket?: string; expiresAt?: string } | null;
  if (!session?.websocketUrl || !session.ticket) return fail("The terminal service returned an invalid session.", 502);
  try {
    const ws = new URL(session.websocketUrl);
    const configured = new URL(gateway);
    if (ws.protocol !== "wss:" || ws.hostname !== configured.hostname || ws.username || ws.password) return fail("The terminal service returned an unsafe connection URL.", 502);
  } catch { return fail("The terminal service returned an invalid connection URL.", 502); }
  return NextResponse.json({ websocketUrl: session.websocketUrl, ticket: session.ticket, expiresAt: session.expiresAt || null }, { headers: { "Cache-Control": "no-store" } });
}
