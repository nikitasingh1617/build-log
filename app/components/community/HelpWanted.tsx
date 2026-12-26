"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import "./help.css";

type Task = { id: string; project_id: string; title: string; beginner: boolean; status: string; project: { title: string; github_language: string | null; author_id: string } | null };

// With projectId: that project's tasks, editable by its owner. Without: open tasks across the community.
export default function HelpWanted({ projectId, owner = false }: { projectId?: string; owner?: boolean }) {
  const [supabase] = useState(createClient);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [title, setTitle] = useState("");
  const [beginner, setBeginner] = useState(false);
  const [onlyBeginner, setOnlyBeginner] = useState(false);
  const [language, setLanguage] = useState("");
  const [uid, setUid] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUid(data.user?.id || null)); }, [supabase]);

  const load = useCallback(async () => {
    let query = supabase.from("help_tasks").select("*, project:projects(title, github_language, author_id)").eq("status", "open").order("created_at", { ascending: false }).limit(100);
    if (projectId) query = query.eq("project_id", projectId);
    if (onlyBeginner) query = query.eq("beginner", true);
    const { data, error: loadError } = await query;
    if (loadError) setError("Tasks could not load. Refresh to try again.");
    setTasks((data as unknown as Task[]) || []);
  }, [supabase, projectId, onlyBeginner]);
  useEffect(() => { void load(); }, [load]);

  async function take(task: Task) {
    setBusy(task.id);
    setError("");
    const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request", projectId: task.project_id, message: `I'd like to take this task: ${task.title}` }) }).catch(() => null);
    if (res?.ok) setSent((old) => [...old, task.id]);
    else setError((await res?.json().catch(() => null))?.error || "Could not send the request.");
    setBusy("");
  }

  async function run(key: string, action: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(key);
    setError("");
    const { error: actionError } = await action;
    if (actionError) setError(actionError.message);
    else await load();
    setBusy("");
    return !actionError;
  }

  if (projectId && !owner && !tasks?.length) return null;
  const languages = [...new Set((tasks || []).map((t) => t.project?.github_language).filter(Boolean) as string[])].sort();
  const shown = (tasks || []).filter((t) => !language || t.project?.github_language === language).slice(0, projectId ? 100 : 8);

  return (
    <section className={`hw${projectId ? " hw-project" : ""}`} aria-labelledby="hw-title">
      <header className="hw-head">
        <div>
          <h2 id="hw-title">Help wanted {shown.length > 0 && <span className="hw-count">{shown.length}</span>}</h2>
          <p>{owner ? "List small, clear jobs that another builder could pick up." : "Pick a task and send the owner a request."}</p>
        </div>
        {!projectId && (
          <div className="hw-filters">
            <button type="button" aria-pressed={onlyBeginner} onClick={() => setOnlyBeginner(!onlyBeginner)}>Beginner friendly</button>
            {languages.length > 0 && <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}><option value="">All languages</option>{languages.map((l) => <option key={l}>{l}</option>)}</select>}
          </div>
        )}
      </header>

      {owner && (
        <form className="hw-form" onSubmit={async (e) => { e.preventDefault(); if (await run("add", supabase.from("help_tasks").insert({ project_id: projectId, title: title.trim(), beginner }))) { setTitle(""); setBeginner(false); } }}>
          <input aria-label="New task" placeholder="Need help with… (e.g. a login page)" minLength={3} maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} />
          <button type="submit" className="hw-primary" disabled={busy === "add" || title.trim().length < 3}>{busy === "add" ? <Loader2 size={15} className="hw-spin" /> : <Plus size={15} />} Add task</button>
          <label><input type="checkbox" checked={beginner} onChange={(e) => setBeginner(e.target.checked)} /> Good for beginners</label>
        </form>
      )}

      {error && <p className="hw-error" role="alert">{error}</p>}
      {!tasks && <div className="hw-skeleton" aria-hidden />}
      {tasks && !shown.length && <p className="hw-empty">{onlyBeginner || language ? "No tasks match these filters." : owner ? "No open tasks. Add the first one above." : "No open tasks right now."}</p>}

      {shown.length > 0 && (
        <ul className="hw-list">
          {shown.map((task) => (
            <li key={task.id}>
              <div className="hw-task">
                <b>{task.title}</b>
                <span>
                  {!projectId && <Link href={`/project/${task.project_id}`}>{task.project?.title}</Link>}
                  {!projectId && task.project?.github_language && <em>{task.project.github_language}</em>}
                  {task.beginner && <em className="hw-tag">Beginner friendly</em>}
                </span>
              </div>
              {owner && <button type="button" className="hw-ghost" disabled={busy === task.id} onClick={() => void run(task.id, supabase.from("help_tasks").update({ status: "done" }).eq("id", task.id))}><Check size={14} /> Mark done</button>}
              {uid && task.project && task.project.author_id !== uid && (sent.includes(task.id)
                ? <span className="hw-sent" role="status"><Check size={14} /> Request sent</span>
                : <button type="button" className="hw-ghost" disabled={busy === task.id} onClick={() => void take(task)}>I&apos;ll take this</button>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
