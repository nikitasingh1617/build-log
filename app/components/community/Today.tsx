"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import "./community.css";

type Item = { id: string; title: string };
type Task = { id: string; title: string; project_id: string; helper_id: string | null };
type Data = { xp: number; projects: Item[]; requests: number; reviews: number; replies: number; helping: Task[]; offers: { task: Task | null }[] };

export default function Today({ userId }: { userId: string }) {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    const db = createClient();
    void (async () => {
      const { data: projects } = await db.from("projects").select("id, title").eq("author_id", userId).order("created_at", { ascending: false });
      const ids = (projects || []).map((p) => p.id);
      const [profile, requests, reviews, replies, helping, offers] = await Promise.all([
        db.from("profiles").select("rep_points").eq("id", userId).maybeSingle(),
        db.from("collab_requests").select("project_id").in("project_id", ids).eq("status", "pending"),
        db.from("change_requests").select("project_id").in("project_id", ids).eq("status", "open"),
        db.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", userId).eq("event_type", "post_reply").is("read_at", null),
        db.from("help_tasks").select("id, title, project_id, helper_id").eq("helper_id", userId).eq("status", "open"),
        db.from("task_offers").select("task:help_tasks(id, title, project_id, helper_id)").neq("helper_id", userId).eq("status", "pending"),
      ]);
      setData({ xp: profile.data?.rep_points || 0, projects: projects || [], requests: requests.data?.length || 0, reviews: reviews.data?.length || 0, replies: replies.count || 0, helping: (helping.data || []) as Task[], offers: ((offers.data || []) as unknown as Data["offers"]).filter((o) => o.task && !o.task.helper_id) });
    })();
  }, [userId]);

  if (!data) return null;
  const waiting = [
    { count: data.offers.length, label: "Help offers", href: data.offers[0] ? `/project/${data.offers[0].task!.project_id}#tasks` : "/explore?view=help" },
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
        {data.helping.map((t) => <li key={t.id}><span>You&apos;re helping: {t.title}</span><Link className="cm-action" href={`/project/${t.project_id}#tasks`}>Open</Link></li>)}
        {data.projects.slice(0, 3).map((p) => <li key={p.id}><Link href={`/project/${p.id}`}>{p.title}</Link><Link className="cm-action" href={`/stream?project=${p.id}`}>Post update</Link></li>)}
        {!data.projects.length && <li><span>Publish a project to start getting feedback.</span><Link className="cm-action" href="/submit">Publish</Link></li>}
      </ul>
    </section>
  );
}
