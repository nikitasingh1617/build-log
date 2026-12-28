"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { categoryFor } from "@/lib/notification-rules";

type Offer = { id: string; helper_id: string; task: { project_id: string; title: string } | null };
type Notice = { id: string; actor_id: string | null; project_id: string | null; event_type: string; title: string; body: string; href: string | null; created_at: string; read_at: string | null; dismissed_at: string | null };
const isToday = (value: string) => new Date(value).toDateString() === new Date().toDateString();
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [rows, setRows] = useState<Notice[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const load = useCallback(async (uid: string) => {
    setError("");
    const [{ data, error: loadError }, { data: preference }, { data: pending }] = await Promise.all([
      supabase.from("notifications").select("id, actor_id, project_id, event_type, title, body, href, created_at, read_at, dismissed_at").eq("recipient_id", uid).neq("event_type", "message_received").is("dismissed_at", null).order("created_at", { ascending: false }).limit(150),
      supabase.from("notification_preferences").select("enabled_categories,in_app_enabled").eq("user_id", uid).maybeSingle(),
      supabase.from("task_offers").select("id, helper_id, task:help_tasks(project_id, title)").eq("status", "pending"),
    ]);
    setOffers((pending || []) as unknown as Offer[]);
    if (loadError) setError(loadError.message);
    else {
      const categories = (preference?.enabled_categories || {}) as Record<string, boolean>;
      const visibleRows = preference?.in_app_enabled === false ? [] : (data || []).filter((n) => categories[categoryFor(n.event_type)] !== false);
      setRows(visibleRows as Notice[]);
    }
    setLoading(false);
  }, [supabase]);
  useEffect(() => { let live = true; supabase.auth.getUser().then(({ data }) => { if (!live) return; if (!data.user) { window.location.href = "/auth/login?next=/notifications"; return; } setUserId(data.user.id); void load(data.user.id); }); return () => { live = false; }; }, [supabase, load]);
  useEffect(() => { if (!userId) return; const channel = supabase.channel(`phoenix-notifications-${userId}`).on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => void load(userId)).subscribe(); return () => { void supabase.removeChannel(channel); }; }, [supabase, userId, load]);
  const update = async (id: string, patch: { read_at?: string; dismissed_at?: string }) => { if (!userId) return; setBusy(id); const { error: updateError } = await supabase.from("notifications").update(patch).eq("id", id).eq("recipient_id", userId); if (updateError) setError(updateError.message); else setRows((old) => old.map((n) => n.id === id ? { ...n, ...patch } : n).filter((n) => !n.dismissed_at)); window.dispatchEvent(new Event("alerts-changed")); setBusy(null); };
  const markAll = async () => { if (!userId) return; setBusy("all"); const now = new Date().toISOString(); const { error: updateError } = await supabase.from("notifications").update({ read_at: now }).eq("recipient_id", userId).is("read_at", null).is("dismissed_at", null); if (updateError) setError(updateError.message); else setRows((old) => old.map((n) => ({ ...n, read_at: n.read_at || now }))); window.dispatchEvent(new Event("alerts-changed")); setBusy(null); };
  const unread = rows.filter((n) => !n.read_at).length;
  const visible = rows.filter((n) => filter === "all" || !n.read_at);
  const offerFor = (n: Notice) => n.event_type === "task_offer" ? offers.find((o) => o.helper_id === n.actor_id && o.task?.project_id === n.project_id && n.body.startsWith(o.task.title)) : undefined;
  const answer = async (n: Notice, offer: Offer, accept: boolean) => {
    setBusy(n.id); setError("");
    const { error: answerError } = await supabase.rpc("answer_offer", { p_offer: offer.id, p_accept: accept });
    if (answerError) setError(answerError.message);
    else { setOffers((old) => old.filter((o) => o.id !== offer.id)); await update(n.id, { read_at: new Date().toISOString() }); }
    setBusy(null);
  };
  const read = (n: Notice) => { if (!n.read_at) void update(n.id, { read_at: new Date().toISOString() }); };
  const row = (n: Notice) => { const offer = offerFor(n); return <article key={n.id} className="flex items-start gap-3 rounded-xl border p-4" style={{ background: "var(--dash-panel)", borderColor: n.read_at ? "var(--dash-border)" : "var(--pin-gold)" }}>
    <span aria-label={n.read_at ? undefined : "Unread"} className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "" : "bg-amber-500"}`} />
    <div className="min-w-0 flex-1">
      <Link href={n.href || "/notifications"} onClick={() => read(n)} className="block">
        <h3 className={n.read_at ? "font-medium" : "font-bold"}>{n.title}</h3>
        {n.body && <p className="mt-1 line-clamp-2 text-sm" style={{ color: "var(--dash-muted)" }}>{n.body}</p>}
        <p className="mt-1 text-xs" style={{ color: "var(--dash-muted)" }}>{dateLabel(n.created_at)}</p>
      </Link>
      {offer && <div className="mt-3 flex gap-2">
        <button disabled={busy === n.id} onClick={() => void answer(n, offer, true)} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-black disabled:opacity-50">Accept</button>
        <button disabled={busy === n.id} onClick={() => void answer(n, offer, false)} className="rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-50" style={{ borderColor: "var(--dash-border)" }}>Decline</button>
      </div>}
    </div>
    <button disabled={busy === n.id} onClick={() => void update(n.id, { dismissed_at: new Date().toISOString() })} aria-label="Dismiss" className="p-1 opacity-60"><X size={15}/></button>
  </article>; };
  return <main className="min-h-screen px-4 py-8 sm:px-6" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}><div className="mx-auto max-w-2xl">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-black">Notifications</h1>
      <Link href="/settings" className="text-sm font-semibold" style={{ color: "var(--dash-muted)" }}>Settings</Link>
    </header>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      {(["all", "unread"] as const).map((key) => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)} className="rounded-full border px-4 py-1.5 text-xs font-semibold" style={{ borderColor: filter === key ? "var(--pin-gold)" : "var(--dash-border)" }}>{key === "all" ? "All" : `Unread (${unread})`}</button>)}
      <button disabled={!unread || busy === "all"} onClick={() => void markAll()} className="ml-auto text-xs font-semibold disabled:opacity-40">Mark all read</button>
    </div>
    {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    {loading ? <p className="py-12 text-sm">Loading…</p> : !visible.length ? <p className="mt-5 rounded-xl border border-dashed p-10 text-center text-sm" style={{ borderColor: "var(--dash-border)" }}>You’re all caught up. <Link href="/stream" className="font-bold">See what’s new in Community</Link></p>
      : [["Today", visible.filter((n) => isToday(n.created_at))] as const, ["Earlier", visible.filter((n) => !isToday(n.created_at))] as const].map(([label, list]) => list.length > 0 && <section key={label} className="mt-6 space-y-2"><h2 className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--dash-muted)" }}>{label}</h2>{list.map(row)}</section>)}
  </div></main>;
}
