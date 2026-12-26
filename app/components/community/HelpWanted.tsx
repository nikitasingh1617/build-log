"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ago, type Person } from "./shared";
import "./help.css";

type Offer = { id: string; helper_id: string; note: string; status: string; helper: Person };
type Task = {
  id: string; project_id: string; title: string; beginner: boolean; created_at: string; helper_id: string | null; helper: Person;
  project: { title: string; github_language: string | null; author_id: string } | null; offers: Offer[];
};
const SELECT = "*, project:projects(title, github_language, author_id), helper:profiles!help_tasks_helper_id_fkey(username), offers:task_offers(id, helper_id, note, status, helper:profiles!task_offers_helper_id_fkey(username))";

// With projectId: that project's tasks, managed by its owner. Without: open tasks across the community.
export default function HelpWanted({ projectId, owner = false }: { projectId?: string; owner?: boolean }) {
  const [db] = useState(createClient);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [uid, setUid] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [beginner, setBeginner] = useState(false);
  const [onlyBeginner, setOnlyBeginner] = useState(false);
  const [language, setLanguage] = useState("");
  const [writing, setWriting] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { void db.auth.getUser().then(({ data }) => setUid(data.user?.id || null)); }, [db]);

  const load = useCallback(async () => {
    let query = db.from("help_tasks").select(SELECT).eq("status", "open").order("created_at", { ascending: false }).limit(100);
    if (projectId) query = query.eq("project_id", projectId);
    if (onlyBeginner) query = query.eq("beginner", true);
    const { data, error: loadError } = await query;
    if (loadError) { setError("Tasks could not load. Refresh to try again."); return setTasks([]); }
    const rows = data as unknown as Task[];
    setTasks(rows);
    const ids = [...new Set(rows.flatMap((t) => t.project?.author_id || []))];
    if (!ids.length) return;
    const people = await db.from("profiles").select("id, username").in("id", ids);
    setOwners(Object.fromEntries((people.data || []).map((p) => [p.id, p.username])));
  }, [db, projectId, onlyBeginner]);
  useEffect(() => { void load(); }, [load]);

  // Notification links end in #tasks; the section only exists once tasks have loaded.
  useEffect(() => { if (tasks && projectId && window.location.hash === "#tasks") document.getElementById("tasks")?.scrollIntoView(); }, [tasks, projectId]);

  async function run(key: string, action: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(key);
    setError("");
    const { error: failed } = await action;
    if (failed) setError(failed.message);
    await load();
    setBusy("");
    return !failed;
  }

  if (projectId && !owner && !tasks?.length) return null;
  const languages = [...new Set((tasks || []).map((t) => t.project?.github_language).filter(Boolean) as string[])].sort();
  const shown = (tasks || []).filter((t) => !language || t.project?.github_language === language);

  function visitorActions(task: Task) {
    const mine = task.offers.find((o) => o.helper_id === uid);
    if (task.helper_id === uid) return <button type="button" className="hw-ghost" disabled={busy === task.id} onClick={() => void run(task.id, db.rpc("release_task", { p_task: task.id }))}>Give it up</button>;
    if (task.helper_id) return null;
    if (!uid) return <a className="hw-ghost" href={`/auth/login?next=${projectId ? `/project/${projectId}` : "/explore"}`}>Sign in to help</a>;
    if (mine) return <span className="hw-state">{mine.status === "declined" ? "Not accepted" : "Offer sent, waiting for owner"}</span>;
    if (writing === task.id) return null;
    return <button type="button" className="hw-ghost" onClick={() => { setWriting(task.id); setNote(""); }}>Offer to help</button>;
  }

  return (
    <section id={projectId ? "tasks" : undefined} className={`hw${projectId ? " hw-project" : ""}`} aria-labelledby="hw-title">
      <header className="hw-head">
        <div>
          <h2 id="hw-title">{projectId ? "Help wanted" : "Open tasks"} {shown.length > 0 && <span className="hw-count">{shown.length}</span>}</h2>
          <p>{owner ? "Add a small job. You choose who works on it." : "Offer to help, and the owner accepts."}</p>
        </div>
        {!projectId && (
          <div className="hw-filters">
            <button type="button" aria-pressed={onlyBeginner} onClick={() => setOnlyBeginner(!onlyBeginner)}>Beginner friendly</button>
            {languages.length > 0 && <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}><option value="">All languages</option>{languages.map((l) => <option key={l}>{l}</option>)}</select>}
          </div>
        )}
      </header>

      {owner && (
        <form className="hw-form" onSubmit={async (e) => { e.preventDefault(); if (await run("add", db.from("help_tasks").insert({ project_id: projectId, title: title.trim(), beginner }))) { setTitle(""); setBeginner(false); } }}>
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
                  {!projectId && <><Link href={`/project/${task.project_id}#tasks`}>{task.project?.title}</Link>{owners[task.project?.author_id || ""] && <em>by @{owners[task.project!.author_id]}</em>}</>}
                  {!projectId && task.project?.github_language && <em>{task.project.github_language}</em>}
                  <em>{ago(task.created_at)}</em>
                  {task.beginner && <em className="hw-tag">Beginner friendly</em>}
                  {task.helper_id && <em className="hw-tag hw-taken">{task.helper_id === uid ? "You're on this" : `@${task.helper?.username} is on it`}</em>}
                </span>
              </div>
              {owner ? (
                <>
                  {task.helper_id && <button type="button" className="hw-ghost" disabled={busy === task.id} onClick={() => void run(task.id, db.rpc("release_task", { p_task: task.id }))}>Unassign</button>}
                  <button type="button" className="hw-ghost" disabled={busy === task.id} onClick={() => void run(task.id, db.from("help_tasks").update({ status: "done" }).eq("id", task.id))}><Check size={14} /> Mark done</button>
                </>
              ) : (task.project?.author_id !== uid || !uid) && visitorActions(task)}
              {writing === task.id && (
                <form className="hw-offer" onSubmit={async (e) => { e.preventDefault(); if (await run(task.id, db.rpc("offer_help", { p_task: task.id, p_note: note }))) setWriting(""); }}>
                  <input autoFocus aria-label="Message to owner" placeholder="How would you do it? (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                  <button type="submit" className="hw-primary" disabled={busy === task.id}>Send offer</button>
                  <button type="button" className="hw-ghost" onClick={() => setWriting("")}>Cancel</button>
                </form>
              )}
              {owner && !task.helper_id && task.offers.filter((o) => o.status === "pending").map((o) => (
                <div key={o.id} className="hw-request">
                  <p><Link href={`/profile/${encodeURIComponent(o.helper?.username || "")}`}>@{o.helper?.username}</Link> wants to help{o.note && <span>“{o.note}”</span>}</p>
                  <button type="button" className="hw-primary" disabled={busy === o.id} onClick={() => void run(o.id, db.rpc("answer_offer", { p_offer: o.id, p_accept: true }))}>Accept</button>
                  <button type="button" className="hw-ghost" disabled={busy === o.id} onClick={() => void run(o.id, db.rpc("answer_offer", { p_offer: o.id, p_accept: false }))}>Decline</button>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
