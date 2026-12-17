import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin, clientIp, decrypt, gh, limited, repoOf, tooMany } from "@/lib/collab";

type Body = { action?: string; projectId?: string; requestId?: string; approve?: boolean; changeId?: string; path?: string; content?: string; message?: string; title?: string; changes?: { path?: unknown; content?: unknown }[] };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const safePath = (p = "") => {
  const clean = p.replace(/^\/+|\/+$/g, "");
  // Workflow files can run code with repository secrets, so they are never editable here.
  return p.length > 300 || clean.split("/").some((part) => part === ".." || part.toLowerCase() === ".git") || /^\.github(\/|$)/i.test(clean) ? null : clean;
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("Bad origin.", 403);
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body?.projectId || !body.action) return fail("Bad request.");
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user) return fail("Sign in first.", 401);

  const writing = ["commit", "commit_many", "delete", "request_merge", "respond", "merge", "decline"].includes(body.action);
  if (await limited(`collab:${user.id}`, 60, 60) || (writing && await limited(`collabw:${user.id}`, 15, 60))) return tooMany();
  const db = admin();
  const { data: project } = await db.from("projects").select("id, author_id, github_repo_url, sharing_mode, collab_status").eq("id", body.projectId).maybeSingle();
  const repo = repoOf(project?.github_repo_url);
  if (!project || !repo || (project.sharing_mode !== "open_source" && project.collab_status !== "open")) return fail("This project is not open for collaboration.", 404);
  const isOwner = project.author_id === user.id;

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

  const { data: row } = await db.from("github_tokens").select("token_enc").eq("user_id", project.author_id).maybeSingle();
  let token: string | null = null;
  try { token = row ? decrypt(row.token_enc) : null; } catch { token = null; }
  if (body.action === "status") return NextResponse.json({ ready: Boolean(token) });
  if (!token) return fail("The owner has not enabled collaboration yet. Re-authorize GitHub using the Enable collaboration link.", 409);
  const base = `/repos/${repo.owner}/${repo.repo}`;
  const repoResponse = await gh(token, base);
  if (!repoResponse.ok) return fail("GitHub authorization is saved, but this repository could not be accessed. Check that it is public and that the owner authorized public repository write access.", 403);
  const repoInfo = await repoResponse.json();
  // Open source projects need a license; projects open to collaborators only need a public repository.
  if (repoInfo.private || (!repoInfo.license && project.sharing_mode === "open_source" && project.collab_status !== "open")) return fail("Only public repositories, with a license for open source projects, can be edited here.", 403);

  if (body.action === "merge" || body.action === "decline") {
    if (!isOwner) return fail("Only the owner can do that.", 403);
    const { data: change } = await db.from("change_requests").select("*").eq("id", body.changeId).eq("project_id", project.id).eq("status", "open").maybeSingle();
    if (!change) return fail("That merge request is no longer open.", 404);
    const current = await (await gh(token, `${base}/pulls/${change.pr_number}`)).json();
    // Merge only exactly what was submitted: later commits to the branch need a fresh request.
    if (body.action === "merge" && current.head?.sha !== change.head_sha) return fail("New changes were added after this request. Ask the collaborator to submit it again.", 409);
    const res = body.action === "merge"
      ? await gh(token, `${base}/pulls/${change.pr_number}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", sha: change.head_sha }) })
      : await gh(token, `${base}/pulls/${change.pr_number}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
    if (!res.ok) return fail(`GitHub refused: ${(await res.json().catch(() => ({}))).message || res.status}`, 502);
    await db.from("change_requests").update({ status: body.action === "merge" ? "merged" : "declined" }).eq("id", change.id);
    return NextResponse.json({ ok: true });
  }

  // Everything below is for the owner or an approved collaborator, and only ever touches their own branch.
  if (!isOwner) {
    const { data: ok } = await db.from("collab_requests").select("id").eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
    if (!ok) return fail("The owner has not approved you yet.", 403);
  }
  const { data: me } = await db.from("profiles").select("username, full_name").eq("id", user.id).maybeSingle();
  const login = me?.username || "contributor";
  const branch = `pin/${login.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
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
    if (!data?.number) return fail("There is nothing new to merge yet.");
    await db.from("change_requests").insert({ project_id: project.id, author_id: user.id, branch, title, pr_number: data.number, pr_url: data.html_url, head_sha: data.head?.sha });
    return NextResponse.json({ ok: true });
  }
  return fail("Unknown action.");
}
