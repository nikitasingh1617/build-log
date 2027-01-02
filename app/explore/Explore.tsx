"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ArrowUp, BarChart3, Bookmark, Eye, Info, Flame, LayoutGrid, List, Shuffle, Sparkles, BrainCircuit, CheckCircle2, Circle, Cpu, ExternalLink, Gamepad2, Github,
  Globe2, HandHelping, MessageCircle, Palette, Plus, Search, Smartphone, Trophy, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { safeUrl } from "@/lib/url";
import { generatedCover, projectCover } from "@/lib/project-cover";
import { heat, POINTS, UPDATE_CAP, why, WINDOW_DAYS } from "@/lib/trending";
import { loadExplore, type Data, type Person, type Project } from "./data";
import "./explore.css";

const categories = [
  { id: "ai", label: "AI & ML", icon: BrainCircuit, match: /\b(ai|ml|machine learning|models?|neural|chatbot|llm|vision)\b/ },
  { id: "web", label: "Web & dev tools", icon: Globe2, match: /\b(web|website|frontend|backend|full.?stack|javascript|typescript|react|next(\.js)?|api|developer|editor)\b/ },
  { id: "data", label: "Data", icon: BarChart3, match: /\b(data|analytics|dashboard|charts?|finance|visuali[sz]ation|sql)\b/ },
  { id: "games", label: "Games", icon: Gamepad2, match: /\b(games?|gaming|unity|unreal|godot|3d)\b/ },
  { id: "hardware", label: "Hardware & IoT", icon: Cpu, match: /\b(hardware|robot(ics)?|iot|embedded|arduino|raspberry|electronics)\b/ },
  { id: "mobile", label: "Mobile", icon: Smartphone, match: /\b(mobile|android|ios|flutter|react native)\b/ },
  { id: "design", label: "Design", icon: Palette, match: /\b(design|creative|ui|ux|graphics?|art|figma)\b/ },
];
const views = [["discover", "Discover"], ["projects", "Projects"], ["builders", "Builders"], ["help", "Help wanted"], ["following", "Following"]] as const;
type View = (typeof views)[number][0];
const PAGE = 24;

const nameOf = (p?: Person) => p?.full_name || p?.username || "Phoenix member";
const profileHref = (p?: Person) => (p ? `/profile/${encodeURIComponent(p.username)}` : "#");
const textOf = (p: Project) => `${p.title} ${p.tagline || ""} ${p.description || ""} ${(p.tags || []).join(" ")} ${p.github_language || ""}`.toLowerCase();
const hue = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
const signIn = () => { window.location.href = `/auth/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`; };

function Face({ person, size = 28 }: { person?: Person; size?: number }) {
  return <span className="xp-face" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
    {person?.avatar_url ? <img src={person.avatar_url} alt="" /> : nameOf(person).charAt(0).toUpperCase()}
  </span>;
}

/** The project's thumbnail, or its own generated artwork: the same picture on every page. */
function Cover({ project }: { project: Project }) {
  const [broken, setBroken] = useState(false);
  return <img className="xp-cover-img" src={broken ? generatedCover(project.id) : projectCover(project)} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

export default function Explore() {
  const [db] = useState(createClient);
  const params = useSearchParams();
  const view = (views.find(([v]) => v === params.get("view"))?.[0] || "discover") as View;
  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const tag = params.get("tag") || "";
  const language = params.get("language") || "";
  const sharing = params.get("sharing") || "";
  const collab = params.get("collab") === "1";
  const sort = params.get("sort") || "trending";
  const [pick, setPick] = useState("");
  const [peek, setPeek] = useState("");
  const [info, setInfo] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [beginner, setBeginner] = useState(false);
  const [busy, setBusy] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");

  const load = useCallback(() => {
    setError("");
    loadExplore(db).then(setData).catch((e: Error) => setError(e.message));
  }, [db]);
  useEffect(load, [load]);
  useEffect(() => setShown(PAGE), [q, category, tag, language, sharing, collab, sort]);

  // "/" jumps to search, Escape closes the quick look.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setPeek(""); setInfo(false); }
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); search.current?.focus(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  /** Filters live in the address, so a view can be shared and Back works. */
  const go = useCallback((changes: Record<string, string>, push = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
    const url = `/explore${next.size ? `?${next}` : ""}`;
    window.history[push ? "pushState" : "replaceState"](null, "", url);
    if (push) window.scrollTo({ top: 0 });
  }, []);
  const browse = (changes: Record<string, string> = {}) => go({ category: "", tag: "", language: "", sharing: "", collab: "", sort: "", ...changes, view: "projects" }, true);

  const index = useMemo(() => {
    const people = new Map(data?.people.map((p) => [p.id, p]));
    const projects = new Map(data?.projects.map((p) => [p.id, p]));
    const votes = new Map<string, number>(), week = new Map<string, number>(), mine = new Set<string>();
    const since = Date.now() - 7 * 86400000;
    for (const v of data?.votes || []) {
      votes.set(v.project_id, (votes.get(v.project_id) || 0) + 1);
      if (v.created_at && Date.parse(v.created_at) > since) week.set(v.project_id, (week.get(v.project_id) || 0) + 1);
      if (v.user_id === data?.userId) mine.add(v.project_id);
    }
    const followers = new Map<string, number>(), following = new Set<string>(), built = new Map<string, number>();
    for (const f of data?.follows || []) {
      followers.set(f.following_id, (followers.get(f.following_id) || 0) + 1);
      if (f.follower_id === data?.userId) following.add(f.following_id);
    }
    for (const p of data?.projects || []) built.set(p.author_id, (built.get(p.author_id) || 0) + 1);
    const activity = heat(data?.projects || [], data?.votes || [], data?.posts || []);
    // Votes from other people only, so upvoting your own project does not move it up.
    const owners = new Map(data?.projects.map((p) => [p.id, p.author_id]));
    const earned = new Map<string, number>();
    for (const v of data?.votes || []) if (v.user_id !== owners.get(v.project_id)) earned.set(v.project_id, (earned.get(v.project_id) || 0) + 1);
    const newest = (a: Project, b: Project) => Date.parse(b.created_at) - Date.parse(a.created_at);
    const trending = [...(data?.projects || [])].sort((a, b) => (activity.get(b.id)?.score || 0) - (activity.get(a.id)?.score || 0) || (earned.get(b.id) || 0) - (earned.get(a.id) || 0) || newest(a, b));
    const hot = trending.filter((p) => activity.get(p.id)?.score);
    const top = [...(data?.projects || [])].filter((p) => earned.get(p.id)).sort((a, b) => earned.get(b.id)! - earned.get(a.id)! || newest(a, b));
    const builders = [...(data?.people || [])].sort((a, b) => (b.rep_points || 0) - (a.rep_points || 0) || (built.get(b.id) || 0) - (built.get(a.id) || 0));
    return { people, projects, votes, mine, followers, following, built, trending, builders, activity, hot, top, earned };
  }, [data]);

  const term = q.trim().toLowerCase();
  const matches = useMemo(() => {
    const has = (text: string) => !term || text.toLowerCase().includes(term);
    const rule = categories.find((c) => c.id === category)?.match;
    const found = index.trending.filter((p) => {
      const author = index.people.get(p.author_id);
      return has(`${textOf(p)} ${nameOf(author)} ${author?.username || ""}`) && (!rule || rule.test(textOf(p)))
        && (!tag || (p.tags || []).includes(tag)) && (!language || p.github_language === language)
        && (!sharing || (p.sharing_mode || "showcase") === sharing) && (!collab || p.collab_status === "open");
    });
    if (sort === "top") found.sort((a, b) => (index.earned.get(b.id) || 0) - (index.earned.get(a.id) || 0));
    if (sort === "newest") found.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    if (sort === "az") found.sort((a, b) => a.title.localeCompare(b.title));
    return {
      projects: found,
      builders: index.builders.filter((p) => has(`${nameOf(p)} ${p.username} ${p.bio || ""}`)),
      tasks: (data?.tasks || []).filter((t) => index.projects.has(t.project_id) && has(`${t.title} ${textOf(index.projects.get(t.project_id)!)}`) && (!beginner || t.beginner)),
    };
  }, [index, data, term, category, tag, language, sharing, collab, sort, beginner]);

  async function upvote(project: Project) {
    if (!data?.userId) return signIn();
    const userId = data.userId, on = index.mine.has(project.id);
    setBusy(project.id); setNotice("");
    const { error: failed } = on
      ? await db.from("project_upvotes").delete().eq("project_id", project.id).eq("user_id", userId)
      : await db.from("project_upvotes").insert({ project_id: project.id, user_id: userId });
    setBusy("");
    if (failed) return setNotice(`Your vote was not saved: ${failed.message}`);
    setData((d) => d && { ...d, votes: on ? d.votes.filter((v) => !(v.project_id === project.id && v.user_id === userId)) : [...d.votes, { project_id: project.id, user_id: userId, created_at: new Date().toISOString() }] });
  }

  async function follow(person: Person) {
    if (!data?.userId) return signIn();
    const userId = data.userId, on = index.following.has(person.id);
    setBusy(person.id); setNotice("");
    const { error: failed } = on
      ? await db.from("user_follows").delete().eq("follower_id", userId).eq("following_id", person.id)
      : await db.from("user_follows").insert({ follower_id: userId, following_id: person.id });
    setBusy("");
    if (failed) return setNotice(`Could not update follow: ${failed.message}`);
    setData((d) => d && { ...d, follows: on ? d.follows.filter((f) => !(f.follower_id === userId && f.following_id === person.id)) : [...d.follows, { follower_id: userId, following_id: person.id }] });
  }

  async function save(project: Project) {
    if (!data?.userId) return signIn();
    const userId = data.userId, on = data.saved.includes(project.id);
    setBusy(`save-${project.id}`); setNotice("");
    const { error: failed } = on
      ? await db.from("project_follows").delete().eq("project_id", project.id).eq("user_id", userId)
      : await db.from("project_follows").insert({ project_id: project.id, user_id: userId });
    setBusy("");
    if (failed) return setNotice(`Could not update follow: ${failed.message}`);
    setData((d) => d && { ...d, saved: on ? d.saved.filter((id) => id !== project.id) : [...d.saved, project.id] });
  }

  // Only showcase projects can be followed (database rule), so the button is hidden elsewhere.
  const saveButton = (p: Project) => (p.sharing_mode || "showcase") === "showcase" && p.author_id !== data?.userId
    ? <button type="button" className={`xp-save${data?.saved.includes(p.id) ? " is-on" : ""}`} disabled={busy === `save-${p.id}`} onClick={() => void save(p)} aria-pressed={!!data?.saved.includes(p.id)} aria-label={`Follow ${p.title}`} title={data?.saved.includes(p.id) ? "Following" : "Follow project"}><Bookmark size={13} /></button>
    : null;

  const voteButton = (p: Project) => <button type="button" className={`xp-vote${index.mine.has(p.id) ? " is-on" : ""}`} disabled={busy === p.id} onClick={() => void upvote(p)} aria-pressed={index.mine.has(p.id)} aria-label={`Upvote ${p.title}`}>
    <ArrowUp size={13} /> {index.votes.get(p.id) || 0}
  </button>;

  const card = (p: Project) => {
    const author = index.people.get(p.author_id);
    const reason = why(index.activity.get(p.id));
    return <article className="xp-card" key={p.id} data-project={p.id}>
      <div className="xp-shot">
        <Link href={`/project/${p.id}`} className="xp-cover" aria-label={p.title}><Cover project={p} /></Link>
        {p.collab_status === "open" && <span className="xp-flag">Open to collab</span>}
        <span className="xp-shot-actions">{saveButton(p)}<button type="button" className="xp-save" onClick={() => setPeek(p.id)} aria-label={`Quick look at ${p.title}`} title="Quick look"><Eye size={13} /></button></span>
      </div>
      <div className="xp-card-body">
        <h3><Link href={`/project/${p.id}`}>{p.title}</Link></h3>
        <p className="xp-clamp">{p.tagline || p.description || "No description yet."}</p>
        {reason && <span className="xp-why" title="Activity in the last 7 days"><Flame size={11} /> {reason}</span>}
        <div className="xp-card-foot">
          <Link href={profileHref(author)} className="xp-by"><Face person={author} size={20} /><span>{nameOf(author)}</span></Link>
          {voteButton(p)}
        </div>
      </div>
    </article>;
  };

  const builder = (p: Person) => <article className="xp-person" key={p.id} data-person={p.username}>
    <Link href={profileHref(p)} className="xp-banner" aria-hidden tabIndex={-1} style={{ backgroundImage: `url("${generatedCover(`person-${p.id}`)}")` }} />
    <Link href={profileHref(p)} className="xp-person-head"><Face person={p} size={58} /><span><strong>{nameOf(p)}</strong><small>@{p.username}</small></span></Link>
    <p className="xp-clamp">{p.bio || "Building on Phoenix."}</p>
    <p className="xp-meta">{index.built.get(p.id) || 0} {index.built.get(p.id) === 1 ? "project" : "projects"} · {index.followers.get(p.id) || 0} {index.followers.get(p.id) === 1 ? "follower" : "followers"} · {p.rep_points || 0} XP</p>
    {p.id === data?.userId ? <Link href={profileHref(p)} className="xp-btn">View your profile</Link> : <div className="xp-actions">
      <button type="button" className={`xp-btn${index.following.has(p.id) ? "" : " is-primary"}`} disabled={busy === p.id} onClick={() => void follow(p)}>{index.following.has(p.id) ? "Following" : "Follow"}</button>
      <Link href={`/messages?with=${p.id}`} className="xp-btn"><MessageCircle size={13} /> Message</Link>
    </div>}
  </article>;

  const taskRow = (t: Data["tasks"][number]) => {
    const project = index.projects.get(t.project_id)!;
    return <Link href={`/project/${t.project_id}#tasks`} className="xp-row" key={t.id}>
      <HandHelping size={16} /><span><strong>{t.title}</strong><small>{project.title} · {ago(t.created_at)}</small></span>
      {t.beginner && <em>Beginner friendly</em>}<ArrowRight size={15} />
    </Link>;
  };

  const empty = (title: string, text: string, action?: React.ReactNode) => <div className="xp-empty"><h3>{title}</h3><p>{text}</p>{action}</div>;
  const heading = (title: string, link?: React.ReactNode) => <div className="xp-heading"><h2>{title}</h2>{link}</div>;
  const more = (label: string, onClick: () => void) => <button type="button" className="xp-link" onClick={onClick}>{label} <ArrowRight size={13} /></button>;
  const submitLink = <Link href="/submit" className="xp-btn is-primary"><Plus size={14} /> Share your project</Link>;

  const languages = [...new Set((data?.projects || []).map((p) => p.github_language).filter(Boolean) as string[])].sort();
  const tags = [...new Set((data?.projects || []).flatMap((p) => p.tags || []))].sort();
  const filtered = !!(q || category || tag || language || sharing || collab);
  const followed = (data?.projects || []).filter((p) => data?.saved.includes(p.id));
  const counts: Record<View, number | undefined> = { discover: undefined, projects: matches.projects.length, builders: matches.builders.length, help: matches.tasks.length, following: followed.length || undefined };
  // The spotlight only claims "trending" when something actually happened this week.
  const live = index.hot.length > 0;
  const stage = (live ? index.hot : data?.projects || []).slice(0, 4);
  const featured = stage.find((p) => p.id === pick) || stage[0];
  const fresh = (data?.projects || []).slice(0, 5);
  const open = (data?.projects || []).filter((p) => p.collab_status === "open" && !fresh.includes(p)).slice(0, 5);
  const peeked = index.projects.get(peek);
  const posts = (data?.posts || []).slice(0, 4);
  const rank = (p: Project, i: number, note: string) => <Link href={`/project/${p.id}`} key={p.id} className="xp-rank">
    <b>{i + 1}</b><Cover project={p} /><span><strong>{p.title}</strong><small>{note}</small></span><em><ArrowUp size={12} />{index.votes.get(p.id) || 0}</em>
  </Link>;
  const searching = view === "discover" && !!term;

  return (
    <main className="buildlog-home xp">
      <div className="xp-inner">
        <header className="xp-top">
          <div>
            <span className="xp-eyebrow"><Sparkles size={12} /> Phoenix community</span>
            <h1>Explore</h1>
            <p>{data ? `${data.projects.length} ${data.projects.length === 1 ? "project" : "projects"} by ${data.people.length} builders. Find one, back it, join in.` : "Projects, builders and open tasks."}</p>
          </div>
          <div className="xp-actions">
            <button type="button" className="xp-btn" disabled={!data?.projects.length} onClick={() => { const list = data!.projects; setPeek(list[Math.floor(Math.random() * list.length)].id); }}><Shuffle size={14} /> Surprise me</button>
            <Link href="/leaderboard" className="xp-btn"><Trophy size={14} /> Leaderboard</Link>
            {submitLink}
          </div>
        </header>

        <div className="xp-bar">
          <nav className="xp-tabs" aria-label="Explore views">
            {views.map(([key, label]) => <button type="button" key={key} aria-current={view === key ? "page" : undefined} onClick={() => go({ view: key === "discover" ? "" : key }, true)}>
              {label}{data && counts[key] !== undefined && <span>{counts[key]}</span>}
            </button>)}
          </nav>
          <label className="xp-search"><Search size={15} />
            <input ref={search} value={q} onChange={(e) => go({ q: e.target.value })} placeholder="Search projects, builders, tasks" aria-label="Search Explore" />
            {q ? <button type="button" onClick={() => go({ q: "" })} aria-label="Clear search"><X size={14} /></button> : <kbd>/</kbd>}
          </label>
        </div>

        {notice && <p className="xp-notice" role="alert">{notice}</p>}
        {error ? empty("Explore could not load", error, <button type="button" className="xp-btn is-primary" onClick={load}>Try again</button>)
        : !data ? <div className="xp-grid" aria-busy="true" aria-label="Loading">{Array.from({ length: 8 }, (_, i) => <div key={i} className="xp-skeleton" />)}</div>
        : <>
          {searching && <>
            {heading("Projects", matches.projects.length > 8 && more(`All ${matches.projects.length}`, () => go({ view: "projects" }, true)))}
            {matches.projects.length ? <div className="xp-grid">{matches.projects.slice(0, 8).map(card)}</div> : <p className="xp-none">No projects match “{q}”.</p>}
            {heading("Builders", matches.builders.length > 4 && more(`All ${matches.builders.length}`, () => go({ view: "builders" }, true)))}
            {matches.builders.length ? <div className="xp-people">{matches.builders.slice(0, 4).map(builder)}</div> : <p className="xp-none">No builders match “{q}”.</p>}
            {matches.tasks.length > 0 && <>{heading("Open tasks")}<div className="xp-list">{matches.tasks.slice(0, 5).map(taskRow)}</div></>}
          </>}

          {view === "discover" && !term && (!data.projects.length ? empty("Nothing has been shared yet", "Publish the first project and it will show up here.", submitLink) : <>
            {featured && <section className="xp-stage" aria-label="Spotlight">
              <article className="xp-feature">
                <Cover key={featured.id} project={featured} />
                <div className="xp-feature-copy">
                  <span className="xp-badge">{live ? <><Flame size={12} /> Trending #{index.hot.indexOf(featured) + 1}</> : <><Sparkles size={12} /> Newly shared</>}</span>
                  <h2><Link href={`/project/${featured.id}`}>{featured.title}</Link></h2>
                  <p className="xp-clamp">{featured.tagline || featured.description || "No description yet."}</p>
                  <small>{live ? `This week: ${why(index.activity.get(featured.id))}` : `Shared ${ago(featured.created_at)}`}</small>
                  <div className="xp-actions">
                    <Link href={profileHref(index.people.get(featured.author_id))} className="xp-by"><Face person={index.people.get(featured.author_id)} size={26} /><span>{nameOf(index.people.get(featured.author_id))}</span></Link>
                    {voteButton(featured)}{saveButton(featured)}
                    <button type="button" className="xp-btn" onClick={() => setPeek(featured.id)}><Eye size={14} /> Quick look</button>
                    <Link href={`/project/${featured.id}`} className="xp-btn is-primary">Open project <ArrowRight size={13} /></Link>
                  </div>
                </div>
              </article>
              {stage.length > 1 && <div className="xp-reel">
                {stage.map((p) => <button type="button" key={p.id} aria-pressed={p.id === featured.id} onClick={() => setPick(p.id)}>
                  <Cover project={p} /><span><strong>{p.title}</strong><small>{nameOf(index.people.get(p.author_id))}</small></span>
                </button>)}
              </div>}
            </section>}

            <div className="xp-cats" aria-label="Browse by interest">
              {categories.map((c) => ({ ...c, total: data.projects.filter((p) => c.match.test(textOf(p))).length })).filter((c) => c.total).map((c) =>
                <button type="button" key={c.id} onClick={() => browse({ category: c.id })}><c.icon size={15} /><strong>{c.label}</strong><small>{c.total}</small></button>)}
            </div>

            <div className="xp-boards">
              <section className="xp-panel">
                {heading("Trending this week", <button type="button" className="xp-link" aria-expanded={info} onClick={() => setInfo(!info)}><Info size={13} /> How it works</button>)}
                {info && <p className="xp-explain">Activity from the last {WINDOW_DAYS} days, not counting the owner’s own votes or replies: upvote {POINTS.upvote} points, project update {POINTS.update} points (up to {UPDATE_CAP}; the automatic launch post does not count), each person who replies {POINTS.reply} points. Ties go to all-time upvotes, then the newest.</p>}
                {index.hot.length ? index.hot.slice(0, 5).map((p, i) => rank(p, i, why(index.activity.get(p.id))))
                  : <p className="xp-none">Quiet week so far. Upvote a project, post an update or reply to one, and it shows up here.</p>}
              </section>
              <section className="xp-panel">
                {heading("Top of all time", more("See all", () => browse({ sort: "top" })))}
                {index.top.length ? index.top.slice(0, 5).map((p, i) => rank(p, i, nameOf(index.people.get(p.author_id))))
                  : <p className="xp-none">No project has an upvote from another builder yet.</p>}
              </section>
            </div>

            {heading("Fresh builds", more("All projects", () => browse({ sort: "newest" })))}
            <div className="xp-grid">{fresh.map(card)}</div>

            {open.length > 0 && <>
              {heading("Looking for collaborators", more("See all", () => browse({ collab: "1" })))}
              <div className="xp-grid">{open.map(card)}</div>
            </>}

            <div className="xp-side">
              <section className="xp-panel">
                {heading("Help wanted", more("All tasks", () => go({ view: "help" }, true)))}
                {data.failed.has("tasks") ? <p className="xp-none">Tasks could not load.</p>
                  : matches.tasks.length ? matches.tasks.slice(0, 4).map(taskRow) : <p className="xp-none">No open tasks. Add one from your project page.</p>}
              </section>
              <section className="xp-panel">
                {heading("From the community", <Link className="xp-link" href="/stream">Open feed <ArrowRight size={13} /></Link>)}
                {data.failed.has("posts") ? <p className="xp-none">Posts could not load.</p> : !posts.length ? <p className="xp-none">No posts yet. <Link href="/stream">Write the first one.</Link></p>
                  : posts.map((post) => <Link href={`/stream?post=${post.id}`} className="xp-row" key={post.id}>
                    <Face person={index.people.get(post.author_id)} />
                    <span><strong>{nameOf(index.people.get(post.author_id))} <i>{post.kind}</i></strong><small className="xp-clamp">{post.body}</small><small>{ago(post.created_at)}{post.project_id && index.projects.has(post.project_id) ? ` · ${index.projects.get(post.project_id)!.title}` : ""}</small></span>
                  </Link>)}
              </section>
              <section className="xp-panel">
                {heading("Shipping this week", <Link className="xp-link" href="/stream?view=week">Board <ArrowRight size={13} /></Link>)}
                {data.failed.has("goals") ? <p className="xp-none">Goals could not load.</p> : !data.goals.length ? <p className="xp-none">No goals yet. <Link href="/stream?view=week">Set yours.</Link></p>
                  : data.goals.slice(0, 4).map((g) => <Link href={g.project_id ? `/project/${g.project_id}` : "/stream?view=week"} className="xp-row" key={g.id}>
                    {g.shipped_at ? <CheckCircle2 size={16} className="is-done" /> : <Circle size={16} />}
                    <span><strong>{g.goal}</strong><small>{nameOf(index.people.get(g.user_id))} · {g.shipped_at ? "Shipped" : "In progress"}</small></span>
                  </Link>)}
              </section>
            </div>

            {heading("Builders to meet", more("All builders", () => go({ view: "builders" }, true)))}
            <div className="xp-people">{index.builders.filter((p) => p.id !== data.userId).slice(0, 4).map(builder)}</div>
          </>)}

          {view === "following" && (followed.length ? <div className="xp-grid">{followed.map(card)}</div>
            : empty("You are not following any project yet", "Tap the bookmark on a project to keep it here.", <button type="button" className="xp-btn is-primary" onClick={() => browse()}>Browse projects</button>))}

          {view === "projects" && <>
            <div className="xp-filters">
              <select aria-label="Sort" value={sort} onChange={(e) => go({ sort: e.target.value === "trending" ? "" : e.target.value })}><option value="trending">Trending</option><option value="top">Most upvoted</option><option value="newest">Newest</option><option value="az">Name A–Z</option></select>
              <select aria-label="Category" value={category} onChange={(e) => go({ category: e.target.value })}><option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
              <select aria-label="Language" value={language} onChange={(e) => go({ language: e.target.value })}><option value="">All languages</option>{languages.map((l) => <option key={l}>{l}</option>)}</select>
              <select aria-label="Tag" value={tag} onChange={(e) => go({ tag: e.target.value })}><option value="">All tags</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>
              <select aria-label="Sharing" value={sharing} onChange={(e) => go({ sharing: e.target.value })}><option value="">Any sharing</option><option value="showcase">Showcase</option><option value="open_source">Open source</option></select>
              <label><input type="checkbox" checked={collab} onChange={(e) => go({ collab: e.target.checked ? "1" : "" })} /> Open to collaborators</label>
              <span className="xp-toggle" role="group" aria-label="Layout">
                <button type="button" aria-pressed={layout === "grid"} aria-label="Grid view" onClick={() => setLayout("grid")}><LayoutGrid size={15} /></button>
                <button type="button" aria-pressed={layout === "list"} aria-label="List view" onClick={() => setLayout("list")}><List size={15} /></button>
              </span>
              {filtered && <button type="button" className="xp-link" onClick={() => go({ q: "", category: "", tag: "", language: "", sharing: "", collab: "" })}>Clear filters</button>}
            </div>
            {matches.projects.length ? <div className={layout === "list" ? "xp-grid is-list" : "xp-grid"}>{matches.projects.slice(0, shown).map(card)}</div>
              : empty("No projects found", filtered ? "Try fewer filters or a different search." : "Publish the first one.", filtered ? <button type="button" className="xp-btn" onClick={() => browse({ q: "" })}>Clear filters</button> : submitLink)}
            {matches.projects.length > shown && <button type="button" className="xp-btn xp-more" onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
          </>}

          {view === "builders" && <>
            {matches.builders.length ? <div className="xp-people">{matches.builders.slice(0, shown).map(builder)}</div> : empty("No builders found", "Try a different name.")}
            {matches.builders.length > shown && <button type="button" className="xp-btn xp-more" onClick={() => setShown((n) => n + PAGE)}>Show more</button>}
          </>}

          {view === "help" && <>
            <div className="xp-filters">
              <label><input type="checkbox" checked={beginner} onChange={(e) => setBeginner(e.target.checked)} /> Beginner friendly only</label>
              <Link href="/stream?view=help" className="xp-link">Unblock someone or give feedback <ArrowRight size={13} /></Link>
            </div>
            {data.failed.has("tasks") ? empty("Tasks could not load", "Please try again.", <button type="button" className="xp-btn" onClick={load}>Try again</button>)
              : matches.tasks.length ? <div className="xp-list xp-panel">{matches.tasks.map(taskRow)}</div> : empty("No open tasks right now", "Owners can list tasks on their project page.")}
          </>}
        </>}
        <p className="xp-credit">Projects without their own image get a matching photo from <a href="https://www.pexels.com" target="_blank" rel="noreferrer">Pexels</a> or <a href="https://openverse.org" target="_blank" rel="noreferrer">Openverse</a>.</p>
      </div>

      {peeked && (() => {
        const author = index.people.get(peeked.author_id);
        return <div className="xp-drawer" onClick={(e) => { if (e.target === e.currentTarget) setPeek(""); }}>
          <aside role="dialog" aria-modal="true" aria-label={peeked.title}>
            <div className="xp-drawer-shot"><Cover key={peeked.id} project={peeked} /><button type="button" autoFocus onClick={() => setPeek("")} aria-label="Close"><X size={16} /></button></div>
            <div className="xp-drawer-body">
              <h2>{peeked.title}</h2>
              <p>{peeked.description || peeked.tagline || "No description yet."}</p>
              {!!peeked.tags?.length && <div className="xp-tags">{peeked.tags.map((t) => <button type="button" key={t} onClick={() => { setPeek(""); browse({ tag: t, q: "" }); }}>{t}</button>)}</div>}
              <dl>
                <div><dt>Upvotes</dt><dd>{index.votes.get(peeked.id) || 0}</dd></div>
                <div><dt>Open tasks</dt><dd>{data!.tasks.filter((t) => t.project_id === peeked.id).length}</dd></div>
                <div><dt>Shared</dt><dd>{ago(peeked.created_at)}</dd></div>
              </dl>
              <Link href={profileHref(author)} className="xp-by"><Face person={author} size={30} /><span>{nameOf(author)}</span></Link>
              <div className="xp-actions">
                <Link href={`/project/${peeked.id}`} className="xp-btn is-primary">Open project <ArrowRight size={13} /></Link>
                {voteButton(peeked)}{saveButton(peeked)}
                {peeked.github_repo_url && <a className="xp-btn" href={safeUrl(peeked.github_repo_url)} target="_blank" rel="noreferrer"><Github size={14} /> Code</a>}
                {peeked.live_demo_url && <a className="xp-btn" href={safeUrl(peeked.live_demo_url)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Live demo</a>}
              </div>
            </div>
          </aside>
        </div>;
      })()}
    </main>
  );
}
