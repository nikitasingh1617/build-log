"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, GitPullRequest, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";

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

export default function ReviewCenter({ projectId, projectTitle }: { projectId: string; projectTitle: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncedAt, setSyncedAt] = useState("");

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

  return <main className="phoenix-review min-h-screen">
    <div className="phoenix-review-inner mx-auto max-w-7xl px-4 py-7 sm:px-7">
      <Link href={`/project/${projectId}`} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to project</Link>
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-300">Phoenix · Owner workspace</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">Review Center</h1>
          <p className="mt-2 text-slate-400">GitHub pull requests and Phoenix review history for <strong className="text-slate-200">{projectTitle}</strong>.</p>
          {syncedAt && <p className="mt-2 text-xs text-slate-500">Last synchronized {new Date(syncedAt).toLocaleTimeString()}</p>}
        </div>
        <button onClick={() => void refresh()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm hover:bg-white/5 disabled:opacity-50"><RefreshCw size={15} className={busy ? "animate-spin" : ""}/> Sync GitHub status</button>
      </header>
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(320px,.85fr)_minmax(0,1.4fr)]">
        <section className="phoenix-review-panel min-w-0 rounded-2xl border p-4">
          <div className="flex items-center justify-between gap-3"><h2 className="font-bold">Contributions</h2><span className="rounded-full bg-orange-400/10 px-2.5 py-1 text-xs text-orange-200">{reviews.length} tracked</span></div>
          {!reviews.length && !busy && <div className="py-12 text-center"><GitPullRequest className="mx-auto text-slate-500" size={30}/><p className="mt-3 font-semibold">No tracked pull requests</p><p className="mt-1 text-sm text-slate-500">Contributions submitted through Phoenix will appear here.</p></div>}
          <div className="mt-3 space-y-3">
            {reviews.map((r) => {
              const s = liveStatus(r);
              return <article key={r.id} className={`min-w-0 rounded-xl border p-3 ${selected === r.id ? "border-orange-300/50 bg-orange-300/[.06]" : "border-white/10 bg-black/10"}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0"><h3 className="break-words font-semibold">{r.change?.title || `Pull request #${r.pr_number}`}</h3><p className="mt-1 text-xs text-slate-400">PR #{r.pr_number} · {r.live?.head_login || "Contributor"} · {r.live?.head_ref || "branch unavailable"}</p><p className="mt-1 text-xs text-slate-500">Target: {r.target_branch} · Commit: {(r.live?.head_sha || r.submitted_head_sha).slice(0, 8)}</p></div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tone(s.tone)}`}>{s.label}</span>
                </div>
                {!r.live?.available && <p className="mt-2 text-xs text-amber-200">{r.live?.error || "Live status could not be verified."}</p>}
                {r.live?.merged && <p className="mt-2 text-xs text-emerald-200">Merged {r.live.merged_at ? new Date(r.live.merged_at).toLocaleString() : "on GitHub"}{r.live.merge_commit_sha ? ` · ${r.live.merge_commit_sha.slice(0, 8)}` : ""}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => void inspect(r.id)} disabled={busy} className="rounded-lg bg-orange-300 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">Inspect changes</button>
                  {(r.live?.html_url || r.change?.pr_url) && <a href={r.live?.html_url || r.change?.pr_url || "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs">Open GitHub PR <ExternalLink size={12}/></a>}
                </div>
              </article>;
            })}
          </div>
        </section>
        <section className="phoenix-review-panel min-w-0 rounded-2xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Change inspection</h2>{status && <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tone(status.tone)}`}>{status.label}</span>}</div>
          {!selected && <div className="py-16 text-center text-sm text-slate-500"><ShieldCheck className="mx-auto mb-3" size={30}/>Select a contribution to inspect its exact changes.</div>}
          {selected && busy && !detail && <p className="py-8 text-sm text-slate-400">Loading live GitHub details…</p>}
          {detail && <div className="mt-4 min-w-0">
            {alreadyMerged && <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-3 text-sm text-emerald-100"><CheckCircle2 size={18} className="mt-0.5 shrink-0"/>GitHub confirms this pull request is merged. No further merge action is available.</div>}
            <div className="mb-4 grid gap-2 rounded-xl bg-black/20 p-3 text-xs text-slate-300 sm:grid-cols-2">
              <p>Contributor branch: <code className="break-all">{detail.pull.head_ref}</code></p><p>Target: <code>{detail.pull.base_ref}</code></p>
              <p>Head SHA: <code>{detail.pull.head_sha?.slice(0,12)}</code></p><p>Base SHA: <code>{detail.pull.base_sha?.slice(0,12)}</code></p>
              <p>Mergeability: <strong>{detail.pull.mergeable === null ? "Checking / unavailable" : detail.pull.mergeable ? "No Git conflict reported" : "Conflicts reported"}</strong></p>
              <p>GitHub state: <strong>{detail.pull.merged ? "Merged" : detail.pull.state}</strong></p>
            </div>
            <h3 className="mb-3 text-sm font-semibold">Changed files ({detail.files.length})</h3>
            <div className="space-y-3">{detail.files.map((f) => <details key={f.filename} className="min-w-0 overflow-hidden rounded-xl border border-white/10" open={detail.files.length === 1}>
              <summary className="cursor-pointer break-words bg-white/[.04] px-3 py-3 text-sm"><strong>{f.filename}</strong><span className="ml-2 text-xs text-slate-400">{f.status} · <span className="text-emerald-300">+{f.additions}</span> / <span className="text-red-300">−{f.deletions}</span></span></summary>
              <div className="phoenix-diff-scroll" role="region" aria-label={`Diff for ${f.filename}`}>
                 {f.patch ? <pre className="phoenix-diff">{diffRows(f.patch).map((row) => <span key={row.index} className={`phoenix-diff-line is-${row.kind}`}><span className="phoenix-diff-marker">{row.kind === "addition" ? "+" : row.kind === "deletion" ? "−" : row.kind === "hunk" ? "@" : " "}</span><span>{row.line}</span></span>)}</pre> : <p className="phoenix-diff-empty">GitHub did not provide a text patch for this file. Binary files and very large diffs may not include inline patches.</p>}
               </div>
            </details>)}</div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button disabled={busy || alreadyMerged || detail.pull.state !== "open" || !detail.pull.head_sha} onClick={() => void act("approve_review", selected!)} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">Approve reviewed snapshot</button>
              <button disabled={busy || alreadyMerged || detail.pull.state !== "open"} onClick={() => void act("reject_review", selected!)} className="rounded-lg border border-red-400/40 px-4 py-2 text-sm text-red-200 disabled:opacity-40">Close / reject PR</button>
              <button disabled={busy || alreadyMerged || !currentApproval || detail.pull.state !== "open" || detail.pull.mergeable === false} onClick={() => void act("merge_review", selected!)} className="rounded-lg border border-white/15 px-4 py-2 text-sm disabled:opacity-40">Merge approved snapshot</button>
            </div>
            {!alreadyMerged && !currentApproval && <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Clock3 size={13}/> Approval is required for this exact head commit before Phoenix can merge.</p>}
            {detail.pull.mergeable === false && <p className="mt-2 flex items-center gap-2 text-xs text-amber-200"><AlertTriangle size={13}/> GitHub reports merge conflicts. Resolve them in the contributor branch before merging.</p>}
            <h3 className="mt-6 font-semibold">Review history</h3>
            <ol className="mt-2 space-y-2 text-xs text-slate-400">{detail.events.map((e) => <li key={e.id} className="border-l border-white/15 pl-3">{e.event_type.replaceAll("_"," ")} · {new Date(e.created_at).toLocaleString()}</li>)}</ol>
          </div>}
        </section>
      </div>
      <p className="mt-6 text-xs text-slate-500">GitHub is authoritative for pull-request state and merge status. Phoenix preserves its own review audit trail. Approvals are tied to the exact reviewed commit SHA.</p>
    </div>
  </main>;
}
