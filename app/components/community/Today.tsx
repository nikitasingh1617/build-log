"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import "./community.css";

type Item = { id: string; title: string };
type Data = { xp: number; projects: Item[]; requests: number; reviews: number; replies: number };

export default function Today({ userId }: { userId: string }) {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    const db = createClient();
    void (async () => {
      const { data: projects } = await db.from("projects").select("id, title").eq("author_id", userId).order("created_at", { ascending: false });
      const ids = (projects || []).map((p) => p.id);
      const [profile, requests, reviews, replies] = await Promise.all([
        db.from("profiles").select("rep_points").eq("id", userId).maybeSingle(),
        db.from("collab_requests").select("project_id").in("project_id", ids).eq("status", "pending"),
        db.from("change_requests").select("project_id").in("project_id", ids).eq("status", "open"),
        db.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", userId).eq("event_type", "post_reply").is("read_at", null),
      ]);
      setData({ xp: profile.data?.rep_points || 0, projects: projects || [], requests: requests.data?.length || 0, reviews: reviews.data?.length || 0, replies: replies.count || 0 });
    })();
  }, [userId]);

  if (!data) return null;
  const waiting = [
    { count: data.requests, label: "Join requests", href: "/notifications" },
    { count: data.reviews, label: "To review", href: "/notifications" },
    { count: data.replies, label: "New replies", href: "/notifications" },
  ];
  return (
    <section className="cm-card cm-today">
      <div className="cm-head">
        <h2>Your day</h2>
        <span className="cm-pill">{data.xp} XP</span>
      </div>
      <div className="cm-stats">
        {waiting.map((w) => <Link key={w.label} href={w.href} className={w.count ? "hot" : undefined}><b>{w.count}</b><span>{w.label}</span></Link>)}
      </div>
      <ul className="cm-rows">
        {data.projects.slice(0, 3).map((p) => <li key={p.id}><Link href={`/project/${p.id}`}>{p.title}</Link><Link className="cm-action" href={`/stream?project=${p.id}`}>Post update</Link></li>)}
        {!data.projects.length && <li><span>Publish a project to start getting feedback.</span><Link className="cm-action" href="/submit">Publish</Link></li>}
      </ul>
    </section>
  );
}
