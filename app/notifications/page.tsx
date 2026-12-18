"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, CheckCheck, ExternalLink, Inbox, Loader2, RefreshCw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Notice = { id: string; project_id: string | null; event_type: string; title: string; body: string; href: string | null; created_at: string; read_at: string | null; dismissed_at: string | null };
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [rows, setRows] = useState<Notice[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (uid: string) => {
    setLoading(true); setError("");
    const [{ data, error: loadError }, { data: preference }] = await Promise.all([
      supabase.from("notifications").select("id, project_id, event_type, title, body, href, created_at, read_at, dismissed_at").eq("recipient_id", uid).is("dismissed_at", null).order("created_at", { ascending: false }).limit(150),
      supabase.from("notification_preferences").select("enabled_categories,in_app_enabled").eq("user_id", uid).maybeSingle(),
    ]);
    if (loadError) setError(loadError.message);
    else {
      const categoryFor = (eventType: string) => eventType.includes("collab") ? "collaboration" : eventType.includes("change") || eventType.includes("contribution") || eventType.includes("pull") ? "contributions" : eventType.includes("message") ? "messages" : eventType.includes("announcement") ? "announcements" : eventType === "project_created" || eventType === "project_published" ? "project_published" : "project_updated";
      const categories = (preference?.enabled_categories || {}) as Record<string, boolean>;
      const visibleRows = preference?.in_app_enabled === false ? [] : (data || []).filter((n) => categories[categoryFor(n.event_type)] !== false);
      setRows(visibleRows as Notice[]);
    }
    setLoading(false);
  }, [supabase]);
  useEffect(() => { let live = true; supabase.auth.getUser().then(({ data }) => { if (!live) return; if (!data.user) { window.location.href = "/auth/login?next=/notifications"; return; } setUserId(data.user.id); void load(data.user.id); }); return () => { live = false; }; }, [supabase, load]);
  useEffect(() => { if (!userId) return; const channel = supabase.channel(`phoenix-notifications-${userId}`).on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => void load(userId)).subscribe(); return () => { void supabase.removeChannel(channel); }; }, [supabase, userId, load]);
  const update = async (id: string, patch: { read_at?: string; dismissed_at?: string }) => { if (!userId) return; setBusy(id); const { error: updateError } = await supabase.from("notifications").update(patch).eq("id", id).eq("recipient_id", userId); if (updateError) setError(updateError.message); else setRows((old) => old.map((n) => n.id === id ? { ...n, ...patch } : n).filter((n) => !n.dismissed_at)); setBusy(null); };
  const markAll = async () => { if (!userId) return; setBusy("all"); const now = new Date().toISOString(); const { error: updateError } = await supabase.from("notifications").update({ read_at: now }).eq("recipient_id", userId).is("read_at", null).is("dismissed_at", null); if (updateError) setError(updateError.message); else setRows((old) => old.map((n) => ({ ...n, read_at: n.read_at || now }))); setBusy(null); };
  const unread = rows.filter((n) => !n.read_at).length;
  const visible = rows.filter((n) => filter === "all" || !n.read_at);
  return <main className="min-h-screen px-4 py-8 sm:px-6 lg:px-10" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}><div className="mx-auto max-w-4xl">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6" style={{ borderColor: "var(--dash-border)" }}><div><p className="mb-2 text-xs font-bold uppercase tracking-[.18em]" style={{ color: "var(--pin-gold-soft)" }}>Your Phoenix account</p><h1 className="text-3xl font-black sm:text-4xl">Notifications</h1><p className="mt-2 text-sm" style={{ color: "var(--dash-muted)" }}>Personal alerts for projects you follow and activity involving you.</p></div><div className="flex gap-2"><Link href="/updates" className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><ExternalLink size={15}/> All updates</Link><Link href="/messages" className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><Inbox size={15}/> Inbox</Link></div></header>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><Bell size={18}/><b>{unread} unread</b></div><div className="flex gap-2"><button onClick={() => setFilter("all")} className="rounded-lg border px-3 py-2 text-xs font-semibold" style={{ borderColor: "var(--dash-border)", background: filter === "all" ? "var(--dash-panel)" : "transparent" }}>All</button><button onClick={() => setFilter("unread")} className="rounded-lg border px-3 py-2 text-xs font-semibold" style={{ borderColor: "var(--dash-border)", background: filter === "unread" ? "var(--dash-panel)" : "transparent" }}>Unread</button><button disabled={!unread || busy === "all"} onClick={() => void markAll()} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40" style={{ borderColor: "var(--dash-border)" }}><CheckCheck size={14}/> Mark all read</button><button onClick={() => userId && void load(userId)} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--dash-border)" }} aria-label="Refresh"><RefreshCw size={14}/></button></div></div>
    {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    <section className="mt-5 space-y-2">{loading ? <div className="flex items-center gap-2 py-12 text-sm" style={{ color: "var(--dash-muted)" }}><Loader2 size={17} className="animate-spin"/> Loading notifications…</div> : visible.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center" style={{ borderColor: "var(--dash-border)" }}><Bell size={26} className="mx-auto mb-3 opacity-50"/><h2 className="font-bold">{filter === "unread" ? "You're all caught up" : "No notifications yet"}</h2><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>Updates for your projects and followed projects will appear here.</p><Link href="/updates" className="mt-4 inline-block text-sm font-bold" style={{ color: "var(--pin-gold-soft)" }}>Explore updates →</Link></div> : visible.map((n) => <article key={n.id} className="flex min-w-0 items-start gap-3 rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}><span className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-500"><Bell size={17}/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">{n.title}</h2>{!n.read_at && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-500">NEW</span>}</div>{n.body && <p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>{n.body}</p>}<p className="mt-2 text-xs" style={{ color: "var(--dash-muted)" }}>{dateLabel(n.created_at)}</p><div className="mt-2 flex flex-wrap gap-3">{n.href && <Link href={n.href} onClick={() => { if (!n.read_at) void update(n.id, { read_at: new Date().toISOString() }); }} className="text-xs font-bold" style={{ color: "var(--pin-gold-soft)" }}>Open →</Link>}{!n.read_at && <button disabled={busy === n.id} onClick={() => void update(n.id, { read_at: new Date().toISOString() })} className="text-xs font-semibold disabled:opacity-50">Mark read</button>}<button disabled={busy === n.id} onClick={() => void update(n.id, { dismissed_at: new Date().toISOString() })} className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--dash-muted)" }}><X size={12}/> Dismiss</button></div></div></article>)}</section>
  </div></main>;
}
