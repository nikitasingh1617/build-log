"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function NeedsFeedback() {
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    const db = createClient();
    void (async () => {
      const { data: newest } = await db.from("projects").select("id, title").order("created_at", { ascending: false }).limit(30);
      const { data: posts, error } = await db.from("posts").select("project_id, kind, author_id, replies:post_replies(author_id)").in("project_id", (newest || []).map((p) => p.id));
      if (error) return;
      const heard = new Set((posts || []).filter((p) => p.kind === "review" || p.replies.some((r) => r.author_id !== p.author_id)).map((p) => p.project_id));
      setProjects((newest || []).filter((p) => !heard.has(p.id)).slice(0, 4));
    })();
  }, []);
  if (!projects.length) return null;
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>No feedback yet: be the first</b>
      {projects.map((p) => <p key={p.id}><Link href={`/project/${p.id}`}>{p.title} →</Link></p>)}
    </section>
  );
}
