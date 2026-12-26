"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Row = { id: string; kind: string; body: string; solution_reply_id: string | null; replies: { id: string; author: { username: string } | null }[] };

export default function WeeklyWrap() {
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(0);
  useEffect(() => {
    const db = createClient();
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    void db.from("posts").select("id, kind, body, solution_reply_id, replies:post_replies(id, author:profiles!post_replies_author_id_fkey(username))")
      .gte("created_at", since).or("kind.eq.shipped,solution_reply_id.not.is.null").order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setRows((data as unknown as Row[]) || []));
    void db.from("help_tasks").select("id", { count: "exact", head: true }).eq("status", "open").then(({ count }) => setOpen(count || 0));
  }, []);
  const shipped = rows.filter((r) => r.kind === "shipped");
  const helpers = [...new Set(rows.filter((r) => r.solution_reply_id).map((r) => r.replies.find((x) => x.id === r.solution_reply_id)?.author?.username).filter(Boolean))];
  if (!shipped.length && !helpers.length && !open) return null;
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>This week in Phoenix</b>
      {shipped.slice(0, 3).map((r) => <p key={r.id}>🚀 <Link href={`/stream?post=${r.id}`}>{r.body.slice(0, 80)}</Link></p>)}
      {helpers.length > 0 && <p>🛠️ Solved problems: {helpers.map((h) => `@${h}`).join(", ")}</p>}
      {open > 0 && <p>🙌 <Link href="/explore">{open} open tasks need help</Link></p>}
    </section>
  );
}
