"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Check, Loader2, RefreshCw, Sparkles, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type EventRow = { id: string; project_id: string; actor_id: string | null; event_type: string; summary: string; metadata: Record<string, unknown>; created_at: string };
type Project = { id: string; title: string; tagline: string | null; thumbnail_url: string | null; sharing_mode: string };
type Profile = { id: string; username: string; full_name: string | null };
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function UpdatesPage() {
  const supabase = useMemo(() => createClient(), []);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [projects, setProjects] = useState<Record<string, Project>>({});
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (uid: string | null) => {
    setLoading(true); setError("");
    const { data, error: eventError } = await supabase.from("activity_events").select("id, project_id, actor_id, event_type, summary, metadata, created_at").order("created_at", { ascending: false }).limit(100);
    if (eventError) { setError(eventError.message); setLoading(false); return; }
    const rows = (data || []) as EventRow[];
    const ids = [...new Set(rows.map((row) => row.project_id))];
    const actors = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => !!id))];
    const [projectResult, profileResult, followResult] = await Promise.all([
      ids.length ? supabase.from("projects").select("id, title, tagline, thumbnail_url, sharing_mode").in("id", ids) : Promise.resolve({ data: [], error: null }),
      actors.length ? supabase.from("profiles").select("id, username, full_name").in("id", actors) : Promise.resolve({ data: [], error: null }),
      uid ? supabase.from("project_follows").select("project_id").eq("user_id", uid) : Promise.resolve({ data: [], error: null }),
    ]);
    const publicProjects = ((projectResult.data || []) as Project[]).filter((p) => (p.sharing_mode === "showcase" || p.sharing_mode === "open_source"));
    const allowed = new Set(publicProjects.map((p) => p.id));
    setEvents(rows.filter((row) => allowed.has(row.project_id)));
    setProjects(Object.fromEntries(publicProjects.map((p) => [p.id, p])));
    setProfiles(Object.fromEntries(((profileResult.data || []) as Profile[]).map((p) => [p.id, p])));
    setFollowing(new Set(((followResult.data || []) as { project_id: string }[]).map((f) => f.project_id)));
    setLoading(false);
  }, [supabase]);

  useEffect(() => { let live = true; supabase.auth.getUser().then(({ data }) => { if (!live) return; const uid = data.user?.id || null; setUserId(uid); void load(uid); }); return () => { live = false; }; }, [supabase, load]);
  useEffect(() => { const channel = supabase.channel("phoenix-public-updates").on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_events" }, () => void load(userId)).subscribe(); return () => { void supabase.removeChannel(channel); }; }, [supabase, userId, load]);

  const toggleFollow = async (projectId: string) => {
    if (!userId) { window.location.href = "/auth/login?next=/updates"; return; }
    setBusy(projectId);
    const isFollowing = following.has(projectId);
    const result = isFollowing
      ? await supabase.from("project_follows").delete().eq("project_id", projectId).eq("user_id", userId)
      : await supabase.from("project_follows").insert({ project_id: projectId, user_id: userId });
    if (result.error) setError(result.error.message);
    else setFollowing((old) => { const next = new Set(old); if (isFollowing) next.delete(projectId); else next.add(projectId); return next; });
    setBusy(null);
  };

  const actor = (id: string | null) => id ? profiles[id]?.full_name || profiles[id]?.username || "A builder" : "Phoenix";
  return <main className="min-h-screen px-4 py-8 sm:px-6 lg:px-10" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}><div className="mx-auto max-w-5xl">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6" style={{ borderColor: "var(--dash-border)" }}><div><p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em]" style={{ color: "var(--pin-gold-soft)" }}><Sparkles size={14}/> Phoenix network</p><h1 className="text-3xl font-black sm:text-4xl">All Updates</h1><p className="mt-2 text-sm" style={{ color: "var(--dash-muted)" }}>Discover public project launches and recent changes across Phoenix.</p></div><div className="flex gap-2"><Link href="/notifications" className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><Bell size={15}/> Notifications</Link><button onClick={() => void load(userId)} className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold" style={{ borderColor: "var(--dash-border)" }}><RefreshCw size={15}/> Refresh</button></div></header>
    {error && <p role="alert" className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    <section className="mt-7">{loading ? <div className="flex items-center gap-2 py-12 text-sm" style={{ color: "var(--dash-muted)" }}><Loader2 className="animate-spin" size={17}/> Loading network updates…</div> : events.length === 0 ? <div className="rounded-xl border border-dashed p-10 text-center" style={{ borderColor: "var(--dash-border)" }}><Sparkles size={26} className="mx-auto mb-3 opacity-50"/><h2 className="font-bold">No public updates yet</h2><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>New showcase projects and meaningful project edits will appear here.</p></div> : <div className="space-y-3">{events.map((event) => { const project = projects[event.project_id]; if (!project) return null; const isFollowing = following.has(project.id); return <article key={event.id} className="flex min-w-0 flex-col gap-4 rounded-xl border p-4 sm:flex-row" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}>
      {project.thumbnail_url ? <img src={project.thumbnail_url} alt="" className="h-24 w-full rounded-lg object-cover sm:w-36"/> : <div className="grid h-24 w-full place-items-center rounded-lg bg-amber-500/10 text-amber-500 sm:w-36"><Sparkles size={25}/></div>}
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-500">{event.event_type === "project_created" ? "New project" : "Project update"}</span><span className="text-xs" style={{ color: "var(--dash-muted)" }}>{dateLabel(event.created_at)}</span></div><h2 className="mt-2 text-lg font-bold">{project.title}</h2><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>{event.summary} · by {actor(event.actor_id)}</p>{project.tagline && <p className="mt-1 text-sm">{project.tagline}</p>}<div className="mt-3 flex flex-wrap items-center gap-3"><Link href={`/project/${project.id}`} className="text-sm font-bold" style={{ color: "var(--pin-gold-soft)" }}>View project →</Link><button disabled={busy === project.id} onClick={() => void toggleFollow(project.id)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50" style={{ borderColor: "var(--dash-border)" }}>{busy === project.id ? <Loader2 size={13} className="animate-spin"/> : isFollowing ? <Check size={13}/> : <Users size={13}/>} {isFollowing ? "Following" : "Follow project"}</button></div></div>
    </article>; })}</div>}</section>
  </div></main>;
}
