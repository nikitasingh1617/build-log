"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Task = { id: string; project_id: string; title: string; beginner: boolean; status: string; project: { title: string } | null };

// With projectId: that project's tasks, editable by its owner. Without: open tasks across the community.
export default function HelpWanted({ projectId, owner = false }: { projectId?: string; owner?: boolean }) {
  const [supabase] = useState(createClient);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [beginner, setBeginner] = useState(false);
  const [onlyBeginner, setOnlyBeginner] = useState(false);

  const load = useCallback(async () => {
    let query = supabase.from("help_tasks").select("*, project:projects(title)").eq("status", "open").order("created_at", { ascending: false }).limit(projectId ? 50 : 8);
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
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>Help wanted</b>
      {!projectId && <label style={{ display: "block" }}><input type="checkbox" checked={onlyBeginner} onChange={(e) => setOnlyBeginner(e.target.checked)} /> Beginner friendly only</label>}
      {!tasks.length && <p>No open tasks yet.{!projectId && " Add one from your project page."}</p>}
      {tasks.map((task) => (
        <p key={task.id}>
          {projectId ? task.title : <Link href={`/project/${task.project_id}`}>{task.title} · {task.project?.title}</Link>}
          {task.beginner && " · Beginner friendly"}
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
