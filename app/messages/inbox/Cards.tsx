"use client";

import { projectCover } from "@/lib/project-cover";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, CircleDot, Code2, Eye, Hammer, Megaphone, UserPlus } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Project } from "./types";

export type CardContext = { db: SupabaseClient; userId: string; projects: Project[]; onPreview: (id: string) => void };

/** Whether this person can ask to join, is already in, or owns the project. */
function useCollaboration(db: SupabaseClient, userId: string, project?: Project) {
  const [status, setStatus] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!project || project.author_id === userId) return;
    const { data } = await db.from("collab_requests").select("status").eq("project_id", project.id).eq("requester_id", userId).limit(1);
    setStatus(data?.[0]?.status ?? null);
  }, [db, project?.id, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  return { status, reload: load };
}

function ProjectCard({ ctx, project }: { ctx: CardContext; project: Project }) {
  const owner = project.author_id === ctx.userId;
  const { status, reload } = useCollaboration(ctx.db, ctx.userId, project);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = !!project.github_repo_url && (project.sharing_mode === "open_source" || project.collab_status === "open");
  const member = owner || status === "approved";

  async function request() {
    setBusy(true); setError("");
    const response = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request", projectId: project.id, message: note }) }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    setBusy(false);
    if (!response?.ok) return setError(data?.error || "Could not send the request.");
    setAsking(false);
    await reload();
  }

  return <article className="ibx-card">
    {<button type="button" className="ibx-card-image" onClick={() => ctx.onPreview(project.id)} aria-label={`Preview ${project.title}`}><img src={projectCover(project)} alt="" loading="lazy" /></button>}
    <div className="ibx-card-body">
      <span className="ibx-card-kicker"><Code2 size={12} /> Phoenix project{project.sharing_mode === "open_source" ? " · Open source" : ""}</span>
      <h4>{project.title}</h4>
      {project.tagline && <p>{project.tagline}</p>}
      <div className="ibx-card-actions">
        <button type="button" onClick={() => ctx.onPreview(project.id)}><Eye size={13} /> Preview</button>
        <a href={`/project/${project.id}`}>{member && project.github_repo_url ? <><Hammer size={13} /> Open workspace</> : <><ArrowUpRight size={13} /> Open</>}</a>
        {!member && open && (status === "pending" ? <span><CircleDot size={13} /> Request sent</span>
          : <button type="button" className="is-primary" onClick={() => setAsking((v) => !v)} aria-expanded={asking}><UserPlus size={13} /> Collaborate</button>)}
        {status === "approved" && <span className="is-good"><CheckCircle2 size={13} /> Collaborator</span>}
      </div>
      {asking && <form className="ibx-card-form" onSubmit={(e) => { e.preventDefault(); void request(); }}>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="What would you like to help with?" aria-label="Message to the project owner" autoFocus />
        <button type="submit" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
      </form>}
      {error && <p className="ibx-error" role="alert">{error}</p>}
    </div>
  </article>;
}

type Task = { id: string; title: string; beginner: boolean | null; status: string; helper_id: string | null; project_id: string };

function TaskCard({ ctx, project, taskId }: { ctx: CardContext; project?: Project; taskId: string }) {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [offer, setOffer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const [t, o] = await Promise.all([
      ctx.db.from("help_tasks").select("id,title,beginner,status,helper_id,project_id").eq("id", taskId).maybeSingle(),
      ctx.db.from("task_offers").select("status").eq("task_id", taskId).eq("helper_id", ctx.userId).maybeSingle(),
    ]);
    setTask((t.data as Task) ?? null);
    setOffer(o.data?.status ?? null);
  }, [ctx.db, ctx.userId, taskId]);
  useEffect(() => { void load(); }, [load]);
  const owner = project?.author_id === ctx.userId;

  async function run(request: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true); setError("");
    const { error: failure } = await request;
    if (failure) setError(failure.message); else await load();
    setBusy(false);
  }

  if (task === undefined) return <article className="ibx-card is-loading" aria-busy="true"><div className="ibx-card-body">Loading task…</div></article>;
  if (!task) return <article className="ibx-card"><div className="ibx-card-body"><p>This task is no longer available.</p></div></article>;
  const done = task.status === "done";
  const mine = task.helper_id === ctx.userId;
  return <article className="ibx-card">
    <div className="ibx-card-body">
      <span className="ibx-card-kicker">{done ? <CheckCircle2 size={12} /> : <CircleDot size={12} />} Task · {project?.title || "Project"}</span>
      <h4>{task.title}</h4>
      <p>{done ? "Completed" : mine ? "You're on this task" : task.helper_id ? "Someone is on it" : "Open for help"}{task.beginner ? " · Beginner friendly" : ""}</p>
      <div className="ibx-card-actions">
        {!owner && !done && !task.helper_id && (offer === "pending" ? <span><CircleDot size={13} /> Offer sent</span> : offer === "declined" ? <span>Offer not accepted</span>
          : <button type="button" className="is-primary" disabled={busy} onClick={() => void run(ctx.db.rpc("offer_help", { p_task: task.id, p_note: "" }))}><UserPlus size={13} /> Offer help</button>)}
        {(mine || (owner && task.helper_id)) && !done && <button type="button" disabled={busy} onClick={() => void run(ctx.db.rpc("release_task", { p_task: task.id }))}>Release task</button>}
        {owner && <button type="button" disabled={busy} onClick={() => void run(ctx.db.from("help_tasks").update({ status: done ? "open" : "done" }).eq("id", task.id))}>{done ? "Reopen" : "Mark done"}</button>}
        {project && <a href={`/project/${project.id}`}><ArrowUpRight size={13} /> Open project</a>}
      </div>
      {error && <p className="ibx-error" role="alert">{error}</p>}
    </div>
  </article>;
}

function UpdateCard({ ctx, project, updateId }: { ctx: CardContext; project?: Project; updateId: string }) {
  const [event, setEvent] = useState<{ summary: string; created_at: string } | null | undefined>(undefined);
  useEffect(() => { void ctx.db.from("activity_events").select("summary,created_at").eq("id", updateId).maybeSingle().then(({ data }) => setEvent(data ?? null)); }, [ctx.db, updateId]);
  return <article className="ibx-card">
    <div className="ibx-card-body">
      <span className="ibx-card-kicker"><Megaphone size={12} /> Update · {project?.title || "Project"}</span>
      <h4>{event === undefined ? "Loading update…" : event?.summary || "This update is no longer available."}</h4>
      {event && <p>{new Date(event.created_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</p>}
      {project && <div className="ibx-card-actions">
        <button type="button" onClick={() => ctx.onPreview(project.id)}><Eye size={13} /> Preview</button>
        <a href={`/project/${project.id}`}><ArrowUpRight size={13} /> Open project</a>
      </div>}
    </div>
  </article>;
}

export default function ShareCard({ ctx, projectId, kind, itemId }: { ctx: CardContext; projectId: string; kind?: string; itemId?: string }) {
  const project = ctx.projects.find((p) => p.id === projectId);
  if (kind === "task" && itemId) return <TaskCard ctx={ctx} project={project} taskId={itemId} />;
  if (kind === "update" && itemId) return <UpdateCard ctx={ctx} project={project} updateId={itemId} />;
  if (project) return <ProjectCard ctx={ctx} project={project} />;
  return <article className="ibx-card"><div className="ibx-card-body"><p>This project is no longer available.</p><a href={`/project/${projectId}`}>Open link</a></div></article>;
}
