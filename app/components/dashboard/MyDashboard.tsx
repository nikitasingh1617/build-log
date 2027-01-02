"use client";
// The signed-in person's own space: their work and what is waiting for them. Other people's work lives on Explore.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUp, Bookmark, CheckCircle2, Flame, Gamepad2, HandHelping, Inbox, MessageCircle, MessageSquare, PenLine, Plus, Users } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generatedCover, projectCover } from "@/lib/project-cover";
import WeekCard, { type Goal } from "../community/WeekCard";
import { shipWeek } from "../community/week";
import { ago, KINDS, type Person } from "../community/shared";
import "../community/community.css";
import "../community/hub.css";
import "./dashboard.css";

type Project = { id: string; title: string; tagline: string | null; description: string | null; thumbnail_url: string | null; author_id: string; collab_status: string | null };
type Post = { id: string; kind: string; body: string; created_at: string; replies: { id: string; author_id: string; body: string; created_at: string; author: Person }[]; reactions: { user_id: string }[] };
type Reply = { id: string; post_id: string; body: string; created_at: string };
type Task = { id: string; title: string; project_id: string };
type Data = {
  xp: number; name: string; handle: string; projects: Project[]; votes: { project_id: string; user_id: string; created_at: string | null }[];
  posts: Post[]; replies: Reply[]; goal: Goal | null; shipped: number; followers: number; following: number; saved: number;
  helping: Task[]; helped: number; offers: { task: { project_id: string; helper_id: string | null } | null }[]; requests: number; reviews: number; unreadReplies: number; tasks: number;
};

async function loadMine(db: SupabaseClient, uid: string): Promise<Data> {
  const [own, joined] = await Promise.all([
    db.from("projects").select("id, title, tagline, description, thumbnail_url, author_id, collab_status").eq("author_id", uid).order("created_at", { ascending: false }),
    db.from("collab_requests").select("project:projects(id, title, tagline, description, thumbnail_url, author_id, collab_status)").eq("requester_id", uid).eq("status", "approved"),
  ]);
  if (own.error) throw new Error(own.error.message);
  const mine = (own.data || []) as Project[];
  const projects = [...mine, ...((joined.data || []) as unknown as { project: Project | null }[]).flatMap((j) => j.project || [])];
  const ids = mine.map((p) => p.id);
  const count = { count: "exact" as const, head: true };
  const [profile, votes, posts, replies, goal, shipped, followers, following, saved, helping, helped, offers, requests, reviews, unread, tasks] = await Promise.all([
    db.from("profiles").select("username, full_name, rep_points").eq("id", uid).maybeSingle(),
    db.from("project_upvotes").select("*").in("project_id", ids).neq("user_id", uid),
    db.from("posts").select("id, kind, body, created_at, replies:post_replies(id, author_id, body, created_at, author:profiles!post_replies_author_id_fkey(username, full_name, avatar_url)), reactions:post_reactions(user_id)").eq("author_id", uid).order("created_at", { ascending: false }).limit(30),
    db.from("post_replies").select("id, post_id, body, created_at").eq("author_id", uid).order("created_at", { ascending: false }).limit(10),
    db.from("ship_goals").select("*").eq("user_id", uid).eq("week", shipWeek().start).maybeSingle(),
    db.from("ship_goals").select("id", count).eq("user_id", uid).not("shipped_at", "is", null),
    db.from("user_follows").select("follower_id", count).eq("following_id", uid),
    db.from("user_follows").select("following_id", count).eq("follower_id", uid),
    db.from("saved_posts").select("post_id", count).eq("user_id", uid),
    db.from("help_tasks").select("id, title, project_id").eq("helper_id", uid).eq("status", "open"),
    db.from("help_tasks").select("id", count).eq("helper_id", uid).eq("status", "done"),
    db.from("task_offers").select("task:help_tasks(project_id, helper_id)").neq("helper_id", uid).eq("status", "pending"),
    db.from("collab_requests").select("project_id").in("project_id", ids).eq("status", "pending"),
    db.from("change_requests").select("project_id").in("project_id", ids).eq("status", "open"),
    db.from("notifications").select("id", count).eq("recipient_id", uid).eq("event_type", "post_reply").is("read_at", null),
    db.from("help_tasks").select("id", count).in("project_id", ids).eq("status", "open"),
  ]);
  return {
    xp: profile.data?.rep_points || 0, handle: profile.data?.username || "", name: (profile.data?.full_name || profile.data?.username || "builder").split(" ")[0],
    projects, votes: votes.data || [], posts: (posts.data || []) as unknown as Post[], replies: replies.data || [],
    goal: goal.data, shipped: shipped.count || 0, followers: followers.count || 0, following: following.count || 0, saved: saved.count || 0,
    helping: helping.data || [], helped: helped.count || 0,
    offers: ((offers.data || []) as unknown as Data["offers"]).filter((o) => o.task && !o.task.helper_id && ids.includes(o.task.project_id)),
    requests: requests.data?.length || 0, reviews: reviews.data?.length || 0, unreadReplies: unread.count || 0, tasks: tasks.count || 0,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Cover({ project }: { project: Project }) {
  const [broken, setBroken] = useState(false);
  return <img src={broken ? generatedCover(project.id) : projectCover(project)} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

export default function MyDashboard({ db, uid, unread }: { db: SupabaseClient; uid: string; unread: number }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setData(await loadMine(db, uid)); } catch (e) { setError((e as Error).message); }
  }, [db, uid]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="db-empty"><p>Your dashboard could not load: {error}</p><button type="button" className="db-btn is-primary" onClick={() => void load()}>Try again</button></div>;
  if (!data) return <div className="db" aria-busy="true"><div className="db-skeleton" /><div className="db-skeleton" /></div>;

  const week = Date.now() - 7 * 86400000;
  const votesFor = (id: string) => data.votes.filter((v) => v.project_id === id);
  const replies = data.posts.flatMap((p) => p.replies.filter((r) => r.author_id !== uid).map((r) => ({ ...r, post: p }))).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 4);
  const activity = [
    ...data.posts.map((p) => ({ key: p.id, at: p.created_at, label: KINDS[p.kind]?.label || "Post", text: p.body, href: `/stream?post=${p.id}`, extra: `${plural(p.reactions.length, "reaction")} · ${p.replies.length === 1 ? "1 reply" : `${p.replies.length} replies`}` })),
    ...data.replies.map((r) => ({ key: r.id, at: r.created_at, label: "You replied", text: r.body, href: `/stream?post=${r.post_id}`, extra: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  const waiting = [
    { count: unread, label: "unread message", href: "/messages", Icon: MessageCircle },
    { count: data.offers.length, label: "offer to help you", href: data.offers[0] ? `/project/${data.offers[0].task!.project_id}#tasks` : "/notifications", Icon: HandHelping },
    { count: data.requests, label: "join request", href: "/notifications", Icon: Users },
    { count: data.reviews, label: "change to review", href: "/notifications", Icon: CheckCircle2 },
    { count: data.unreadReplies, label: "new reply notification", href: "/notifications", Icon: MessageSquare },
  ].filter((w) => w.count > 0);
  const hour = new Date().getHours();
  const stats: [string, number, string][] = [
    ["Projects", data.projects.length, "#my-projects"], ["Upvotes earned", data.votes.length, "#my-projects"], ["Posts", data.posts.length, "#my-activity"],
    ["Goals shipped", data.shipped, "/stream?view=week"], ["Tasks you finished", data.helped, "/stream?view=help"], ["XP", data.xp, "/leaderboard"],
  ];

  return (
    <div className="db">
      <header className="db-hero">
        <div>
          <span className="db-kicker">Your space</span>
          <h1>{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, {data.name}.</h1>
          <p>{waiting.length ? "Here is what needs you, and how your work is doing." : "Nothing is waiting on you. A good time to build."}</p>
        </div>
        <div className="db-actions">
          <Link href="/stream" className="db-btn"><PenLine size={15} /> Post an update</Link>
          <Link href="/submit" className="db-btn is-primary"><Plus size={15} /> Ship a project</Link>
        </div>
      </header>

      <div className="db-stats">{stats.map(([label, value, href]) => <a key={label} href={href}><b>{value}</b><span>{label}</span></a>)}</div>

      {waiting.length > 0 && <section className="db-needs" aria-label="Needs you">
        {waiting.map(({ count, label, href, Icon }) => <Link key={label} href={href}><Icon size={17} /><b>{count}</b><span>{count === 1 ? label : label.replace("offer", "offers").replace("message", "messages").replace("request", "requests").replace("change", "changes").replace("notification", "notifications")}</span><ArrowRight size={14} /></Link>)}
      </section>}

      <div className="db-columns">
        <div className="db-main">
          <section id="my-projects">
            <div className="db-head"><h2>Your projects</h2>{data.tasks > 0 && <span>{plural(data.tasks, "open task")} on your projects</span>}</div>
            {data.projects.length ? <div className="db-projects">
              {data.projects.map((p) => {
                const votes = votesFor(p.id), recent = votes.filter((v) => v.created_at && Date.parse(v.created_at) > week).length;
                return <article key={p.id} data-project={p.id}>
                  <Link href={`/project/${p.id}`} className="db-cover" aria-label={p.title}><Cover project={p} /></Link>
                  <div>
                    <h3><Link href={`/project/${p.id}`}>{p.title}</Link></h3>
                    <p><ArrowUp size={12} /> {votes.length}{recent > 0 && <em><Flame size={11} /> {recent} this week</em>}{p.author_id !== uid && <i>Collaborator</i>}</p>
                    <span><Link href={`/stream?project=${p.id}`}>Post update</Link>{p.author_id === uid && <Link href={`/project/${p.id}/edit`}>Edit</Link>}</span>
                  </div>
                </article>;
              })}
            </div> : <div className="db-empty"><p>You have not shared a project yet.</p><Link href="/submit" className="db-btn is-primary"><Plus size={14} /> Share your first</Link></div>}
          </section>

          {replies.length > 0 && <section className="db-panel">
            <div className="db-head"><h2>Replies to you</h2></div>
            {replies.map((r) => <Link key={r.id} href={`/stream?post=${r.post.id}`} className="db-row">
              <MessageSquare size={15} /><span><b>{r.author?.full_name || r.author?.username}: {r.body}</b><small>on “{r.post.body}”</small></span><time>{ago(r.created_at)}</time>
            </Link>)}
          </section>}

          <section id="my-activity" className="db-panel">
            <div className="db-head"><h2>Your activity</h2><Link href="/stream">Community <ArrowRight size={13} /></Link></div>
            {activity.length ? activity.map((a) => <Link key={a.key} href={a.href} className="db-row">
              <PenLine size={15} /><span><b>{a.text}</b><small>{a.label}{a.extra && ` · ${a.extra}`}</small></span><time>{ago(a.at)}</time>
            </Link>) : <p className="db-none">Your posts and replies will collect here.</p>}
          </section>
        </div>

        <aside className="db-side">
          <WeekCard db={db} uid={uid} goal={data.goal} projects={data.projects} last={null} onChange={load}
            onPost={(kind) => router.push(`/stream?kind_new=${kind}${data.goal?.project_id ? `&project=${data.goal.project_id}` : ""}`)} />
          {data.helping.length > 0 && <section className="db-panel">
            <div className="db-head"><h2>You are helping with</h2></div>
            {data.helping.map((t) => <Link key={t.id} href={`/project/${t.project_id}#tasks`} className="db-row"><HandHelping size={15} /><span><b>{t.title}</b></span><ArrowRight size={13} /></Link>)}
          </section>}
          <section className="db-panel">
            <div className="db-head"><h2>Your circle</h2></div>
            <Link href={`/profile/${encodeURIComponent(data.handle)}`} className="db-row db-circle"><Users size={15} /><span><b>{plural(data.followers, "follower")} · following {data.following}</b></span></Link>
            <Link href="/stream?view=saved" className="db-row"><Bookmark size={15} /><span><b>{plural(data.saved, "saved post")}</b></span></Link>
            <Link href="/messages" className="db-row"><Inbox size={15} /><span><b>Messages</b></span></Link>
            <Link href="/arcade" className="db-row"><Gamepad2 size={15} /><span><b>Take a break in the Arcade</b></span></Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
