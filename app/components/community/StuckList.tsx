"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ago, Avatar, type Person } from "./shared";
import "./community.css";

type Stuck = { id: string; body: string; created_at: string; author: Person; project: { title: string } | null; replies: { id: string }[] };

export default function StuckList() {
  const [rows, setRows] = useState<Stuck[] | null>(null);
  useEffect(() => {
    void createClient().from("posts")
      .select("id, body, created_at, author:profiles!posts_author_id_fkey(username, full_name, avatar_url), project:projects(title), replies:post_replies(id)")
      .eq("kind", "stuck").is("solution_reply_id", null).order("created_at", { ascending: false }).limit(12)
      .then(({ data }) => setRows((data as unknown as Stuck[]) || []));
  }, []);
  return (
    <section className="cm-stuck">
      <h2>Stuck right now</h2>
      {!rows && <div className="cm-skeleton" aria-hidden />}
      {rows?.length === 0 && <p className="cm-empty">Nobody is stuck right now.</p>}
      <div className="cm-grid">
        {rows?.map((r) => (
          <Link key={r.id} className="cm-card cm-tile" href={`/stream?post=${r.id}`}>
            <p className="cm-who"><Avatar who={r.author} small /><b>{r.author?.full_name || r.author?.username}</b><small>{ago(r.created_at)}</small></p>
            {r.project && <small className="cm-on">on {r.project.title}</small>}
            <span>{r.body}</span>
            <em>{r.replies.length ? `${r.replies.length} ${r.replies.length === 1 ? "reply" : "replies"} · ` : "No replies yet · "}Help out →</em>
          </Link>
        ))}
      </div>
    </section>
  );
}
