import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { branchFor } from "@/lib/handles";
import { admin, decrypt, gh, githubTokenForUser, limited, repoOf, tooMany, verified } from "@/lib/collab";

type Body = { action?: string; projectId?: string; requestId?: string; approve?: boolean; changeId?: string; reviewId?: string; path?: string; content?: string; message?: string; title?: string; changes?: { path?: unknown; content?: unknown }[] };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const safePath = (p = "") => {
  const clean = p.replace(/^\/+|\/+$/g, "");
  // Workflow files can run code with repository secrets, so they are never editable here.
  return p.length > 300 || (clean !== "" && clean.split("/").some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) || /^\.github(\/|$)/i.test(clean) ? null : clean;
};

// A push from VS Code reaches the contributor's fork, and its pull request is opened on GitHub.
// Record those from approved collaborators so they show up in the Review Center.
async function recordForkPulls(db: ReturnType<typeof admin>, token: string, base: string, projectId: string, repositoryId: number) {
  const { data: approved } = await db.from("collab_requests").select("requester_id").eq("project_id", projectId).eq("status", "approved");
  if (!approved?.length) return;
  const { data: people } = await db.from("profiles").select("id, username").in("id", approved.map((a: { requester_id: string }) => a.requester_id));
  const byLogin = new Map((people || []).map((p: { id: string; username: string }) => [p.username.toLowerCase(), p.id]));
  const response = await gh(token, `${base}/pulls?state=open&per_page=100`);
  if (!response.ok) return;
  for (const pull of await response.json()) {
    const authorId = byLogin.get(String(pull.user?.login || "").toLowerCase());
    const fork = pull.head?.repo;
    if (!authorId || !fork || fork.id === repositoryId || !String(pull.head.ref).startsWith("phoenix/")) continue;
    const { data: known } = await db.from("contribution_reviews").select("id").eq("project_id", projectId)
      .eq("pr_number", pull.number).eq("submitted_head_sha", pull.head.sha).eq("original_base_sha", pull.base.sha).limit(1);
    if (known?.length) continue;
    const { data: change, error } = await db.from("change_requests").insert({ project_id: projectId, author_id: authorId, branch: `${fork.owner.login}:${pull.head.ref}`, title: String(pull.title).slice(0, 120), pr_number: pull.number, pr_url: pull.html_url }).select("id").single();
    if (error || !change) continue;
    const snapshot = { repository_id: repositoryId, pr_number: pull.number, target_branch: pull.base.ref, original_base_sha: pull.base.sha };
    const { data: review, error: reviewError } = await db.from("contribution_reviews").insert({ ...snapshot, change_request_id: change.id, project_id: projectId, author_id: authorId, submitted_head_sha: pull.head.sha }).select("id").single();
    if (reviewError || !review) {
      await db.from("change_requests").delete().eq("id", change.id);
      continue;
    }
    await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "submitted", actor_id: authorId, payload: { ...snapshot, head_sha: pull.head.sha, source: "github" } });
    await db.from("change_requests").update({ status: "superseded" }).eq("project_id", projectId).eq("pr_number", pull.number).eq("status", "open").neq("id", change.id);
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("Bad origin.", 403);
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body?.projectId || !body.action) return fail("Bad request.");
  if ([body.path, body.message, body.title, body.content].some((v) => v != null && typeof v !== "string")) return fail("Bad request.");
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user) return fail("Sign in first.", 401);
  if (!(await verified(user.id))) return fail("Sign in again with GitHub two-factor authentication enabled.", 403);

  const writing = ["commit", "commit_many", "delete", "request_merge", "respond", "merge", "decline", "approve_review", "reject_review", "merge_review", "prepare_vscode", "prepare_contributor_workspace", "request", "revoke", "leave"].includes(body.action);
  if (await limited(`collab:${user.id}`, 60, 60) || (writing && await limited(`collabw:${user.id}`, 15, 60))) return tooMany();
  const db = admin();
  const { data: project } = await db.from("projects").select("id, author_id, github_repo_url, sharing_mode, collab_status").eq("id", body.projectId).maybeSingle();
  const repo = repoOf(project?.github_repo_url);
  if (!project || !repo) return fail("The project or its GitHub repository could not be found.", 404);
  const isOwner = project.author_id === user.id;

  // Status checks must run before the collaboration gate so contributors see
  // the actual reason access is unavailable instead of a generic re-enable message.
  if (body.action === "status") {
    if (project.sharing_mode !== "open_source" && project.collab_status !== "open") {
      return NextResponse.json({ ready: false, reason: "collaboration_closed", error: "The owner has marked this project as not currently accepting collaborators." });
    }
    const credential = await githubTokenForUser(project.author_id);
    const ownerToken = credential.token;
    if (!ownerToken) {
      const messages: Record<string, string> = {
        missing: "The owner's GitHub connection is not saved. Reconnect GitHub with public repository write access.",
        unreadable: "Phoenix cannot decrypt the saved GitHub connection. Check that COLLAB_TOKEN_KEY is unchanged in Vercel; do not generate a new key.",
        expired_no_refresh: "The GitHub access token expired and no refresh token was stored. Reconnect GitHub once; Phoenix will store the refresh credential for future renewals.",
        refresh_not_configured: "The GitHub token expired, but GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET is missing from the Vercel environment.",
        refresh_rejected: "GitHub rejected the saved refresh token. Reconnect GitHub once to issue a new credential.",
        refresh_save_failed: "GitHub renewed the token, but Phoenix could not save it. Check the Supabase migration and server logs before reconnecting.",
        refresh_network: "Phoenix could not reach GitHub to renew the token. Please retry shortly.",
        storage: "Phoenix could not read the saved GitHub connection from Supabase.",
      };
      return NextResponse.json({ ready: false, reason: credential.reason || "missing", error: messages[credential.reason || "missing"] || "The GitHub connection is unavailable." });
    }
    // Verify the token itself first, then confirm the write scope required by Phoenix.
    // A successful repository GET alone does not prove that the token can create branches/PRs.
    const identity = await gh(ownerToken, "/user");
    if (identity.status === 401) return NextResponse.json({
      ready: false, reason: "reauthorize",
      error: "GitHub rejected the saved token (401 Unauthorized). The token is no longer valid for this GitHub account. Phoenix has not deleted your contributor approvals or review history. Reconnect once; if this repeats, inspect the Vercel deployment logs for the callback verification result.",
    });
    if (!identity.ok) {
      const info = await identity.json().catch(() => ({}));
      const message = typeof info.message === "string" ? info.message : "GitHub could not verify the connected account.";
      return NextResponse.json({ ready: false, reason: "identity_check", error: `GitHub account verification failed (HTTP ${identity.status}): ${message}` });
    }
    const githubUser = await identity.json();
    const githubLogin = typeof githubUser.login === "string" ? githubUser.login : "connected account";
    const scopes = new Set((identity.headers.get("x-oauth-scopes") || "").split(",").map((v) => v.trim()).filter(Boolean));
    if (!scopes.has("public_repo") && !scopes.has("repo")) {
      return NextResponse.json({
        ready: false, reason: "missing_scope",
        error: `GitHub account @${githubLogin} is connected, but its saved token does not include public repository write permission. Reconnect using the Phoenix collaboration button and approve the public_repo permission.`,
      });
    }
    const check = await gh(ownerToken, `/repos/${repo.owner}/${repo.repo}`);
    if (check.ok) return NextResponse.json({ ready: true, reason: "ready", githubLogin });
    const detail = await check.json().catch(() => ({}));
    const message = typeof detail.message === "string" ? detail.message : "GitHub could not verify repository access.";
    if (check.status === 401) return NextResponse.json({ ready: false, reason: "reauthorize", error: "GitHub accepted the account check but rejected repository authorization (401). Check whether the repository authorization was revoked in GitHub settings." });
    if (check.status === 403) {
      const remaining = check.headers.get("x-ratelimit-remaining");
      const reset = check.headers.get("x-ratelimit-reset");
      const rateLimit = remaining === "0" ? ` GitHub API rate limit is exhausted${reset ? ` until ${new Date(Number(reset) * 1000).toLocaleTimeString()}` : ""}.` : "";
      return NextResponse.json({ ready: false, reason: "permission", error: `GitHub account @${githubLogin} is valid and has write scope, but cannot access this repository (403). ${message}${rateLimit}` });
    }
    if (check.status === 404) return NextResponse.json({ ready: false, reason: "repository", error: `GitHub account @${githubLogin} cannot see ${repo.owner}/${repo.repo}. Confirm that the repository URL is correct and that this account still has access.` });
    return NextResponse.json({ ready: false, reason: "github", error: `GitHub repository check failed (HTTP ${check.status}): ${message}` });
  }

  // Owner approval is an application/database action. It must not depend on
  // GitHub OAuth being configured; otherwise the owner can be locked out of
  // approving the very request needed to start collaboration.
  if (body.action === "respond") {
    if (!isOwner) return fail("Only the owner can do that.", 403);
    if (!body.requestId || typeof body.approve !== "boolean") return fail("A request and approval decision are required.");

    // First inspect the exact row so we can distinguish a stale/mismatched
    // request from a request that has already been handled.
    const { data: existing, error: lookupError } = await db
      .from("collab_requests")
      .select("id, project_id, status")
      .eq("id", body.requestId)
      .maybeSingle();
    if (lookupError) {
      console.error("Collaboration request lookup failed:", lookupError.message);
      return fail("Could not look up the collaboration request. Check the server Supabase configuration.", 500);
    }
    if (!existing) return fail("This request ID is not present in the Supabase database used by the server. Refresh the project and submit a new request.", 404);
    if (existing.project_id !== project.id) return fail("This request belongs to a different project. Refresh the page and try again.", 409);
    if (existing.status !== "pending") return fail(`This request is already ${existing.status}. Refresh the page to see its current status.`, 409);

    const { data: updated, error: updateError } = await db
      .from("collab_requests")
      .update({ status: body.approve ? "approved" : "declined" })
      .eq("id", body.requestId)
      .eq("project_id", project.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) {
      console.error("Collaboration request update failed:", updateError.message);
      return fail("Supabase found the request but could not update it. Check the server logs for the database error.", 500);
    }
    if (!updated) return fail("The request changed while you were approving it. Refresh the page and try again.", 409);
    return NextResponse.json({ ok: true });
  }


  if (body.action === "revoke") {
    if (!isOwner) return fail("Only the owner can do that.", 403);
    if (!body.requestId) return fail("Choose a collaborator.");
    const { data, error } = await db.from("collab_requests").update({ status: "revoked" })
      .eq("id", body.requestId).eq("project_id", project.id).eq("status", "approved").select("id");
    if (error) return fail("Could not remove access. Run migration 0017 and try again.", 500);
    if (!data?.length) return fail("That person no longer has access. Refresh the page.", 409);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "leave") {
    const { data, error } = await db.from("collab_requests").update({ status: "left" })
      .eq("project_id", project.id).eq("requester_id", user.id).in("status", ["pending", "approved"]).select("id");
    if (error) return fail("Could not leave. Run migration 0017 and try again.", 500);
    if (!data?.length) return fail("You have no active request on this project.", 409);
    return NextResponse.json({ ok: true });
  }

  // Everything else by a non-owner needs the project to still be accepting work.
  if (!isOwner && project.sharing_mode !== "open_source" && project.collab_status !== "open") return fail("This project is not currently accepting new collaboration work.", 404);

  // First request, or asking again after being declined, removed or leaving.
  if (body.action === "request") {
    if (isOwner) return fail("You own this project.", 400);
    if (await limited(`request:${user.id}`, 10, 3600)) return tooMany();
    const message = (body.message || "").trim().slice(0, 500) || null;
    const { data: existing } = await db.from("collab_requests").select("id, status").eq("project_id", project.id).eq("requester_id", user.id).maybeSingle();
    if (existing && (existing.status === "pending" || existing.status === "approved")) return fail(`Your request is already ${existing.status}.`, 409);
    const { error } = existing
      ? await db.from("collab_requests").update({ status: "pending", message }).eq("id", existing.id)
      : await db.from("collab_requests").insert({ project_id: project.id, requester_id: user.id, message });
    if (error) return fail("Could not send your request. Please try again.", 500);
    return NextResponse.json({ ok: true });
  }

  // Contributor-owned fork preparation. This branch intentionally runs BEFORE
  // loading the project owner's token: contributors must never use it.
  if (body.action === "prepare_contributor_workspace") {
    if (isOwner) return fail("Project owners should use their own repository workspace.", 400);
    const { data: approved } = await db.from("collab_requests").select("id")
      .eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
    if (!approved) return fail("The project owner must approve your contribution request first.", 403);
    const contributorCredential = await githubTokenForUser(user.id);
    const contributorToken = contributorCredential.token;
    if (!contributorToken) return fail("Your GitHub connection is unavailable or expired. Reconnect your own GitHub account with public repository access before preparing VS Code.", 401);

    const upstreamPath = `/repos/${repo.owner}/${repo.repo}`;
    const upstreamResponse = await gh(contributorToken, upstreamPath);
    if (!upstreamResponse.ok) return fail("Your GitHub account could not read the project repository. Check that it is public and reconnect GitHub.", 403);
    const upstream = await upstreamResponse.json();
    const targetBranch = String(upstream.default_branch || "main");
    const ownerLogin = String((await gh(contributorToken, "/user")).ok
      ? ((await (await gh(contributorToken, "/user")).json()).login || "")
      : "");
    if (!ownerLogin) return fail("Could not verify your GitHub identity. Reconnect GitHub and try again.", 401);

    // Create or identify the fork under the authenticated contributor account.
    let forkResponse = await gh(contributorToken, `/repos/${ownerLogin}/${repo.repo}`);
    if (!forkResponse.ok) {
      const createFork = await gh(contributorToken, `${upstreamPath}/forks`, { method: "POST", body: JSON.stringify({ default_branch_only: false }) });
      if (!createFork.ok && createFork.status !== 202) {
        const info = await createFork.json().catch(() => ({}));
        return fail(`GitHub could not create your fork: ${info.message || "permission denied"}`, createFork.status === 403 ? 403 : 502);
      }
      // GitHub provisions forks asynchronously; poll only the expected fork path.
      for (let attempt = 0; attempt < 8; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        forkResponse = await gh(contributorToken, `/repos/${ownerLogin}/${repo.repo}`);
        if (forkResponse.ok) break;
      }
    }
    if (!forkResponse.ok) return fail("GitHub is still preparing your fork. Wait a moment and try again.", 503);
    const fork = await forkResponse.json();
    if (!fork.fork || !fork.parent || fork.parent.full_name?.toLowerCase() !== `${repo.owner}/${repo.repo}`.toLowerCase()) {
      return fail("The repository with this name is not a verified fork of the project. No workspace was prepared.", 409);
    }
    const { data: profile } = await db.from("profiles").select("username, display_name, full_name").eq("id", user.id).maybeSingle();
    const safeLogin = String(profile?.username || ownerLogin).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 48) || "contributor";
    const branch = (await branchFor(user.id, safeLogin)).replace(/^pin\//, "phoenix/");
    const branchPath = `/repos/${ownerLogin}/${repo.repo}/git/ref/heads/${branch.split("/").map(encodeURIComponent).join("/")}`;
    const existingBranch = await gh(contributorToken, branchPath);
    if (!existingBranch.ok && existingBranch.status !== 404) return fail("Could not inspect your fork branch on GitHub.", 502);
    if (existingBranch.status === 404) {
      const sourceRef = await gh(contributorToken, `${upstreamPath}/git/ref/heads/${encodeURIComponent(targetBranch)}`);
      if (!sourceRef.ok) return fail("Could not read the project's target branch.", 502);
      const source = await sourceRef.json();
      const created = await gh(contributorToken, `/repos/${ownerLogin}/${repo.repo}/git/refs`, {
        method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: source.object?.sha })
      });
      if (!created.ok && created.status !== 422) {
        const info = await created.json().catch(() => ({}));
        return fail(`Could not create your contribution branch: ${info.message || "GitHub rejected the request."}`, 502);
      }
    }
    const repoUrl = `https://github.com/${ownerLogin}/${repo.repo}.git`;
    const upstreamUrl = `https://github.com/${repo.owner}/${repo.repo}.git`;
    const helperUrl = `phoenix://setup/?repo=${encodeURIComponent(repoUrl)}&upstream=${encodeURIComponent(upstreamUrl)}&branch=${encodeURIComponent(branch)}&target=${encodeURIComponent(targetBranch)}`;
    return NextResponse.json({
      ok: true, repoUrl, upstreamUrl, repoName: repo.repo, branch, targetBranch,
      forkOwner: ownerLogin, helperUrl, displayName: profile?.display_name || profile?.full_name || ownerLogin
    });
  }

  const ownerCredential = await githubTokenForUser(project.author_id);
  const token = ownerCredential.token;
  if (!token) return fail("The owner's GitHub connection is unavailable or expired. Ask them to reconnect if Phoenix cannot renew it.", 401);
  const base = `/repos/${repo.owner}/${repo.repo}`;
  const repoResponse = await gh(token, base);
  if (!repoResponse.ok) {
    const githubError = await repoResponse.json().catch(() => ({}));
    const detail = typeof githubError.message === "string" ? githubError.message : "GitHub did not provide an explanation.";
    console.error("GitHub repository access failed:", { status: repoResponse.status, repo: `${repo.owner}/${repo.repo}`, detail });
    if (repoResponse.status === 404) return fail("GitHub could not find this repository for the owner's connected account. Confirm the repository URL and that the owner still has access.", 404);
    if (repoResponse.status === 401) return fail("The owner's saved GitHub authorization has expired or been revoked. The owner must reconnect GitHub.", 401);
    if (repoResponse.status === 403) return fail(`GitHub denied access to this public repository (403). The owner's connected GitHub account may lack repository access, or GitHub may have applied a rate limit. Details: ${detail}`, 403);
    return fail(`GitHub could not access this repository (HTTP ${repoResponse.status}). Details: ${detail}`, 502);
  }
  const repoInfo = await repoResponse.json();
  // Open source projects need a license; projects open to collaborators only need a public repository.
  if (repoInfo.private || (!isOwner && !repoInfo.license && project.sharing_mode === "open_source" && project.collab_status !== "open")) return fail("Only public repositories, with a license for open source projects, can be edited here.", 403);

  // Review Center reads are owner-only. The event log is authoritative; change_requests
  // remains the compatibility record used by the existing collaboration workflow.
  if (["review_list", "review_detail", "approve_review", "reject_review", "merge_review"].includes(body.action)) {
    if (!isOwner) return fail("Only the project owner can review contributions.", 403);
    if (body.action === "review_list") {
      await recordForkPulls(db, token!, base, project.id, repoInfo.id).catch((e) => console.error("Could not import pull requests:", e));
      const { data: reviews, error } = await db.from("contribution_reviews").select("*").eq("project_id", project.id).order("created_at", { ascending: false });
      if (error) return fail("Review history is not available yet. Apply migration 0009 first.", 503);
      const ids = (reviews || []).map((r: { id: string }) => r.id);
      const { data: events } = ids.length ? await db.from("contribution_review_events").select("*").in("review_id", ids).order("created_at", { ascending: true }).order("id", { ascending: true }) : { data: [] };
      const { data: changes } = await db.from("change_requests").select("id, title, pr_url, status").eq("project_id", project.id);
      const changeMap = new Map((changes || []).map((c: { id: string; title: string; pr_url: string; status: string }) => [c.id, c]));
      const eventMap = new Map<string, typeof events>();
      for (const event of events || []) eventMap.set(event.review_id, [...(eventMap.get(event.review_id) || []), event]);

      // GitHub is authoritative for live pull-request state. Phoenix events remain
      // the immutable audit trail for approvals/rejections and merge actions.
      const current = (reviews || []).filter((r: { change_request_id: string }) => changeMap.get(r.change_request_id)?.status !== "superseded");
      const liveReviews = await Promise.all(current.map(async (r: { id: string; change_request_id: string; pr_number: number; target_branch: string }) => {
        const liveResponse = await gh(token!, `${base}/pulls/${r.pr_number}`);
        if (!liveResponse.ok) {
          return { ...r, change: changeMap.get(r.change_request_id) || null, events: eventMap.get(r.id) || [], live: { available: false, state: "unknown", merged: false, mergeable: null, mergeable_state: "unknown", error: `GitHub status unavailable (HTTP ${liveResponse.status})` } };
        }
        const pull = await liveResponse.json();
        if (pull.merged === true) {
          const prior = eventMap.get(r.id) || [];
          if (!prior.some((e: { event_type: string }) => e.event_type === "merged")) {
            const { data: event } = await db.from("contribution_review_events").insert({
              review_id: r.id, event_type: "merged", actor_id: user.id,
              payload: { source: "github_reconciliation", repository_id: repoInfo.id, pr_number: r.pr_number, head_sha: pull.head?.sha || null, merged_sha: pull.merge_commit_sha || null, merged_at: pull.merged_at || new Date().toISOString() }
            }).select("*").maybeSingle();
            if (event) prior.push(event);
          }
          eventMap.set(r.id, prior);
          await db.from("change_requests").update({ status: "merged" }).eq("id", r.change_request_id);
        } else if (pull.state === "closed") {
          await db.from("change_requests").update({ status: "declined" }).eq("id", r.change_request_id);
        }
        return {
          ...r,
          change: changeMap.get(r.change_request_id) || null,
          events: eventMap.get(r.id) || [],
          live: { available: true, state: pull.state, merged: Boolean(pull.merged), merged_at: pull.merged_at || null, merge_commit_sha: pull.merge_commit_sha || null, mergeable: pull.mergeable ?? null, mergeable_state: pull.mergeable_state || "unknown", draft: Boolean(pull.draft), head_sha: pull.head?.sha || null, base_sha: pull.base?.sha || null, head_ref: pull.head?.ref || null, head_login: pull.user?.login || null, html_url: pull.html_url || null }
        };
      }));
      return NextResponse.json({ reviews: liveReviews, syncedAt: new Date().toISOString() });
    }

    const { data: review, error: reviewError } = await db.from("contribution_reviews").select("*").eq("id", body.reviewId).eq("project_id", project.id).maybeSingle();
    if (reviewError || !review) return fail("That review could not be found.", 404);
    const { data: change } = await db.from("change_requests").select("*").eq("id", review.change_request_id).eq("project_id", project.id).maybeSingle();
    if (!change) return fail("The original contribution record is missing.", 404);
    const pullResponse = await gh(token, `${base}/pulls/${review.pr_number}`);
    if (!pullResponse.ok) return fail("GitHub could not load this pull request.", 502);
    const pull = await pullResponse.json();
    if (body.action === "review_detail") {
      const filesResponse = await gh(token, `${base}/pulls/${review.pr_number}/files?per_page=100`);
      if (!filesResponse.ok) return fail("GitHub could not load the changed files.", 502);
      const files = await filesResponse.json();
      const { data: events } = await db.from("contribution_review_events").select("*").eq("review_id", review.id).order("created_at", { ascending: true }).order("id", { ascending: true });
      return NextResponse.json({ review, pull: { state: pull.state, merged: pull.merged, head_sha: pull.head?.sha, base_sha: pull.base?.sha, base_ref: pull.base?.ref, head_ref: pull.head?.ref, mergeable: pull.mergeable, mergeable_state: pull.mergeable_state, merged_at: pull.merged_at, merge_commit_sha: pull.merge_commit_sha, html_url: pull.html_url }, files: (files || []).map((f: { filename: string; status: string; additions: number; deletions: number; patch?: string }) => ({ filename: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: f.patch || "" })), events: events || [] });
    }

    const { data: priorEvents } = await db.from("contribution_review_events").select("*").eq("review_id", review.id).order("created_at", { ascending: false }).order("id", { ascending: false });
    // A merge_failed event is auditable but does not revoke an otherwise valid approval.
    const decisive = (priorEvents || []).find((event: { event_type: string }) => event.event_type !== "merge_failed");
    if (body.action === "approve_review") {
      if (change.status !== "open" || pull.state !== "open" || pull.merged) return fail("Only an open, unmerged contribution can be approved.", 409);
      // Only the first 100 changed files are shown here, so never approve what the owner could not see.
      if (pull.changed_files > 100) return fail("This pull request changes more than 100 files. Review and merge it on GitHub.", 409);
      const targetResponse = await gh(token, `${base}/git/ref/heads/${encodeURIComponent(review.target_branch).replace(/%2F/g, "/")}`);
      if (!targetResponse.ok) return fail("Could not verify the current target branch.", 502);
      const targetSha = (await targetResponse.json()).object?.sha as string | undefined;
      if (!targetSha) return fail("Could not read the current target branch SHA.", 502);
      if (pull.head?.sha !== review.submitted_head_sha || pull.base?.sha !== review.original_base_sha) {
        await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "invalidated", actor_id: user.id, payload: { reason: "submission_snapshot_changed", current_head_sha: pull.head?.sha, current_original_base_sha: pull.base?.sha } });
        return fail("The submitted contribution changed since it was recorded. A fresh submission is required.", 409);
      }
      const { error: eventError } = await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "approved", actor_id: user.id, payload: { repository_id: repoInfo.id, pr_number: review.pr_number, head_sha: review.submitted_head_sha, original_base_sha: review.original_base_sha, target_branch: review.target_branch, target_sha: targetSha, approver_id: user.id, approved_at: new Date().toISOString() } });
      if (eventError) return fail(eventError.code === "23505" ? "This exact snapshot has already been approved." : "Could not record the approval.", eventError.code === "23505" ? 409 : 500);
      return NextResponse.json({ ok: true, targetSha });
    }
    if (body.action === "reject_review") {
      if (change.status !== "open" || pull.state !== "open" || pull.merged) return fail("This contribution is no longer open.", 409);
      const closeResponse = await gh(token, `${base}/pulls/${review.pr_number}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
      if (!closeResponse.ok) return fail(`GitHub refused to close the pull request: ${(await closeResponse.json().catch(() => ({}))).message || closeResponse.status}`, 502);
      const { error: eventError } = await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "rejected", actor_id: user.id, payload: { repository_id: repoInfo.id, pr_number: review.pr_number, head_sha: pull.head?.sha, original_base_sha: pull.base?.sha, reason: (body.message || "").slice(0, 1000) } });
      if (eventError) return fail("The pull request was closed, but the rejection event could not be recorded. Contact support before retrying.", 500);
      await db.from("change_requests").update({ status: "declined" }).eq("id", change.id);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "merge_review") {
      if (!decisive || decisive.event_type !== "approved") return fail("This contribution does not have a current approval. Review and approve it first.", 409);
      const approved = decisive.payload as { repository_id?: number; pr_number?: number; head_sha?: string; original_base_sha?: string; target_branch?: string; target_sha?: string; approver_id?: string };
      if (approved.repository_id !== repoInfo.id || approved.pr_number !== review.pr_number || approved.approver_id !== project.author_id) return fail("The approval identity or approver authorization no longer matches.", 409);
      if (pull.state !== "open" || pull.merged || pull.head?.sha !== approved.head_sha || pull.base?.sha !== approved.original_base_sha || pull.base?.ref !== approved.target_branch) {
        await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "invalidated", actor_id: user.id, payload: { reason: "pull_request_snapshot_changed", current_head_sha: pull.head?.sha, current_original_base_sha: pull.base?.sha, current_target_branch: pull.base?.ref } });
        return fail("The approved pull request snapshot is stale. It must be reviewed and approved again.", 409);
      }
      const targetResponse = await gh(token, `${base}/git/ref/heads/${encodeURIComponent(approved.target_branch || "").replace(/%2F/g, "/")}`);
      if (!targetResponse.ok) return fail("Could not verify the target branch immediately before merging.", 502);
      const currentTargetSha = (await targetResponse.json()).object?.sha as string | undefined;
      if (!currentTargetSha || currentTargetSha !== approved.target_sha) {
        await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "invalidated", actor_id: user.id, payload: { reason: "target_branch_advanced", approved_target_sha: approved.target_sha, current_target_sha: currentTargetSha || null } });
        return fail("The target branch has advanced since approval. This contribution needs a fresh review.", 409);
      }
      // GitHub's merge endpoint atomically enforces expected HEAD, but does not accept an
      // expected base SHA. The target check above narrows (but cannot eliminate) that race.
      const mergeResponse = await gh(token, `${base}/pulls/${review.pr_number}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", sha: approved.head_sha }) });
      const mergeData = await mergeResponse.json().catch(() => ({}));
      if (!mergeResponse.ok) {
        await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "merge_failed", actor_id: user.id, payload: { repository_id: repoInfo.id, pr_number: review.pr_number, approved_head_sha: approved.head_sha, approved_target_sha: approved.target_sha, github_status: mergeResponse.status, error: mergeData.message || "GitHub merge failed" } });
        return fail(`GitHub refused to merge: ${mergeData.message || mergeResponse.status}. The failure has been recorded.`, 502);
      }
      const { error: mergedEventError } = await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "merged", actor_id: user.id, payload: { repository_id: repoInfo.id, pr_number: review.pr_number, head_sha: approved.head_sha, original_base_sha: approved.original_base_sha, approved_target_sha: approved.target_sha, merged_sha: mergeData.sha || null, merged_at: new Date().toISOString() } });
      await db.from("change_requests").update({ status: "merged" }).eq("id", change.id);
      // Without this, the next submission would repeat the squashed commits and conflict.
      const head = pull.head?.ref as string | undefined;
      if (mergeData.sha && head?.startsWith("pin/") && pull.head?.repo?.full_name === pull.base?.repo?.full_name) {
        const headPath = head.split("/").map(encodeURIComponent).join("/");
        const latest = await gh(token, `${base}/git/ref/heads/${headPath}`);
        if (latest.ok && (await latest.json()).object?.sha === approved.head_sha) {
          await gh(token, `${base}/git/refs/heads/${headPath}`, { method: "PATCH", body: JSON.stringify({ sha: mergeData.sha, force: true }) });
        }
      }
      if (mergedEventError) return fail("GitHub merged the contribution, but the merge event could not be saved. Contact support immediately.", 500);
      return NextResponse.json({ ok: true, mergeSha: mergeData.sha || null });
    }
  }

  if (body.action === "merge" || body.action === "decline") return fail("This action has been replaced by the Review Center. Open the contribution review and approve or reject it there.", 410);

  // Everything below is for the owner or an approved collaborator, and only ever touches their own branch.
  if (!isOwner) {
    const { data: ok } = await db.from("collab_requests").select("id").eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
    if (!ok) return fail("The owner has not approved you yet.", 403);
  }
  const { data: me } = await db.from("profiles").select("username, full_name").eq("id", user.id).maybeSingle();
  const login = me?.username || "contributor";
  const branch = await branchFor(user.id, login);
  const defaultBranch: string = repoInfo.default_branch;
  const branchRes = await gh(token, `${base}/git/ref/heads/${encodeURIComponent(branch).replace(/%2F/g, "/")}`);
  const ref = branchRes.ok ? branch : defaultBranch;
  const enc = (value: string) => value.split("/").map(encodeURIComponent).join("/");
  const author = { name: me?.full_name || login, email: `${login}@users.noreply.github.com` };
  async function ensureBranch() {
    if (branchRes.ok) return true;
    const head = await (await gh(token!, `${base}/git/ref/heads/${defaultBranch}`)).json();
    return (await gh(token!, `${base}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: head.object?.sha }) })).ok;
  }
  if (body.action === "prepare_vscode") {
    if (!isOwner) {
      const { data: approved } = await db.from("collab_requests").select("id").eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
      if (!approved) return fail("The owner must approve your collaboration request before preparing a workspace.", 403);
    }
    const branchPath = `${base}/git/ref/heads/${encodeURIComponent(branch).replace(/%2F/g, "/")}`;
    const branchResponse = await gh(token, branchPath);
    if (!branchResponse.ok && branchResponse.status !== 404) {
      const githubError = await branchResponse.json().catch(() => ({}));
      const detail = typeof githubError.message === "string" ? githubError.message : "GitHub did not provide an explanation.";
      console.error("GitHub contributor branch lookup failed:", { status: branchResponse.status, branch, detail });
      return fail(`GitHub could not check your contributor branch (HTTP ${branchResponse.status}). ${detail}`, branchResponse.status === 403 ? 403 : 502);
    }
    if (branchResponse.status === 404) {
      const defaultResponse = await gh(token, `${base}/git/ref/heads/${encodeURIComponent(defaultBranch).replace(/%2F/g, "/")}`);
      if (!defaultResponse.ok) {
        const githubError = await defaultResponse.json().catch(() => ({}));
        return fail(`Could not read the default branch "${defaultBranch}" (HTTP ${defaultResponse.status}). ${githubError.message || "Check the owner's repository access."}`, 502);
      }
      const defaultRef = await defaultResponse.json();
      const sourceSha = defaultRef.object?.sha;
      if (!sourceSha) return fail("GitHub returned the default branch without a commit SHA.", 502);
      const createResponse = await gh(token, `${base}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: sourceSha }) });
      if (!createResponse.ok) {
        const githubError = await createResponse.json().catch(() => ({}));
        // A second request may have created the same branch between our GET and POST.
        if (createResponse.status !== 422) {
          const detail = typeof githubError.message === "string" ? githubError.message : "GitHub did not provide an explanation.";
          console.error("GitHub contributor branch creation failed:", { status: createResponse.status, branch, detail });
          if (createResponse.status === 403) return fail(`GitHub refused to create the branch (403). The connected owner account needs write access to this public repository. ${detail}`, 403);
          return fail(`Could not create contributor branch (HTTP ${createResponse.status}). ${detail}`, 502);
        }
        const retryLookup = await gh(token, branchPath);
        if (!retryLookup.ok) return fail(`GitHub reported that the branch already exists, but Phoenix could not verify it (HTTP ${retryLookup.status}). Refresh and try again.`, 502);
      }
    }
    return NextResponse.json({ repoUrl: `https://github.com/${repo.owner}/${repo.repo}.git`, repoName: repo.repo, branch, defaultBranch });
  }

  const path = safePath(body.path);
  if (path === null) return fail("Invalid path.");

  if (body.action === "tree" || body.action === "file") {
    const res = await gh(token, `${base}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`);
    if (!res.ok) return fail("Could not open that path.", res.status === 404 ? 404 : 502);
    const data = await res.json();
    if (body.action === "tree") return NextResponse.json({ branch: ref, items: Array.isArray(data) ? data.map((i: { name: string; path: string; type: string }) => ({ name: i.name, path: i.path, type: i.type })) : [] });
    if (Array.isArray(data) || data.type !== "file" || data.size > 200_000) return fail("Only text files up to 200 KB can be edited here.");
    return NextResponse.json({ content: Buffer.from(data.content, "base64").toString("utf8"), branch: ref });
  }
  if (body.action === "commit_many") {
    const message = (body.message || "").trim().slice(0, 200);
    const changes = Array.isArray(body.changes) ? body.changes : [];
    if (!message || changes.length < 1 || changes.length > 50) return fail("A commit message and between 1 and 50 staged changes are required.");
    const normalized = new Map<string, string | null>();
    for (const change of changes) {
      if (typeof change.path !== "string") return fail("Every change needs a file path.");
      const safe = safePath(change.path);
      if (!safe || (change.content !== null && (typeof change.content !== "string" || change.content.length > 200_000))) return fail("A staged path or file is invalid.");
      normalized.set(safe, change.content as string | null);
    }
    if (!branchRes.ok && !(await ensureBranch())) return fail("Could not create your branch.", 502);
    const headRes = await gh(token, `${base}/git/ref/heads/${enc(branch)}`);
    if (!headRes.ok) return fail("Could not read your branch head.", 502);
    const headSha = (await headRes.json()).object?.sha as string | undefined;
    if (!headSha) return fail("Could not read your branch head.", 502);
    const commitRes = await gh(token, `${base}/git/commits/${headSha}`);
    if (!commitRes.ok) return fail("Could not read the current Git tree.", 502);
    const baseTree = (await commitRes.json()).tree?.sha as string | undefined;
    if (!baseTree) return fail("Could not read the current Git tree.", 502);
    const treeItems = [];
    for (const [filePath, content] of normalized) {
      if (content === null) treeItems.push({ path: filePath, mode: "100644", type: "blob", sha: null });
      else {
        const blob = await gh(token, `${base}/git/blobs`, { method: "POST", body: JSON.stringify({ content, encoding: "utf-8" }) });
        if (!blob.ok) return fail(`Could not stage ${filePath} on GitHub.`, 502);
        treeItems.push({ path: filePath, mode: "100644", type: "blob", sha: (await blob.json()).sha });
      }
    }
    const treeRes = await gh(token, `${base}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: baseTree, tree: treeItems }) });
    if (!treeRes.ok) return fail("GitHub could not create the commit tree.", 502);
    const treeSha = (await treeRes.json()).sha;
    const newCommit = await gh(token, `${base}/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: treeSha, parents: [headSha], author }) });
    if (!newCommit.ok) return fail("GitHub could not create the commit.", 502);
    const newSha = (await newCommit.json()).sha;
    const update = await gh(token, `${base}/git/refs/heads/${enc(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: newSha, force: false }) });
    if (!update.ok) return fail("The branch moved while committing. Refresh and try again.", 409);
    return NextResponse.json({ ok: true, branch, sha: newSha });
  }

  if (body.action === "commit") {
    const message = (body.message || "").trim().slice(0, 200);
    if (!path || !message || typeof body.content !== "string" || body.content.length > 200_000) return fail("A file, message and content are required.");
    if (!branchRes.ok && !(await ensureBranch())) return fail("Could not create your branch.", 502);
    const existing = await gh(token, `${base}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`);
    const sha = existing.ok ? (await existing.json()).sha : undefined;
    const put = await gh(token, `${base}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "PUT", body: JSON.stringify({
      message, branch, sha, content: Buffer.from(body.content, "utf8").toString("base64"),
      author }) });
    if (!put.ok) return fail(`GitHub refused: ${(await put.json().catch(() => ({}))).message || put.status}`, 502);
    return NextResponse.json({ ok: true, branch });
  }
  if (body.action === "delete") {
    const message = (body.message || "").trim().slice(0, 200);
    if (!path || !message) return fail("A file and a message are required.");
    if (!(await ensureBranch())) return fail("Could not create your branch.", 502);
    const found = await gh(token, `${base}/contents/${enc(path)}?ref=${encodeURIComponent(branch)}`);
    if (!found.ok) return fail("That file was not found.", 404);
    const sha = (await found.json()).sha;
    const del = await gh(token, `${base}/contents/${enc(path)}`, { method: "DELETE", body: JSON.stringify({ message, sha, branch, author }) });
    return del.ok ? NextResponse.json({ ok: true }) : fail(`GitHub refused: ${(await del.json().catch(() => ({}))).message || del.status}`, 502);
  }
  if (body.action === "diff") {
    if (!branchRes.ok) return NextResponse.json({ files: [], ahead: 0, branch });
    const cmp = await (await gh(token, `${base}/compare/${defaultBranch}...${encodeURIComponent(branch)}`)).json();
    return NextResponse.json({ branch, ahead: cmp.ahead_by ?? 0, files: (cmp.files || []).slice(0, 30).map((f: { filename: string; status: string; additions: number; deletions: number; patch?: string }) => ({ filename: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: (f.patch || "").slice(0, 4000) })) });
  }
  if (body.action === "log") {
    const res = await gh(token, `${base}/commits?sha=${encodeURIComponent(ref)}&per_page=10`);
    const list = res.ok ? await res.json() : [];
    return NextResponse.json({ branch: ref, commits: list.map((c: { sha: string; commit: { message: string; author: { name: string; date: string } } }) => ({ sha: c.sha.slice(0, 7), message: c.commit.message.split("\n")[0], author: c.commit.author.name, date: c.commit.author.date })) });
  }
  if (body.action === "request_merge") {
    const title = (body.title || "").trim().slice(0, 120);
    if (!title) return fail("Add a title for your merge request.");
    if (!branchRes.ok) return fail("Commit a change first.");
    let pr = await gh(token, `${base}/pulls`, { method: "POST", body: JSON.stringify({ title, head: branch, base: defaultBranch, body: `Merge request from @${login}, submitted through Phoenix Innovation Hub.` }) });
    let data = await pr.json();
    if (pr.status === 422) {
      pr = await gh(token, `${base}/pulls?state=open&head=${repo.owner}:${encodeURIComponent(branch)}`);
      data = (await pr.json())[0];
    }
    if (!data?.number || !data.head?.sha || !data.base?.sha || !data.base?.ref) return fail("GitHub did not return a complete pull request snapshot.", 502);
    // Pressing submit again on an unchanged pull request must not create a second review.
    const { data: same } = await db.from("contribution_reviews").select("id, change_requests!inner(status)").eq("project_id", project.id).eq("pr_number", data.number).eq("submitted_head_sha", data.head.sha).eq("original_base_sha", data.base.sha).eq("change_requests.status", "open").limit(1);
    if (same?.length) return NextResponse.json({ ok: true, reviewId: same[0].id });
    const { data: inserted, error: insertError } = await db.from("change_requests").insert({ project_id: project.id, author_id: user.id, branch, title, pr_number: data.number, pr_url: data.html_url, head_sha: data.head.sha }).select("id").single();
    if (insertError || !inserted) return fail("Could not save the contribution request.", 500);
    const { data: review, error: reviewInsertError } = await db.from("contribution_reviews").insert({ change_request_id: inserted.id, project_id: project.id, author_id: user.id, repository_id: repoInfo.id, pr_number: data.number, target_branch: data.base.ref, submitted_head_sha: data.head.sha, original_base_sha: data.base.sha }).select("id").single();
    if (reviewInsertError || !review) return fail("The pull request was created, but its review record could not be saved. Contact the project owner.", 500);
    const { error: eventError } = await db.from("contribution_review_events").insert({ review_id: review.id, event_type: "submitted", actor_id: user.id, payload: { repository_id: repoInfo.id, pr_number: data.number, head_sha: data.head.sha, original_base_sha: data.base.sha, target_branch: data.base.ref, target_sha_at_submission: data.base.sha } });
    // Only the newest version of a pull request stays open for review.
    await db.from("change_requests").update({ status: "superseded" }).eq("project_id", project.id).eq("pr_number", data.number).eq("status", "open").neq("id", inserted.id);
    if (eventError) return fail("The pull request was created, but its submission event could not be saved. Contact the project owner.", 500);
    return NextResponse.json({ ok: true, reviewId: review.id });
  }
  return fail("Unknown action.");
}
