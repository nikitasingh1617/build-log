"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, GitPullRequest, RefreshCw, ShieldCheck } from "lucide-react";

type ReviewEvent = { id: number; event_type: string; payload: Record<string, unknown>; created_at: string };
type Review = {
  id: string; pr_number: number; target_branch: string; submitted_head_sha: string;
  original_base_sha: string; change: { title: string; pr_url: string; status: string } | null;
  events: ReviewEvent[];
};
type Detail = {
  pull: { state: string; merged: boolean; head_sha: string; base_sha: string; base_ref: string };
  files: { filename: string; status: string; additions: number; deletions: number; patch: string }[];
  events: ReviewEvent[];
};

async function api(projectId: string, body: Record<string, unknown>) {
  const response = await fetch("/api/collab", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, ...body }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The Review Center request failed.");
  return result;
}

export default function ReviewCenter({ projectId, projectTitle }: { projectId: string; projectTitle: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const data = await api(projectId, { action: "review_list" });
      setReviews(data.reviews || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load review history."); }
    finally { setBusy(false); }
  }, [projectId]);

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
      setNotice(action === "approve_review" ? "Snapshot approved. Merge is a separate action." : action === "merge_review" ? "GitHub reports that the contribution was merged." : "Contribution rejected.");
      setSelected(null); setDetail(null); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Review action failed."); if (selected) await inspect(selected); }
    finally { setBusy(false); }
  };

  const statusFor = (events: ReviewEvent[]) => {
    const last = [...events].reverse().find((e) => e.event_type !== "merge_failed");
    if (last?.event_type === "merged") return "Merged";
    if (last?.event_type === "rejected") return "Rejected";
    if (last?.event_type === "invalidated") return "Needs fresh review";
    if (last?.event_type === "approved") return "Approved · awaiting merge";
    if (events[events.length - 1]?.event_type === "merge_failed") return "Merge failed";
    return "Pending review";
  };

  return <main className="min-h-screen bg-[#0b0d12] text-slate-100">
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-7">
      <Link href={`/project/${projectId}`} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to project</Link>
      <header className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-300">Phoenix · Owner workspace</p>
          <h1 className="mt-2 text-3xl font-black">Review Center</h1>
          <p className="mt-2 text-slate-400">Incoming contributions for <strong className="text-slate-200">{projectTitle}</strong>.</p>
        </div>
        <button onClick={() => void refresh()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50"><RefreshCw size={15}/> Refresh inbox</button>
      </header>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
          <div className="flex items-center justify-between"><h2 className="font-bold">Incoming contributions</h2><span className="rounded-full bg-orange-400/10 px-2.5 py-1 text-xs text-orange-200">{reviews.length} total</span></div>
          {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}
          {!reviews.length && !busy && <div className="py-12 text-center"><GitPullRequest className="mx-auto text-slate-500" size={30}/><p className="mt-3 font-semibold">No submitted contributions yet</p><p className="mt-1 text-sm text-slate-500">New pull requests submitted through Phoenix will appear here.</p></div>}
          <div className="mt-3 space-y-3">
            {reviews.map((r) => <article key={r.id} className={`rounded-xl border p-3 ${selected === r.id ? "border-orange-300/50 bg-orange-300/[.06]" : "border-white/10 bg-black/10"}`}>
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{r.change?.title || `Pull request #${r.pr_number}`}</h3><p className="mt-1 text-xs text-slate-400">PR #{r.pr_number} · target {r.target_branch}</p></div><span className="text-right text-xs text-slate-300">{statusFor(r.events)}</span></div>
              <div className="mt-3 flex flex-wrap gap-2"><button onClick={() => void inspect(r.id)} className="rounded-lg bg-orange-300 px-3 py-2 text-xs font-bold text-slate-950">Inspect contribution</button>{r.change?.pr_url && <a href={r.change.pr_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs">GitHub PR <ExternalLink size={12}/></a>}</div>
            </article>)}
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
          <h2 className="font-bold">File-by-file review</h2>
          {!selected && <div className="py-16 text-center text-sm text-slate-500"><ShieldCheck className="mx-auto mb-3" size={30}/>Select a contribution to inspect its exact changes.</div>}
          {selected && busy && <p className="py-8 text-sm text-slate-400">Loading GitHub review details…</p>}
          {detail && <div className="mt-4">
            <div className="mb-4 rounded-xl bg-black/20 p-3 text-xs text-slate-300">Head <code>{detail.pull.head_sha?.slice(0,12)}</code> · Original base <code>{detail.pull.base_sha?.slice(0,12)}</code> · Target <code>{detail.pull.base_ref}</code></div>
            <div className="space-y-3">{detail.files.map((f) => <details key={f.filename} className="overflow-hidden rounded-xl border border-white/10" open={detail.files.length === 1}>
              <summary className="cursor-pointer bg-white/[.04] px-3 py-3 text-sm"><strong>{f.filename}</strong><span className="ml-2 text-xs text-slate-400">{f.status} · <span className="text-emerald-300">+{f.additions}</span> / <span className="text-red-300">−{f.deletions}</span></span></summary>
              <pre className="max-h-[420px] overflow-auto whitespace-pre bg-[#090b10] p-3 text-xs leading-5 text-slate-200">{f.patch || "GitHub did not provide a text patch for this file."}</pre>
            </details>)}</div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button disabled={busy || !selected || detail.pull.state !== "open"} onClick={() => { if (selected) void act("approve_review", selected); }} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40">Approve snapshot</button>
              <button disabled={busy || !selected || detail.pull.state !== "open"} onClick={() => { if (selected) void act("reject_review", selected); }} className="rounded-lg border border-red-400/40 px-4 py-2 text-sm text-red-200 disabled:opacity-40">Reject</button>
              <button disabled={busy || !selected || detail.pull.state !== "open"} onClick={() => { if (selected) void act("merge_review", selected); }} className="rounded-lg border border-white/15 px-4 py-2 text-sm disabled:opacity-40">Merge approved snapshot</button>
            </div>
            <h3 className="mt-6 font-semibold">Review history</h3>
            <ol className="mt-2 space-y-2 text-xs text-slate-400">{detail.events.map((e) => <li key={e.id} className="border-l border-white/15 pl-3">{e.event_type.replaceAll("_"," ")} · {new Date(e.created_at).toLocaleString()}</li>)}</ol>
          </div>}
        </section>
      </div>
      <p className="mt-6 text-xs text-slate-500">Approvals are bound to the reviewed snapshot. If the contribution or target branch changes, Phoenix requires a fresh approval. GitHub remains the source of truth for pull requests and merges.</p>
    </div>
  </main>;
}
