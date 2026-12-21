"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, GitPullRequest, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type ReviewEvent = { id: number; event_type: string; payload: Record<string, unknown>; created_at: string };
type Live = { available: boolean; state: string; merged: boolean; merged_at?: string | null; merge_commit_sha?: string | null; mergeable: boolean | null; mergeable_state: string; draft?: boolean; head_sha?: string; base_sha?: string; head_ref?: string; head_login?: string; html_url?: string; error?: string };
type Review = {
  id: string; pr_number: number; target_branch: string; submitted_head_sha: string;
  original_base_sha: string; change: { title: string; pr_url: string; status: string } | null;
  events: ReviewEvent[]; live?: Live;
};
type Detail = {
  review: Review;
  pull: { state: string; merged: boolean; head_sha: string; base_sha: string; base_ref: string; head_ref?: string; mergeable?: boolean | null; mergeable_state?: string };
  files: { filename: string; status: string; additions: number; deletions: number; patch: string }[];
  events: ReviewEvent[];
};

async function api(projectId: string, body: Record<string, unknown>) {
  const response = await fetch("/api/collab", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, ...body }),
    cache: "no-store",
  });
  const contentType = response.headers.get("content-type") || "";
  const result = contentType.includes("application/json") ? await response.json().catch(() => ({})) : {};
  if (!response.ok) throw new Error(result.error || `Review Center request failed (HTTP ${response.status}).`);
  return result;
}


function diffRows(patch: string) {
  return patch.split("\n").map((line, index) => {
    let kind = "context";
    if (line.startsWith("@@")) kind = "hunk";
    else if (line.startsWith("+++ ") || line.startsWith("--- ")) kind = "meta";
    else if (line.startsWith("+")) kind = "addition";
    else if (line.startsWith("-")) kind = "deletion";
    else if (line.startsWith("\\ No newline")) kind = "meta";
    return { line, kind, index };
  });
}

function liveStatus(r: Review) {
  if (!r.live?.available) return { label: "GitHub status unavailable", tone: "muted" };
  if (r.live.merged) return { label: "Merged on GitHub", tone: "green" };
  if (r.live.state === "closed") return { label: "Closed", tone: "muted" };
  if (r.live.draft) return { label: "Draft", tone: "muted" };
  if (r.live.mergeable === false || r.live.mergeable_state === "dirty") return { label: "Conflicts", tone: "red" };
  const last = [...(r.events || [])].reverse().find((e) => !["merge_failed"].includes(e.event_type));
  if (last?.event_type === "invalidated") return { label: "Needs fresh review", tone: "amber" };
  if (last?.event_type === "approved" && last.payload?.head_sha === r.live.head_sha) return { label: "Approved · awaiting merge", tone: "green" };
  if (r.live.mergeable_state === "blocked") return { label: "Checks / rules pending", tone: "amber" };
  return { label: "Open · awaiting review", tone: "blue" };
}

const tone = (value: string) => ({
  green: "is-green",
  red: "is-red",
  amber: "is-amber",
  blue: "is-blue",
  muted: "is-muted",
}[value] || "is-muted");

function bucket(r: Review) {
  if (r.live?.available && r.live.merged) return "merged";
  if (r.live?.available && r.live.state === "closed") return "closed";
  const last = [...(r.events || [])].reverse().find((e) => e.event_type !== "merge_failed");
  if (last?.event_type === "rejected" || last?.event_type === "changes_requested") return "changes";
  if (last?.event_type === "approved" && r.live?.available && last.payload?.head_sha === r.live.head_sha) return "approved";
  return "pending";
}

export default function ReviewCenter({ projectId, projectTitle }: { projectId: string; projectTitle: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncedAt, setSyncedAt] = useState("");
  const [filter, setFilter] = useState("pending");

  // Opening the Review Center means the owner has seen the review queue.
  // Clear only this user's review-related alerts for this project; keep history intact.
  useEffect(() => {
    let cancelled = false;
    const clearReviewAlerts = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("recipient_id", user.id)
        .eq("project_id", projectId)
        .like("event_type", "contribution_%")
        .is("read_at", null)
        .is("dismissed_at", null);
      if (error && !cancelled) console.warn("Could not mark review notifications as read.");
    };
    void clearReviewAlerts();
    return () => { cancelled = true; };
  }, [projectId]);

  const refresh = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const data = await api(projectId, { action: "review_list" });
      setReviews(data.reviews || []);
      setSyncedAt(data.syncedAt || new Date().toISOString());
      if (selected && !(data.reviews || []).some((r: Review) => r.id === selected)) { setSelected(null); setDetail(null); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load review history."); }
    finally { setBusy(false); }
  }, [projectId, selected]);

  useEffect(() => { void refresh(); }, [refresh]);

  const inspect = async (id: string) => {
    setSelected(id); setDetail(null); setError(""); setBusy(true);
    try { setDetail(await api(projectId, { action: "review_detail", reviewId: id })); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the live GitHub diff."); }
    finally { setBusy(false); }
  };

  const act = async (action: "approve_review" | "reject_review" | "merge_review", id: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await api(projectId, { action, reviewId: id });
      setNotice(action === "approve_review" ? "This exact commit snapshot is approved. GitHub mergeability is checked separately." : action === "merge_review" ? "GitHub confirmed the merge." : "Pull request closed.");
      await refresh();
      await inspect(id);
    } catch (e) { setError(e instanceof Error ? e.message : "Review action failed."); }
    finally { setBusy(false); }
  };

  const selectedReview = reviews.find((r) => r.id === selected);
  const status = selectedReview ? liveStatus(selectedReview) : null;
  const alreadyMerged = Boolean(detail?.pull.merged || selectedReview?.live?.merged);
  const currentApproval = Boolean(selectedReview?.events.some((e) => e.event_type === "approved" && e.payload?.head_sha === detail?.pull.head_sha));

  const counts = {
    pending: reviews.filter((r) => bucket(r) === "pending").length,
    changes: reviews.filter((r) => bucket(r) === "changes").length,
    approved: reviews.filter((r) => bucket(r) === "approved").length,
    merged: reviews.filter((r) => bucket(r) === "merged").length,
    closed: reviews.filter((r) => bucket(r) === "closed").length,
  };
  const tabs = [
    { id: "pending", label: "Pending", count: counts.pending },
    { id: "changes", label: "Changes requested", count: counts.changes },
    { id: "approved", label: "Approved", count: counts.approved },
    { id: "merged", label: "Merged", count: counts.merged },
    { id: "closed", label: "Closed", count: counts.closed },
    { id: "all", label: "All", count: reviews.length },
  ];
  const visibleReviews = reviews.filter((r) => filter === "all" || bucket(r) === filter);

  return <main className="phoenix-review min-h-screen">
    <div className="phoenix-review-inner mx-auto max-w-7xl px-4 py-7 sm:px-7">
      <Link href={`/project/${projectId}`} className="phoenix-review-back"><ArrowLeft size={15}/> Project overview</Link>
      <header className="phoenix-review-header">
        <div>
          <p className="phoenix-review-eyebrow">PHOENIX · PROJECT WORKSPACE</p>
          <h1>Review Center</h1>
          <p>Review incoming contributions and keep a reliable record of completed work for <strong>{projectTitle}</strong>.</p>
          {syncedAt && <span className="phoenix-review-sync">Last synced {new Date(syncedAt).toLocaleTimeString()}</span>}
        </div>
        <button onClick={() => void refresh()} disabled={busy} className="phoenix-review-sync-button"><RefreshCw size={15} className={busy ? "animate-spin" : ""}/> Sync GitHub</button>
      </header>
      {error && <p role="alert" className="phoenix-review-alert is-error">{error}</p>}
      {notice && <p role="status" className="phoenix-review-alert is-success">{notice}</p>}

      <section className="phoenix-review-summary" aria-label="Contribution summary">
        <article><span>Awaiting review</span><strong>{counts.pending}</strong><small>Open submissions not yet approved</small></article>
        <article><span>Approved</span><strong>{counts.approved}</strong><small>Current commit snapshot approved</small></article>
        <article><span>Merged</span><strong>{counts.merged}</strong><small>Confirmed by GitHub</small></article>
        <article><span>Needs attention</span><strong>{counts.changes}</strong><small>Changes requested or rejected</small></article>
      </section>

      <div className="phoenix-review-workspace">
        <section className="phoenix-review-list">
          <div className="phoenix-review-list-heading"><div><h2>Contributions</h2><p>GitHub is the source of truth for pull request status.</p></div><span>{reviews.length} tracked</span></div>
          <div className="phoenix-review-tabs" role="tablist" aria-label="Filter contributions">
            {tabs.map((tab) => <button key={tab.id} role="tab" aria-selected={filter === tab.id} className={filter === tab.id ? "is-active" : ""} onClick={() => setFilter(tab.id)}>{tab.label}<span>{tab.count}</span></button>)}
          </div>
          {!visibleReviews.length && !busy && <div className="phoenix-review-empty"><div><GitPullRequest size={25}/></div><h3>{filter === "pending" ? "Nothing waiting for review" : `No ${filter === "all" ? "tracked" : filter} contributions`}</h3><p>{filter === "pending" ? "New open pull requests will appear here. Approved and merged work lives in its own history tab." : "Try another status tab to see the contribution history."}</p></div>}
          <div className="phoenix-review-cards">
            {visibleReviews.map((r) => {
              const s = liveStatus(r); const group = bucket(r);
              return <article key={r.id} className={`phoenix-review-card ${selected === r.id ? "is-selected" : ""}`}>
                <div className="phoenix-review-card-top"><div className="phoenix-review-pr-icon"><GitPullRequest size={17}/></div><span className={`phoenix-review-status ${tone(s.tone)}`}>{s.label}</span></div>
                <h3>{r.change?.title || `Pull request #${r.pr_number}`}</h3>
                <p className="phoenix-review-card-meta">PR #{r.pr_number} <span>·</span> {r.live?.head_login || "Contributor"} <span>·</span> {r.live?.head_ref || "branch unavailable"}</p>
                {group === "merged" && <p className="phoenix-review-card-note is-merged"><CheckCircle2 size={14}/> Merged {r.live?.merged_at ? new Date(r.live.merged_at).toLocaleDateString() : "on GitHub"}</p>}
                {!r.live?.available && <p className="phoenix-review-card-note is-warning"><AlertTriangle size={14}/>{r.live?.error || "Live status could not be verified."}</p>}
                <div className="phoenix-review-card-actions"><button onClick={() => void inspect(r.id)} disabled={busy}>{selected === r.id ? "Viewing details" : "Inspect changes"}</button>{(r.live?.html_url || r.change?.pr_url) && <a href={r.live?.html_url || r.change?.pr_url || "#"} target="_blank" rel="noreferrer">GitHub PR <ExternalLink size={12}/></a>}</div>
              </article>;
            })}
          </div>
        </section>

        <section className="phoenix-review-inspector">
          <div className="phoenix-review-inspector-heading"><div><h2>Change inspection</h2><p>Review the exact commit and file changes.</p></div>{status && <span className={`phoenix-review-status ${tone(status.tone)}`}>{status.label}</span>}</div>
          {!selected && <div className="phoenix-review-empty inspector-empty"><div><ShieldCheck size={25}/></div><h3>Select a contribution</h3><p>Its file diff, GitHub state and review history will appear here.</p></div>}
          {selected && busy && !detail && <p className="phoenix-review-loading">Loading live GitHub details…</p>}
          {detail && <div className="phoenix-review-detail">
            {alreadyMerged && <div className="phoenix-review-merged-banner"><CheckCircle2 size={18}/> GitHub confirms this pull request is merged. It is retained as completed history; no further review action is available.</div>}
            <div className="phoenix-review-commit-grid"><p>Contributor branch <code>{detail.pull.head_ref}</code></p><p>Target branch <code>{detail.pull.base_ref}</code></p><p>Head SHA <code>{detail.pull.head_sha?.slice(0,12)}</code></p><p>Base SHA <code>{detail.pull.base_sha?.slice(0,12)}</code></p><p>Mergeability <strong>{detail.pull.mergeable === null ? "Checking / unavailable" : detail.pull.mergeable ? "No conflict reported" : "Conflicts reported"}</strong></p><p>GitHub state <strong>{detail.pull.merged ? "Merged" : detail.pull.state}</strong></p></div>
            <h3 className="phoenix-review-subheading">Changed files <span>{detail.files.length}</span></h3>
            <div className="space-y-3">{detail.files.map((f) => <details key={f.filename} className="phoenix-review-file" open={detail.files.length === 1}><summary><strong>{f.filename}</strong><span>{f.status} · <i>+{f.additions}</i> / <b>−{f.deletions}</b></span></summary><div className="phoenix-diff-scroll" role="region" aria-label={`Diff for ${f.filename}`}>{f.patch ? <pre className="phoenix-diff">{diffRows(f.patch).map((row) => <span key={row.index} className={`phoenix-diff-line is-${row.kind}`}><span className="phoenix-diff-marker">{row.kind === "addition" ? "+" : row.kind === "deletion" ? "−" : row.kind === "hunk" ? "@" : " "}</span><span>{row.line}</span></span>)}</pre> : <p className="phoenix-diff-empty">GitHub did not provide a text patch for this file. Binary files and very large diffs may not include inline patches.</p>}</div></details>)}</div>
            {alreadyMerged ? (
              <div className="phoenix-review-completed-actions" role="status">
                <CheckCircle2 size={17}/>
                <div><strong>Review completed</strong><span>This pull request is already merged on GitHub. Review actions are closed; the contribution and audit history remain available below.</span></div>
              </div>
            ) : (
              <>
                <div className="phoenix-review-actions"><button disabled={busy || detail.pull.state !== "open" || !detail.pull.head_sha} onClick={() => void act("approve_review", selected!)} className="is-approve">Approve snapshot</button><button disabled={busy || detail.pull.state !== "open"} onClick={() => void act("reject_review", selected!)} className="is-reject">Close / reject</button><button disabled={busy || !currentApproval || detail.pull.state !== "open" || detail.pull.mergeable === false} onClick={() => void act("merge_review", selected!)} className="is-merge">Merge approved</button></div>
                {!currentApproval && <p className="phoenix-review-action-hint"><Clock3 size={13}/> Approval is required for this exact head commit before Phoenix can merge.</p>}
              </>
            )}
            {detail.pull.mergeable === false && <p className="phoenix-review-action-hint is-warning"><AlertTriangle size={13}/> GitHub reports merge conflicts. Resolve them in the contributor branch before merging.</p>}
            <h3 className="phoenix-review-subheading">Review history</h3><ol className="phoenix-review-history">{detail.events.map((e) => <li key={e.id}>{e.event_type.replaceAll("_"," ")} <span>· {new Date(e.created_at).toLocaleString()}</span></li>)}</ol>
          </div>}
        </section>
      </div>
      <p className="phoenix-review-footnote">GitHub determines whether a pull request is open, closed or merged. Phoenix keeps the audit trail of approvals and review decisions. An already merged contribution is shown only in completed history.</p>
    </div>
  </main>;
}
