"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bookmark, CalendarCheck, Compass, Flame, HandHelping, Home, MessageSquare, Trophy, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import HelpHub from "./HelpHub";
import StreamFeed, { type Preset, type Tab } from "./StreamFeed";
import WeekBoard, { type Row } from "./WeekBoard";
import WeekCard from "./WeekCard";
import { Avatar, KINDS, type Person } from "./shared";
import { shipWeek } from "./week";
import "./community.css";
import "./hub.css";

export type View = "feed" | "following" | "saved" | "week" | "help";
type Project = { id: string; title: string };
type Hot = { id: string; kind: string; body: string; author: Person; replies: { id: string }[]; reactions: { user_id: string }[] };

const NAV = [["feed", "Home feed", Home], ["following", "Following", Users], ["saved", "Saved", Bookmark], ["week", "This week", CalendarCheck], ["help", "Help out", HandHelping]] as const;
const TITLES: Record<View, [string, string]> = {
  feed: ["Community", "Share progress, ask for help, cheer each other on."],
  following: ["Following", "Updates from the builders and projects you follow."],
  saved: ["Saved", "Posts you kept for later. Only you can see these."],
  week: ["This week", "What everyone committed to ship by Sunday."],
  help: ["Help out", "Pick up a task, unblock someone or give first feedback."],
};

export default function CommunityHub() {
  const [db] = useState(createClient);
  // The address decides the view, so links between tabs and posts work without a reload.
  const params = useSearchParams();
  const post = params.get("post");
  const wanted = params.get("view") as View | null;
  const view: View = !post && wanted && wanted in TITLES ? wanted : "feed";
  const kind = params.get("kind") || "";
  const [preset, setPreset] = useState<Preset | null>(null);
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [projects, setProjects] = useState<Project[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [stuck, setStuck] = useState<Record<string, string>>({});
  const [last, setLast] = useState<{ total: number; shipped: number } | null>(null);
  const [counts, setCounts] = useState({ tasks: 0, stuck: 0 });
  const [recent, setRecent] = useState<Hot[]>([]);
  const [version, setVersion] = useState(0);

  function go(next: View, nextKind = "") {
    setPreset(null);
    const query = new URLSearchParams({ ...(next !== "feed" && { view: next }), ...(nextKind && { kind: nextKind }) });
    window.history.replaceState(null, "", query.size ? `/stream?${query}` : "/stream");
  }

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [goals, blocked, tasks, week] = await Promise.all([
      db.from("ship_goals").select("*, author:profiles!ship_goals_user_id_fkey(username, full_name, avatar_url), project:projects(title)").eq("week", shipWeek().start).order("created_at", { ascending: false }).limit(200),
      db.from("posts").select("id, author_id").eq("kind", "stuck").is("solution_reply_id", null).order("created_at", { ascending: false }).limit(200),
      db.from("help_tasks").select("id", { count: "exact", head: true }).eq("status", "open").is("helper_id", null),
      db.from("posts").select("id, kind, body, author:profiles!posts_author_id_fkey(username, full_name, avatar_url), replies:post_replies(id), reactions:post_reactions(user_id)").gte("created_at", since).order("created_at", { ascending: false }).limit(200),
    ]);
    setRows((goals.data as unknown as Row[]) || []);
    setStuck(Object.fromEntries((blocked.data || []).map((p) => [p.author_id, p.id]).reverse()));
    setCounts({ tasks: tasks.count || 0, stuck: blocked.data?.length || 0 });
    setRecent((week.data as unknown as Hot[]) || []);
  }, [db]);

  useEffect(() => {
    void load();
    void db.from("ship_goals").select("shipped_at").eq("week", shipWeek(1).start).then(({ data }) => { if (data?.length) setLast({ total: data.length, shipped: data.filter((g) => g.shipped_at).length }); });
    void (async () => {
      const user = (await db.auth.getUser()).data.user;
      setUid(user?.id || null);
      if (!user) return;
      const [own, joined] = await Promise.all([
        db.from("projects").select("id, title").eq("author_id", user.id).order("created_at", { ascending: false }),
        db.from("collab_requests").select("project:projects(id, title)").eq("requester_id", user.id).eq("status", "approved"),
      ]);
      setProjects([...(own.data || []), ...((joined.data || []) as unknown as { project: Project | null }[]).flatMap((j) => j.project || [])]);
    })();
  }, [db, load]);

  const mine = rows?.find((r) => r.user_id === uid) || null;
  const shipped = rows?.filter((r) => r.shipped_at).length || 0;
  const building = (rows?.length || 0) - shipped;
  const badges: Partial<Record<View, number>> = { week: building, help: counts.tasks + counts.stuck };
  const weight = (p: Hot) => p.replies.length + p.reactions.length;
  const talked = recent.filter(weight).sort((a, b) => weight(b) - weight(a)).slice(0, 4);
  const [title, subtitle] = TITLES[view];
  const feed = view === "feed" || view === "following" || view === "saved";

  const weekCard = uid !== undefined && rows
    ? <WeekCard db={db} uid={uid} goal={mine} projects={projects} last={last}
        onChange={async () => { await load(); setVersion((v) => v + 1); }}
        onPost={(next) => { go("feed"); setPreset({ kind: next, project: mine?.project_id || "", nonce: Date.now() }); }} />
    : <div className="cm-skeleton hub-skeleton" aria-hidden />;

  const rail = <>
    {weekCard}
    <section className="st-card st-rail-card">
      <div className="st-rail-kicker">Talked about this week</div>
      {talked.length ? talked.map((p) => <Link key={p.id} href={`/stream?post=${p.id}`} className="hub-talk">
        <Avatar who={p.author} small />
        <span><b>{p.body}</b><small>{KINDS[p.kind]?.label} · <Flame size={11} /> {p.reactions.length} <MessageSquare size={11} /> {p.replies.length}</small></span>
      </Link>) : <p className="st-rail-note">No replies or reactions yet this week. Be the first.</p>}
    </section>
  </>;

  return (
    <main className="hub">
      <div className="hub-inner">
        <aside className="hub-side">
          <nav className="hub-tabs" aria-label="Community views">
            {NAV.map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => go(key)}><Icon size={16} /><b>{label}</b>{!!badges[key] && <span>{badges[key]}</span>}</button>)}
          </nav>
          <div className="hub-links">
            <Link href="/explore"><Compass size={15} /> Explore projects</Link>
            <Link href="/leaderboard"><Trophy size={15} /> Leaderboard</Link>
          </div>
        </aside>

        <div className="hub-main">
          <header className="hub-head">
            <div><h1>{title}</h1><p>{subtitle}</p></div>
            <dl className="hub-pulse">
              <div><dd>{recent.length}</dd><dt>posts this week</dt></div>
              <div><dd>{shipped}<i>/{rows?.length || 0}</i></dd><dt>goals shipped</dt></div>
              <div><dd>{counts.tasks + counts.stuck}</dd><dt>need a hand</dt></div>
            </dl>
          </header>

          {feed && <StreamFeed key={`${version}-${post}`} preset={preset} onChange={load} tab={(view === "feed" ? "latest" : view) as Tab} kind={kind} onKind={(next) => go(view, next)} rail={rail} onPosted={() => go("feed")} />}
          {view === "week" && <>{weekCard}<WeekBoard rows={rows} stuck={stuck} /></>}
          {view === "help" && <HelpHub counts={counts} />}
        </div>
      </div>
    </main>
  );
}
