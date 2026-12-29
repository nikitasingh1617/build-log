"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import "./community.css";

type Project = { id: string; title: string; tagline: string | null };

export default function NeedsFeedback() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  useEffect(() => {
    const db = createClient();
    void (async () => {
      const { data: newest } = await db.from("projects").select("id, title, tagline").order("created_at", { ascending: false }).limit(30);
      const { data: posts, error } = await db.from("posts").select("project_id, kind, author_id, replies:post_replies(author_id)").in("project_id", (newest || []).map((p) => p.id));
      if (error) return setProjects([]);
      const heard = new Set((posts || []).filter((p) => p.kind === "review" || p.replies.some((r: { author_id: string }) => r.author_id !== p.author_id)).map((p) => p.project_id));
      setProjects((newest || []).filter((p) => !heard.has(p.id)).slice(0, 9));
    })();
  }, []);

  if (!projects) return <div className="cm-skeleton" aria-hidden />;
  if (!projects.length) return <p className="cm-empty">Every recent project has had a response.</p>;
  return (
    <div className="cm-grid">
      {projects.map((p) => (
        <Link key={p.id} className="cm-card cm-tile" href={`/project/${p.id}#feedback`}>
          <b>{p.title}</b>
          <span>{p.tagline || "No description yet."}</span>
          <em>Be the first to respond →</em>
        </Link>
      ))}
    </div>
  );
}
