"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>Your day · {data.xp} XP</b>
      <p>{data.requests + data.reviews + data.replies === 0 ? "Nothing is waiting on you." : <>Needs you: <Link href="/notifications">{data.requests} collaboration requests, {data.reviews} contributions to review, {data.replies} unread replies</Link></>}</p>
      {data.projects.slice(0, 3).map((p) => <p key={p.id}><Link href={`/project/${p.id}`}>{p.title}</Link> · <Link href={`/stream?project=${p.id}`}>Post an update →</Link></p>)}
      {!data.projects.length && <p><Link href="/submit">Publish your first project →</Link></p>}
    </section>
  );
}
