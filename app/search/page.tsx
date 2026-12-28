"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Compass, FolderKanban, Loader2, Search, Sparkles, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Person = { id: string; username: string; full_name: string | null; avatar_url?: string | null; bio?: string | null };
type Project = { id: string; title: string; tagline: string | null; tags?: string[] | null; author?: { username: string; full_name: string | null } | null };
type Post = { id: string; body: string; kind: string; created_at: string; author?: { username: string; full_name: string | null } | null };
type Results = { people: Person[]; projects: Project[]; posts: Post[] };
type Filter = "all" | "people" | "projects" | "posts";

const empty: Results = { people: [], projects: [], posts: [] };

export default function SearchPage() {
  const db = useMemo(() => createClient(), []);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [results, setResults] = useState<Results>(empty);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState("");
  const [uid, setUid] = useState<string | null>(null);
  const [following, setFollowing] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const term = text.replace(/[%,_()\\"]/g, " ").replace(/\s+/g, " ").trim();

  useEffect(() => {
    let live = true;
    void db.auth.getUser().then(async ({ data }) => {
      if (!live || !data.user) return;
      setUid(data.user.id);
      const { data: edges } = await db.from("user_follows").select("following_id").eq("follower_id", data.user.id);
      if (live) setFollowing((edges || []).map((edge) => edge.following_id));
    });
    return () => { live = false; };
  }, [db]);

  useEffect(() => {
    if (term.length < 2) { setResults(empty); setSearched(""); setLoading(false); return; }
    let live = true;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const like = `%${term}%`;
      const [people, projects, posts] = await Promise.all([
        db.from("profiles").select("id, username, full_name, avatar_url, bio").or(`username.ilike."${like}",full_name.ilike."${like}",bio.ilike."${like}"`).limit(12),
        db.from("projects").select("id, title, tagline, tags").eq("status", "published").or(`title.ilike."${like}",tagline.ilike."${like}",description.ilike."${like}"`).limit(12),
        db.from("posts").select("id, body, kind, created_at, author:profiles!posts_author_id_fkey(username, full_name)").ilike("body", like).order("created_at", { ascending: false }).limit(12),
      ]);
      if (!live) return;
      setResults({ people: (people.data || []) as unknown as Person[], projects: (projects.data || []) as unknown as Project[], posts: (posts.data || []) as unknown as Post[] });
      setSearched(term);
      setLoading(false);
    }, 260);
    return () => { live = false; window.clearTimeout(timer); };
  }, [db, term]);

  async function toggleFollow(id: string) {
    if (!uid) { window.location.href = "/auth/login?next=/search"; return; }
    setBusy(id);
    const on = following.includes(id);
    const { error } = on
      ? await db.from("user_follows").delete().eq("follower_id", uid).eq("following_id", id)
      : await db.from("user_follows").insert({ follower_id: uid, following_id: id });
    if (!error) setFollowing((current) => on ? current.filter((x) => x !== id) : [...current, id]);
    setBusy(null);
  }

  const counts = { people: results.people.length, projects: results.projects.length, posts: results.posts.length };
  const total = counts.people + counts.projects + counts.posts;
  const showPeople = filter === "all" || filter === "people";
  const showProjects = filter === "all" || filter === "projects";
  const showPosts = filter === "all" || filter === "posts";

  return (
    <main className="min-h-screen px-4 pb-16 pt-7 sm:px-7" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}>
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.2em] text-orange-400"><Sparkles size={14}/> Discover Phoenix</div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Find your next collaborator.</h1>
            <p className="mt-2 max-w-2xl text-sm" style={{ color: "var(--dash-muted)" }}>Explore builders, shipped projects and conversations happening across the community.</p>
          </div>
          <Link href="/stream" className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}>Open community <ArrowUpRight size={15}/></Link>
        </div>

        <div className="rounded-2xl border p-3 shadow-xl shadow-black/10 sm:p-4" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}>
          <div className="flex items-center gap-3 rounded-xl border px-4" style={{ borderColor: "var(--dash-border)", background: "var(--dash-bg)" }}>
            <Search size={19} className="shrink-0" style={{ color: "var(--dash-muted)" }}/>
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setText(""); }} placeholder="Search people, projects, skills, technologies, posts…" aria-label="Search Phoenix" className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-500"/>
            {loading && <Loader2 size={17} className="animate-spin text-orange-400"/>}
            {text && <button onClick={() => setText("")} className="rounded-lg px-2 py-1 text-xs" style={{ color: "var(--dash-muted)" }}>Clear</button>}
            <kbd className="hidden rounded-md border px-2 py-1 text-[10px] sm:block" style={{ borderColor: "var(--dash-border)", color: "var(--dash-muted)" }}>ESC</kbd>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["all", "people", "projects", "posts"] as Filter[]).map((key) => (
              <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key} className="rounded-lg border px-3 py-2 text-xs font-bold capitalize transition" style={{ borderColor: filter === key ? "rgba(249,115,22,.55)" : "var(--dash-border)", background: filter === key ? "rgba(249,115,22,.12)" : "transparent", color: filter === key ? "#fb923c" : "var(--dash-muted)" }}>
                {key === "all" ? `All results${searched ? ` · ${total}` : ""}` : `${key} · ${counts[key]}`}
              </button>
            ))}
          </div>
        </div>

        {term.length < 2 ? (
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              { icon: Users, title: "Meet builders", copy: "Find people working on similar problems.", href: "/leaderboard" },
              { icon: FolderKanban, title: "Explore projects", copy: "Discover experiments, launches and open-source work.", href: "/explore" },
              { icon: Compass, title: "Join the conversation", copy: "See what the community is building today.", href: "/stream" },
            ].map(({ icon: Icon, title, copy, href }) => <Link key={title} href={href} className="rounded-2xl border p-5 transition hover:-translate-y-0.5 hover:border-orange-400/40" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}><Icon className="mb-4 text-orange-400" size={21}/><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>{copy}</p></Link>)}
          </div>
        ) : searched !== term || loading ? (
          <div className="py-12 text-center text-sm" style={{ color: "var(--dash-muted)" }}>Searching across Phoenix…</div>
        ) : total === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed p-12 text-center" style={{ borderColor: "var(--dash-border)" }}><Search className="mx-auto mb-3 opacity-40" size={28}/><h2 className="font-bold">No matches for “{term}”</h2><p className="mt-1 text-sm" style={{ color: "var(--dash-muted)" }}>Try a name, project title, skill or a shorter keyword.</p></div>
        ) : (
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
            {showPeople && results.people.length > 0 && <section className="rounded-2xl border p-4" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}>
              <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">People</h2><span className="text-xs" style={{ color: "var(--dash-muted)" }}>{counts.people} found</span></div>
              <div className="space-y-2">{results.people.map((person) => <div key={person.id} className="flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: "var(--dash-border)", background: "var(--dash-bg)" }}>
                <Link href={`/profile/${encodeURIComponent(person.username)}`} className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-orange-500 to-red-600 font-black text-white">{person.avatar_url ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover"/> : person.username.slice(0,1).toUpperCase()}</Link>
                <div className="min-w-0 flex-1"><Link href={`/profile/${encodeURIComponent(person.username)}`} className="block truncate text-sm font-bold hover:text-orange-400">{person.full_name || person.username}</Link><span className="text-xs" style={{ color: "var(--dash-muted)" }}>@{person.username}</span>{person.bio && <p className="mt-1 line-clamp-1 text-xs" style={{ color: "var(--dash-muted)" }}>{person.bio}</p>}</div>
                {uid !== person.id && <button disabled={busy === person.id} onClick={() => void toggleFollow(person.id)} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50" style={{ borderColor: following.includes(person.id) ? "var(--dash-border)" : "rgba(249,115,22,.5)", background: following.includes(person.id) ? "transparent" : "rgba(249,115,22,.12)", color: following.includes(person.id) ? "var(--dash-text)" : "#fb923c" }}>{busy === person.id ? "…" : following.includes(person.id) ? "Following" : "Follow"}</button>}
              </div>)}</div>
            </section>}
            {showProjects && results.projects.length > 0 && <section className="rounded-2xl border p-4" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}>
              <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Projects</h2><span className="text-xs" style={{ color: "var(--dash-muted)" }}>{counts.projects} found</span></div>
              <div className="space-y-2">{results.projects.map((project) => <Link key={project.id} href={`/project/${project.id}`} className="block rounded-xl border p-3 transition hover:border-orange-400/40" style={{ borderColor: "var(--dash-border)", background: "var(--dash-bg)" }}><div className="flex items-center justify-between gap-3"><b className="truncate text-sm">{project.title}</b><ArrowUpRight size={14} className="shrink-0 opacity-50"/></div>{project.tagline && <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--dash-muted)" }}>{project.tagline}</p>}<div className="mt-2 flex flex-wrap gap-1.5">{(project.tags || []).slice(0,5).map((tag) => <span key={tag} className="rounded-md px-2 py-1 text-[10px]" style={{ background: "var(--dash-panel-2)", color: "var(--dash-muted)" }}>{tag}</span>)}</div></Link>)}</div>
            </section>}
            {showPosts && results.posts.length > 0 && <section className="rounded-2xl border p-4 lg:col-span-2" style={{ borderColor: "var(--dash-border)", background: "var(--dash-panel)" }}>
              <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Community posts</h2><span className="text-xs" style={{ color: "var(--dash-muted)" }}>{counts.posts} found</span></div>
              <div className="grid gap-2 md:grid-cols-2">{results.posts.map((post) => <Link key={post.id} href={`/stream?post=${post.id}`} className="rounded-xl border p-3 hover:border-orange-400/40" style={{ borderColor: "var(--dash-border)", background: "var(--dash-bg)" }}><span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">{post.kind}</span><p className="mt-1 line-clamp-3 text-sm">{post.body}</p><span className="mt-2 block text-xs" style={{ color: "var(--dash-muted)" }}>@{post.author?.username || "community"} · {new Date(post.created_at).toLocaleDateString()}</span></Link>)}</div>
            </section>}
          </div>
        )}
      </div>
    </main>
  );
}
