"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import HelpHub from "./HelpHub";
import StreamFeed, { type Preset } from "./StreamFeed";
import WeekBoard, { type Row } from "./WeekBoard";
import WeekCard from "./WeekCard";
import { shipWeek } from "./week";
import "./community.css";
import "./hub.css";

export type View = "feed" | "week" | "help";
type Project = { id: string; title: string };

export default function CommunityHub() {
  const [db] = useState(createClient);
  // The address decides the view, so links between tabs and posts work without a reload.
  const params = useSearchParams();
  const post = params.get("post");
  const wanted = params.get("view");
  const view: View = !post && (wanted === "week" || wanted === "help") ? wanted : "feed";
  const [preset, setPreset] = useState<Preset | null>(null);
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [projects, setProjects] = useState<Project[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [stuck, setStuck] = useState<Record<string, string>>({});
  const [last, setLast] = useState<{ total: number; shipped: number } | null>(null);
  const [counts, setCounts] = useState({ tasks: 0, stuck: 0 });
  const [version, setVersion] = useState(0);

  function open(next: View) {
    setPreset(null);
    window.history.replaceState(null, "", next === "feed" ? "/stream" : `/stream?view=${next}`);
  }

  const load = useCallback(async () => {
    const [goals, blocked, tasks] = await Promise.all([
      db.from("ship_goals").select("*, author:profiles!ship_goals_user_id_fkey(username, full_name, avatar_url), project:projects(title)").eq("week", shipWeek().start).order("created_at", { ascending: false }).limit(200),
      db.from("posts").select("id, author_id").eq("kind", "stuck").is("solution_reply_id", null).order("created_at", { ascending: false }).limit(200),
      db.from("help_tasks").select("id", { count: "exact", head: true }).eq("status", "open").is("helper_id", null),
    ]);
    setRows((goals.data as unknown as Row[]) || []);
    setStuck(Object.fromEntries((blocked.data || []).map((p) => [p.author_id, p.id]).reverse()));
    setCounts({ tasks: tasks.count || 0, stuck: blocked.data?.length || 0 });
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
  const building = rows?.filter((r) => !r.shipped_at).length || 0;
  const tabs: [View, string, number][] = [["feed", "Feed", 0], ["week", "This week", building], ["help", "Help out", counts.tasks + counts.stuck]];

  return (
    <main className="hub">
      <div className="hub-inner">
        <header className="hub-head">
          <h1>Community</h1>
          <p>Set a goal, share progress, help each other ship it.</p>
        </header>

        {uid !== undefined && rows && (
          <WeekCard db={db} uid={uid} goal={mine} projects={projects} last={last}
            onChange={async () => { await load(); setVersion((v) => v + 1); }}
            onPost={(kind) => { open("feed"); setPreset({ kind, project: mine?.project_id || "", nonce: Date.now() }); }} />
        )}
        {(uid === undefined || !rows) && <div className="cm-skeleton hub-skeleton" aria-hidden />}

        <nav className="hub-tabs" aria-label="Community views">
          {tabs.map(([key, label, count]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => open(key)}>{label}{count > 0 && <span>{count}</span>}</button>)}
        </nav>

        {view === "feed" && <StreamFeed key={`${version}-${post}`} preset={preset} onChange={load} />}
        {view === "week" && <WeekBoard rows={rows} stuck={stuck} />}
        {view === "help" && <HelpHub counts={counts} />}
      </div>
    </main>
  );
}
