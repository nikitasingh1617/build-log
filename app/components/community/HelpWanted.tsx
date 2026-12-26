"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Task = { id: string; project_id: string; title: string; beginner: boolean; status: string; project: { title: string; github_language: string | null; author_id: string } | null };

// With projectId: that project's tasks, editable by its owner. Without: open tasks across the community.
export default function HelpWanted({ projectId, owner = false }: { projectId?: string; owner?: boolean }) {
  const [supabase] = useState(createClient);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [beginner, setBeginner] = useState(false);
  const [onlyBeginner, setOnlyBeginner] = useState(false);
  const [language, setLanguage] = useState("");
  const [uid, setUid] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setUid(data.user?.id || null)); }, [supabase]);

  async function take(task: Task) {
    const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request", projectId: task.project_id, message: `I'd like to take this task: ${task.title}` }) });
    const data = await res.json().catch(() => ({}));
    setSent((old) => ({ ...old, [task.id]: res.ok ? "Request sent ✓" : data.error || "Could not send the request." }));
  }

  const load = useCallback(async () => {
    let query = supabase.from("help_tasks").select("*, project:projects(title, github_language, author_id)").eq("status", "open").order("created_at", { ascending: false }).limit(100);
    if (projectId) query = query.eq("project_id", projectId);
    if (onlyBeginner) query = query.eq("beginner", true);
    const { data } = await query;
    setTasks((data as unknown as Task[]) || []);
  }, [supabase, projectId, onlyBeginner]);
  useEffect(() => { void load(); }, [load]);

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action;
    if (error) window.alert(error.message);
    await load();
  }

  if (projectId && !owner && !tasks.length) return null;
  const languages = [...new Set(tasks.map((t) => t.project?.github_language).filter(Boolean) as string[])].sort();
  const shown = tasks.filter((t) => !language || t.project?.github_language === language).slice(0, projectId ? 100 : 8);
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>Help wanted</b>
      {!projectId && <label style={{ display: "block" }}><input type="checkbox" checked={onlyBeginner} onChange={(e) => setOnlyBeginner(e.target.checked)} /> Beginner friendly only</label>}
      {!projectId && languages.length > 0 && <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}><option value="">All languages</option>{languages.map((l) => <option key={l}>{l}</option>)}</select>}
      {!tasks.length && <p>No open tasks yet.{!projectId && " Add one from your project page."}</p>}
      {shown.map((task) => (
        <p key={task.id}>
          {projectId ? task.title : <Link href={`/project/${task.project_id}`}>{task.title} · {task.project?.title}</Link>}
          {task.beginner && " · Beginner friendly"}
          {uid && task.project && task.project.author_id !== uid && (sent[task.id] ? <span role="status"> · {sent[task.id]}</span> : <button type="button" style={{ marginLeft: 8 }} onClick={() => void take(task)}>I&apos;ll take this</button>)}
          {owner && <button type="button" style={{ marginLeft: 8 }} onClick={() => void run(supabase.from("help_tasks").update({ status: "done" }).eq("id", task.id))}>Mark done</button>}
        </p>
      ))}
      {owner && (
        <form className="pin-form" onSubmit={(e) => { e.preventDefault(); void run(supabase.from("help_tasks").insert({ project_id: projectId, title: title.trim(), beginner })).then(() => setTitle("")); }}>
          <input aria-label="New task" placeholder="Need help with… (e.g. a login page)" minLength={3} maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} />
          <label><input type="checkbox" checked={beginner} onChange={(e) => setBeginner(e.target.checked)} /> Beginner friendly</label>
          <button className="pin-primary">Add task</button>
        </form>
      )}
    </section>
  );
}
