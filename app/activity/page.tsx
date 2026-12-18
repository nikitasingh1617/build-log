"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, Clock3, Inbox, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Activity = { id: string; project_id: string; actor_id: string | null; event_type: string; summary: string; metadata: Record<string, unknown>; created_at: string };
type Notice = { id: string; project_id: string | null; actor_id: string | null; event_type: string; title: string; body: string; href: string | null; created_at: string; read_at: string | null; dismissed_at: string | null };
type Project = { id: string; title: string };
type Profile = { id: string; username: string; full_name: string | null };

const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function ActivityPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [events, setEvents] = useState<Activity[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [projects, setProjects] = useState<Record<string, Project>>({});
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (uid: string) => {
    setLoading(true); setError("");
    const [eventResult, noticeResult] = await Promise.all([
      supabase.from("activity_events").select("id, project_id, actor_id, event_type, summary, metadata, created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("notifications").select("id, project_id, actor_id, event_type, title, body, href, created_at, read_at, dismissed_at").eq("recipient_id", uid).is("dismissed_at", null).order("created_at", { ascending: false }).limit(100),
    ]);
    if (eventResult.error) setError(eventResult.error.message);
    if (noticeResult.error) setError((current) => current ? `${current} · ${noticeResult.error!.message}` : noticeResult.error!.message);
    const eventRows = (eventResult.data || []) as Activity[];
    const noticeRows = (noticeResult.data || []) as Notice[];
    setEvents(eventRows); setNotices(noticeRows);
    const projectIds = [...new Set([...eventRows.map((e) => e.project_id), ...noticeRows.map((n) => n.project_id).filter((v): v is string => !!v)])];
    const personIds = [...new Set([...eventRows.map((e) => e.actor_id), ...noticeRows.map((n) => n.actor_id)].filter((v): v is string => !!v))];
    const [projectData, profileData] = await Promise.all([
      projectIds.length ? supabase.from("projects").select("id, title").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
      personIds.length ? supabase.from("profiles").select("id, username, full_name").in("id", personIds) : Promise.resolve({ data: [], error: null }),
    ]);
    setProjects(Object.fromEntries(((projectData.data || []) as Project[]).map((p) => [p.id, p])));
    setProfiles(Object.fromEntries(((profileData.data || []) as Profile[]).map((p) => [p.id, p])));
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      if (!data.user) { window.location.href = "/auth/login?next=/activity"; return; }
      setUserId(data.user.id); void load(data.user.id);
    });
    return () => { alive = false; };
  }, [supabase, load]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`phoenix-activity-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "activity_events" }, () => void load(userId))
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => void load(userId))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, userId, load]);

  const markRead = async (notice: Notice) => {
    if (!userId || notice.read_at) return;
    setBusy(notice.id);
    const { error: updateError } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", notice.id).eq("recipient_id", userId);
    if (updateError) setError(updateError.message); else setNotices((rows) => rows.map((n) => n.id === notice.id ? { ...n, read_at: new Date().toISOString() } : n));
    setBusy(null);
  };

  const markAllRead = async () => {
    if (!userId) return;
    setBusy("all");
    const now = new Date().toISOString();
    const { error: updateError } = await supabase.from("notifications").update({ read_at: now }).eq("recipient_id", userId).is("read_at", null).is("dismissed_at", null);
    if (updateError) setError(updateError.message); else setNotices((rows) => rows.map((n) => ({ ...n, read_at: n.read_at || now })));
    setBusy(null);
  };

  const unreadCount = notices.filter((n) => !n.read_at).length;
  const visibleNotices = notices.filter((n) => tab === "all" || !n.read_at);
  const actorName = (id: string | null) => id ? (profiles[id]?.full_name || profiles[id]?.username || "A builder") : "Phoenix";

  return <main className="min-h-screen px-4 py-8 sm:px-6 lg:px-10" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}>
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-6" style={{ borderColor: "var(--dash-border)" }}>
        <div><p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em]" style={{ color: "var(--pin-gold-soft)" }}><Sparkles size={14}/> Phoenix network</p><h1 className="text-3xl font-black tracking-tight sm:text-4xl">Activity Center</h1><p className="mt-2 max-w-xl text-sm" style={{ color: "var(--dash-muted)" }}>Project milestones, collaboration updates, and notifications that need your attention.</p></div>
        <div className="flex flex-wrap gap-2"><Link href="/messages" className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><Inbox size={16}/> Open Inbox</Link><button onClick={() => userId && void load(userId)} className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><RefreshCw size={15}/> Refresh</button></div>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><Bell size={18} className="mb-3"/><p className="text-2xl font-black">{unreadCount}</p><p className="text-xs" style={{ color: "var(--dash-muted)" }}>Unread notifications</p></div>
        <div className="rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><Sparkles size={18} className="mb-3"/><p className="text-2xl font-black">{events.length}</p><p className="text-xs" style={{ color: "var(--dash-muted)" }}>Visible activity events</p></div>
        <div className="rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><Clock3 size={18} className="mb-3"/><p className="text-sm font-bold">Live updates</p><p className="mt-1 text-xs" style={{ color: "var(--dash-muted)" }}>Realtime refresh when events arrive</p></div>
      </div>
      {error && <p role="alert" className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Your notifications</h2><p className="mt-1 text-xs" style={{ color: "var(--dash-muted)" }}>Private to your account.</p></div><div className="flex gap-2"><button onClick={() => setTab("all")} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${tab === "all" ? "border-amber-500/50 bg-amber-500/10" : ""}`} style={{ borderColor: tab === "all" ? undefined : "var(--dash-border)" }}>All</button><button onClick={() => setTab("unread")} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${tab === "unread" ? "border-amber-500/50 bg-amber-500/10" : ""}`} style={{ borderColor: tab === "unread" ? undefined : "var(--dash-border)" }}>Unread</button><button disabled={!unreadCount || busy === "all"} onClick={() => void markAllRead()} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40" style={{ borderColor: "var(--dash-border)" }}>{busy === "all" ? <Loader2 size={13} className="animate-spin"/> : <CheckCheck size={13}/>} Mark all read</button></div></div>
        {loading ? <div className="flex items-center gap-2 py-12 text-sm" style={{ color: "var(--dash-muted)" }}><Loader2 size={17} className="animate-spin"/> Loading your activity…</div> : visibleNotices.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center" style={{ borderColor: "var(--dash-border)" }}><Bell size={25} className="mx-auto mb-3 opacity-50"/><p className="font-semibold">{tab === "unread" ? "You're all caught up" : "No notifications yet"}</p><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>Collaboration requests and contribution updates will appear here.</p></div> : <div className="space-y-2">{visibleNotices.map((n) => <article key={n.id} className="flex min-w-0 items-start gap-3 rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><span className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-500"><Bell size={17}/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold">{n.title}</h3>{!n.read_at && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">NEW</span>}</div><p className="mt-1 break-words text-sm" style={{ color: "var(--dash-muted)" }}>{n.body}</p><p className="mt-2 text-[11px]" style={{ color: "var(--dash-muted)" }}>{dateLabel(n.created_at)}{n.project_id && projects[n.project_id] ? ` · ${projects[n.project_id].title}` : ""}</p><div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">{n.href && <Link href={n.href} onClick={() => void markRead(n)} style={{ color: "var(--pin-gold-soft)" }}>View update →</Link>}{!n.read_at && <button disabled={busy === n.id} onClick={() => void markRead(n)} style={{ color: "var(--pin-gold-soft)" }}>Mark read</button>}</div></div></article>)}</div>}
      </section>
      <section className="mt-10"><div className="mb-4"><h2 className="text-xl font-bold">Project activity</h2><p className="mt-1 text-xs" style={{ color: "var(--dash-muted)" }}>Public showcase activity and activity on projects you own or contributed to.</p></div>{loading ? null : events.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center text-sm" style={{ borderColor: "var(--dash-border)", color: "var(--dash-muted)" }}>No project activity yet. Publishing a project or collaborating will start the feed.</div> : <div className="relative space-y-3">{events.map((event) => <article key={event.id} className="flex min-w-0 gap-3 rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-500"><Sparkles size={17}/></span><div className="min-w-0 flex-1"><p className="break-words text-sm"><b>{actorName(event.actor_id)}</b> {event.summary}</p><p className="mt-1 text-xs" style={{ color: "var(--dash-muted)" }}>{projects[event.project_id]?.title || "Project"} · {dateLabel(event.created_at)}</p><Link href={`/project/${event.project_id}`} className="mt-2 inline-block text-xs font-semibold" style={{ color: "var(--pin-gold-soft)" }}>Open project →</Link></div></article>)}</div>}</section>
    </div>
  </main>;
}
