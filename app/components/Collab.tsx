"use client";
import { useCallback, useEffect, useState } from "react";
import Ide from "./workspace/Ide";
import VsCodeClone from "./VsCodeClone";
import { createClient } from "@/lib/supabase/client";

type Project = { id: string; author_id: string; github_repo_url?: string | null };
type Req = { id: string; requester_id: string; message: string | null; status: string };
type Change = { id: string; author_id: string; title: string; pr_url: string; status: string };
type ReviewRow = { id: string; author_id: string; pr_number: number; submitted_head_sha: string; original_base_sha: string; target_branch: string; change: { title: string; pr_url: string; status: string } | null; events: { id: number; event_type: string; payload: Record<string, unknown>; created_at: string }[] };
type ReviewDetail = { pull: { state: string; merged: boolean; head_sha: string; base_sha: string; base_ref: string }; files: { filename: string; status: string; additions: number; deletions: number; patch: string }[]; events: { id: number; event_type: string; payload: Record<string, unknown>; created_at: string }[] };

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export default function Collab({ project }: { project: Project }) {
  const supabase = createClient();
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [ready, setReady] = useState(true);
  const [readyReason, setReadyReason] = useState("");
  const [readyError, setReadyError] = useState("");
  const [reqs, setReqs] = useState<Req[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [selectedReview, setSelectedReview] = useState<string | null>(null);
  const [reviewDetail, setReviewDetail] = useState<ReviewDetail | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const owner = uid === project.author_id;

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUid(user?.id ?? null);
    if (!user) return;
    const [r, c] = await Promise.all([
      supabase.from("collab_requests").select("id, requester_id, message, status").eq("project_id", project.id),
      supabase.from("change_requests").select("id, author_id, title, pr_url, status").eq("project_id", project.id).order("created_at", { ascending: false }),
    ]);
    setReqs((r.data || []) as Req[]); setChanges((c.data || []) as Change[]);
    if (user.id === project.author_id) {
      try { const reviewData = await call({ action: "review_list", projectId: project.id }); setReviews((reviewData.reviews || []) as ReviewRow[]); }
      catch (e) { setNote(e instanceof Error ? e.message : "Could not load reviews."); }
    }
    const ids = [...new Set([...(r.data || []).map((x) => x.requester_id), ...(c.data || []).map((x) => x.author_id)])];
    if (ids.length) {
      const { data } = await supabase.from("profiles").select("id, username").in("id", ids);
      setNames(Object.fromEntries((data || []).map((p) => [p.id, p.username])));
    }
    call({ action: "status", projectId: project.id }).then((d) => { setReady(Boolean(d.ready)); setReadyReason(d.reason || ""); setReadyError(d.error || ""); }).catch((e) => { setReady(false); setReadyReason("check_failed"); setReadyError(e instanceof Error ? e.message : "Could not verify the owner GitHub connection."); });
  }, [supabase, project.id]);
  useEffect(() => { void load(); }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setNote("");
    try { await call({ projectId: project.id, ...body }); await load(); } catch (e) { setNote(e instanceof Error ? e.message : "Failed"); }
  };
  const openReview = async (reviewId: string) => {
    setSelectedReview(reviewId); setReviewDetail(null); setReviewBusy(true); setNote("");
    try { setReviewDetail(await call({ action: "review_detail", projectId: project.id, reviewId })); }
    catch (e) { setNote(e instanceof Error ? e.message : "Could not load review details."); }
    finally { setReviewBusy(false); }
  };
  const reviewAction = async (action: "approve_review" | "reject_review" | "merge_review", reviewId: string, message = "") => {
    setReviewBusy(true); setNote("");
    try { await call({ action, projectId: project.id, reviewId, message }); setSelectedReview(null); setReviewDetail(null); await load(); }
    catch (e) { setNote(e instanceof Error ? e.message : "Review action failed."); if (selectedReview) await openReview(selectedReview); }
    finally { setReviewBusy(false); }
  };
  const repo = project.github_repo_url?.trim().match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
  const mine = reqs.find((r) => r.requester_id === uid);
  if (uid === undefined) return null;

  return (
    <section className="pin-collab">
      <div className="pin-collab-hero"><span className="pin-collab-kicker">PHOENIX COLLABORATION</span><h2>Build together. Use your tools.</h2><p>Join the project, work in your own development environment, and send your changes back for review.</p>{repo && <div className="pin-collab-env-links"><a href={`https://github.dev/${repo}`} target="_blank" rel="noreferrer">Open in github.dev</a><span>·</span><a href={`https://stackblitz.com/github/${repo}`} target="_blank" rel="noreferrer">Try StackBlitz</a><span>·</span><a href={`https://codespaces.new/${repo}`} target="_blank" rel="noreferrer">Codespaces</a></div>}</div>
      {note && <p role="alert">{note}</p>}
      {!uid && <p><a href={`/auth/login?next=/project/${project.id}`}>Sign in</a> to ask the owner if you can contribute.</p>}
      {uid && !owner && !mine && (
        <div>
          <textarea aria-label="Message to the owner" maxLength={500} placeholder="Tell the owner what you would like to work on" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pin-primary" onClick={async () => {
            const { error } = await supabase.from("collab_requests").insert({ project_id: project.id, requester_id: uid, message: text.trim() || null });
            if (error) setNote(error.message); else await load();
          }}>Request to collaborate</button>
        </div>
      )}
      {mine?.status === "pending" && <p>Your request is waiting for the owner.</p>}
      {mine?.status === "declined" && <p>The owner declined your request.</p>}
      {mine?.status === "approved" && (ready ? <><VsCodeClone projectId={project.id} /><details className="pin-legacy-editor"><summary>Prefer to work in the browser? Open the legacy editor</summary><div className="pin-legacy-editor-body"><Ide projectId={project.id} /></div></details></> : <div className="pin-collab-status-help"><b>Workspace temporarily unavailable</b><p>{readyError || "Phoenix could not verify the project owner's GitHub connection."}</p>{readyReason === "collaboration_closed" && <p>The owner can reopen collaboration in the project editor. Your approved request is still saved.</p>}</div>)}

      {owner && (
        <>
          {!ready && <div className="pin-collab-owner-enable"><b>{readyReason === "collaboration_closed" ? "Collaboration is currently closed" : "GitHub connection needs attention"}</b><p>{readyError || "Phoenix could not verify your GitHub connection."} Your existing contributor approvals are not deleted.</p>{readyReason === "collaboration_closed" ? <a className="pin-primary" href={`/project/${project.id}/edit`}>Review collaboration setting</a> : <a className="pin-primary" href={`/auth/login?collab=1&next=/project/${project.id}`}>Reconnect GitHub with public repository write access</a>}</div>}
          {reqs.filter((r) => r.status === "pending").map((r) => (
            <div key={r.id} className="pin-collab-row"><span><b>@{names[r.requester_id] || "member"}</b> wants to collaborate{r.message ? `: ${r.message}` : ""}</span>
              <button type="button" onClick={() => act({ action: "respond", requestId: r.id, approve: true })}>Approve</button>
              <button type="button" onClick={() => act({ action: "respond", requestId: r.id, approve: false })}>Decline</button></div>
          ))}
        </>
      )}
      {owner && <div className="pin-review-center" style={{ marginTop: 24 }}>
        <h3>Incoming contributions · Review Center</h3>
        {reviews.length === 0 && <p>No submitted contributions yet.</p>}
        {reviews.map((review) => {
          const last = review.events[review.events.length - 1];
          const decisive = [...review.events].reverse().find((event) => event.event_type !== "merge_failed");
          const canMerge = decisive?.event_type === "approved" && (last?.event_type === "approved" || last?.event_type === "merge_failed");
          const status = last?.event_type === "merged" ? "Merged" : last?.event_type === "rejected" ? "Rejected" : last?.event_type === "invalidated" ? "Needs fresh review" : last?.event_type === "merge_failed" ? "Merge failed · approval retained for retry" : last?.event_type === "approved" ? "Approved · awaiting merge" : "Pending review";
          return <div key={review.id} className="pin-collab-row" style={{ display: "grid", gap: 8 }}>
            <div><b>{review.change?.title || `Pull request #${review.pr_number}`}</b><div className="pin-collab-links">PR #{review.pr_number} · {status} · <a href={review.change?.pr_url || `https://github.com`} target="_blank" rel="noreferrer">Open GitHub PR</a></div></div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" onClick={() => void openReview(review.id)}>Inspect files and review</button>{canMerge && <button type="button" disabled={reviewBusy} onClick={() => void reviewAction("merge_review", review.id)}>Merge approved snapshot</button>}</div>
          </div>;
        })}
        {selectedReview && <div className="pin-review-detail" style={{ marginTop: 16, padding: 14, border: "1px solid var(--pin-border, #444)", borderRadius: 10 }}>
          <h4>Contribution review</h4>
          {reviewBusy && <p>Loading or processing…</p>}
          {reviewDetail && <>
            <p className="pin-collab-links">Head: <code>{reviewDetail.pull.head_sha?.slice(0, 12)}</code> · Original base: <code>{reviewDetail.pull.base_sha?.slice(0, 12)}</code> · Target: <code>{reviewDetail.pull.base_ref}</code></p>
            {reviewDetail.files.map((file) => <details key={file.filename} style={{ margin: "10px 0" }}><summary>{file.filename} · {file.status} · +{file.additions} / −{file.deletions}</summary><pre style={{ overflowX: "auto", whiteSpace: "pre-wrap", fontSize: 12, padding: 10, background: "var(--pin-panel, #111)" }}>{file.patch || "GitHub did not provide a text patch for this file."}</pre></details>)}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}><button type="button" disabled={reviewBusy || reviewDetail.pull.state !== "open"} onClick={() => void reviewAction("approve_review", selectedReview)}>Approve this snapshot</button><button type="button" disabled={reviewBusy || reviewDetail.pull.state !== "open"} onClick={() => { const reason = window.prompt("Optional rejection reason:") || ""; if (window.confirm("Reject this contribution?")) void reviewAction("reject_review", selectedReview, reason); }}>Reject contribution</button><button type="button" onClick={() => { setSelectedReview(null); setReviewDetail(null); }}>Close review</button></div>
            <h5>Review history</h5>
            <ol>{reviewDetail.events.map((event) => <li key={event.id}>{event.event_type.replaceAll("_", " ")} · {new Date(event.created_at).toLocaleString()}</li>)}</ol>
            <p className="pin-collab-links">Approval and merge are separate. Any change to the reviewed head or target branch requires a new approval. GitHub&apos;s merge API protects the expected head SHA; the target branch check is performed immediately before merge but cannot eliminate every concurrent-update race.</p>
          </>}
        </div>}
      </div>}
      {!owner && changes.filter((c) => c.author_id === uid).map((c) => <div key={c.id} className="pin-collab-row"><span><b>{c.title}</b> ({c.status})</span><a href={c.pr_url} target="_blank" rel="noreferrer">View contribution</a></div>)}
    </section>
  );
}
