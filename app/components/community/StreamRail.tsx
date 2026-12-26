"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Task = { id: string; project_id: string; title: string; beginner: boolean; project: { title: string } | null };
type Row = { id: string; kind: string; body: string; solution_reply_id: string | null; replies: { id: string; author: { username: string } | null }[] };

export default function StreamRail({ db }: { db: SupabaseClient }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    void db.from("posts").select("id, kind, body, solution_reply_id, replies:post_replies(id, author:profiles!post_replies_author_id_fkey(username))")
      .gte("created_at", since).or("kind.eq.shipped,solution_reply_id.not.is.null").order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setRows((data as unknown as Row[]) || []));
    void db.from("help_tasks").select("id, project_id, title, beginner, project:projects(title)").eq("status", "open").order("created_at", { ascending: false }).limit(4)
      .then(({ data }) => setTasks((data as unknown as Task[]) || []));
  }, [db]);
  const shipped = rows.filter((r) => r.kind === "shipped").slice(0, 3);
  const helpers = [...new Set(rows.map((r) => r.replies.find((x) => x.id === r.solution_reply_id)?.author?.username).filter(Boolean) as string[])];

  return (
    <aside className="st-rail">
      <section className="st-card">
        <h2>Shipped this week</h2>
        {shipped.map((r) => <Link key={r.id} className="st-line" href={`/stream?post=${r.id}`}><span className="st-clamp">{r.body}</span></Link>)}
        {!shipped.length && <p className="st-muted">Nothing yet. Ship something and claim this spot.</p>}
      </section>
      {helpers.length > 0 && (
        <section className="st-card">
          <h2>Problem solvers</h2>
          <div className="st-chips">{helpers.map((h) => <Link key={h} href={`/profile/${encodeURIComponent(h)}`}>@{h}</Link>)}</div>
        </section>
      )}
      <section className="st-card">
        <h2>Lend a hand</h2>
        {tasks.map((t) => <Link key={t.id} className="st-line" href={`/project/${t.project_id}`}><b>{t.title}</b><small>{t.project?.title}{t.beginner ? " · Beginner friendly" : ""}</small></Link>)}
        {!tasks.length && <p className="st-muted">No open tasks right now.</p>}
      </section>
    </aside>
  );
}
