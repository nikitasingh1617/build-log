 "use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ArrowUp, Check, Code2, ExternalLink, Filter, Flame, Github, Heart, Rocket, Search, SlidersHorizontal, Sparkles, Sun, Users, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Project = {
  id: string; author_id: string; title: string; tagline: string | null; description: string | null;
  github_repo_url: string | null; live_demo_url: string | null; thumbnail_url: string | null;
  tags: string[] | null; collab_status: string | null; created_at: string;
  github_language: string | null; github_license_spdx_id: string | null; sharing_mode: string | null;
  votes: number; maker: string; username: string; avatar: string | null;
};

const languageColors: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Java: "#b07219",
  HTML: "#e34c26", CSS: "#dc2626", Rust: "#dea584", Go: "#00ADD8", C: "#8b949e",
  "C++": "#f34b7d", PHP: "#4F5D95", Ruby: "#cc342d", Swift: "#F05138",
};
const gradients = [
  "from-red-600/25 via-amber-500/10 to-transparent",
  "from-orange-500/20 via-amber-500/10 to-transparent",
  "from-emerald-500/20 via-orange-500/10 to-transparent",
  "from-orange-500/20 via-red-500/10 to-transparent",
];


function getExplorePreview(project: Project) {
  const text = `${project.title} ${(project.tags || []).join(" ")} ${project.github_language || ""}`.toLowerCase();
  if (/ai|ml|machine|model|neural|chatbot|llm/.test(text)) return "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1000&q=85";
  if (/data|analytics|dashboard|chart|finance/.test(text)) return "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1000&q=85";
  if (/game|gaming|unity|unreal/.test(text)) return "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1000&q=85";
  if (/hardware|robot|iot|embedded/.test(text)) return "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=85";
  if (/shop|store|commerce|payment/.test(text)) return "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1000&q=85";
  return "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1000&q=85";
}

export default function ExplorePage() {
  const supabase = useMemo(() => createClient(), []);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("all");
  const [tag, setTag] = useState("all");
  const [sharing, setSharing] = useState("all");
  const [collabOnly, setCollabOnly] = useState(false);
  const [sort, setSort] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => { setDark(localStorage.getItem("build-log-theme") !== "light"); }, []);
  const toggleTheme = () => {
    const next = !dark; setDark(next);
    localStorage.setItem("build-log-theme", next ? "dark" : "light");
  };

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setError("");
      const [projectResult, voteResult] = await Promise.all([
        supabase.from("projects").select("id, author_id, title, tagline, description, github_repo_url, live_demo_url, thumbnail_url, tags, collab_status, created_at, github_language, github_license_spdx_id, sharing_mode").order("created_at", { ascending: false }),
        supabase.from("project_upvotes").select("project_id"),
      ]);
      if (!active) return;
      if (projectResult.error) { setError(projectResult.error.message); setLoading(false); return; }
      if (voteResult.error) { setError(voteResult.error.message); setLoading(false); return; }
      const raw = projectResult.data || [];
      const ids = [...new Set(raw.map(p => p.author_id))];
      let profiles: { id: string; username: string; full_name: string | null; avatar_url: string | null }[] = [];
      if (ids.length) {
        const result = await supabase.from("profiles").select("id, username, full_name, avatar_url").in("id", ids);
        if (!active) return;
        if (result.error) { setError(result.error.message); setLoading(false); return; }
        profiles = result.data || [];
      }
      const profileMap = new Map(profiles.map(p => [p.id, p]));
      const counts = new Map<string, number>();
      (voteResult.data || []).forEach(v => counts.set(v.project_id, (counts.get(v.project_id) || 0) + 1));
      setProjects(raw.map(p => {
        const maker = profileMap.get(p.author_id);
        return { ...p, votes: counts.get(p.id) || 0, maker: maker?.full_name || maker?.username || "NIAT Builder", username: maker?.username || "student", avatar: maker?.avatar_url || null };
      }));
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [supabase]);

  const languages = useMemo(() => [...new Set(projects.map(p => p.github_language).filter(Boolean) as string[])].sort(), [projects]);
  const tags = useMemo(() => [...new Set(projects.flatMap(p => p.tags || []))].sort(), [projects]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter(p => {
      const searchable = [p.title, p.tagline || "", p.description || "", p.maker, p.username, p.github_language || "", ...(p.tags || [])].join(" ").toLowerCase();
      return (!q || searchable.includes(q)) &&
        (language === "all" || p.github_language === language) &&
        (tag === "all" || (p.tags || []).includes(tag)) &&
        (sharing === "all" || (p.sharing_mode || "showcase") === sharing) &&
        (!collabOnly || p.collab_status === "open");
    }).sort((a, b) => sort === "trending" ? b.votes - a.votes : sort === "az" ? a.title.localeCompare(b.title) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [projects, search, language, tag, sharing, collabOnly, sort]);

  const featuredProject = [...projects].sort((a, b) => b.votes - a.votes || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
  const trendingIds = new Set([...projects].sort((a, b) => b.votes - a.votes).slice(0, 3).filter(p => p.votes > 0).map(p => p.id));
  const recentlyShipped = [...projects].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 3);

  const clearFilters = () => { setSearch(""); setLanguage("all"); setTag("all"); setSharing("all"); setCollabOnly(false); setSort("newest"); };
  const activeFilters = !!search.trim() || language !== "all" || tag !== "all" || sharing !== "all" || collabOnly;
  const bg = dark ? "bg-[#100b0c] text-slate-100" : "bg-[#fffaf4] text-slate-900";
  const panel = dark ? "border-white/[0.09] bg-[#1b1113]" : "border-slate-200 bg-white";
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const border = dark ? "border-white/[0.09]" : "border-slate-200";
  const soft = dark ? "bg-white/[0.04]" : "bg-slate-50";
  const gradient = "bg-gradient-to-r from-red-600 via-amber-600 to-amber-600 hover:from-red-500 hover:via-amber-500 hover:to-amber-500";

  return <main className={`${bg} relative min-h-screen overflow-hidden transition-colors duration-300`}>
    <div className="pointer-events-none fixed inset-0 overflow-hidden"><div className="absolute -left-40 top-24 h-[480px] w-[480px] rounded-full bg-red-600/[0.16] blur-[135px]" /><div className="absolute right-[-10rem] top-48 h-[520px] w-[520px] rounded-full bg-orange-500/[0.12] blur-[145px]" /><div className="absolute left-[38%] top-[680px] h-[380px] w-[380px] rounded-full bg-amber-500/[0.08] blur-[130px]" />{dark && <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)", backgroundSize: "44px 44px" }} />}</div>
    <div className="relative z-10">
      <header className={`sticky top-0 z-40 border-b ${border} ${dark ? "bg-[#100b0c]/85" : "bg-white/85"} backdrop-blur-xl`}>
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-7">
          <a href="/" className="flex shrink-0 items-center gap-3"><img src="/phoenix-mark.webp" alt="Phoenix bird" className="h-10 w-9 rounded-lg bg-black object-contain" /><span className="text-xl font-black tracking-tight">Phoenix <span className="bg-gradient-to-r from-red-400 to-amber-300 bg-clip-text text-transparent">Innovation Hub</span><span className={`ml-2 hidden rounded-md border ${border} px-1.5 py-0.5 align-middle text-[9px] font-bold tracking-[0.18em] sm:inline-block ${muted}`}>NIAT</span></span></a>
          <nav className={`hidden items-center gap-6 text-sm font-medium md:flex ${muted}`}><a href="/" className="hover:text-orange-300">Home</a><a href="/explore" className="text-orange-300">Explore</a><a href="/#leaderboard" className="hover:text-orange-300">Leaderboard</a></nav>
          <div className="flex items-center gap-2"><button onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme" className={`rounded-xl border ${border} p-2.5 ${muted}`}><Sun size={17} /></button><a href="/submit" className={`rounded-xl px-3.5 py-2.5 text-sm font-bold text-white ${gradient}`}><Sparkles size={15} className="mr-2 inline" />Ship a project</a></div>
        </div>
      </header>

      <section className="mx-auto max-w-[1440px] px-4 pb-10 pt-10 sm:px-7 sm:pt-14">
        <div className="relative overflow-hidden rounded-[32px] border border-red-300/20 bg-gradient-to-br from-[#211447] via-[#151a35] to-[#092d3a] px-6 py-9 shadow-2xl shadow-red-950/30 sm:px-10 sm:py-12 lg:px-14">
          <div className="pointer-events-none absolute -right-12 -top-24 h-80 w-80 rounded-full border-[42px] border-orange-300/10" />
          <div className="pointer-events-none absolute right-[18%] top-8 h-24 w-24 rounded-full bg-amber-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-[38%] h-64 w-64 rounded-full bg-red-400/20 blur-3xl" />
          <div className="relative grid items-end gap-9 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-orange-200/25 bg-orange-300/10 px-3.5 py-2 text-xs font-bold text-orange-100"><span className="h-2 w-2 animate-pulse rounded-full bg-lime-300" /> THE NIAT CREATIVE PLAYGROUND <Sparkles size={14} className="text-amber-200" /></div>
              <h1 className="max-w-3xl text-4xl font-black leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-7xl">Ideas are cool.<br /><span className="bg-gradient-to-r from-amber-300 via-red-200 to-orange-200 bg-clip-text text-transparent">What you build is cooler.</span></h1>
              <p className="mt-5 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">A colourful corner of Phoenix Innovation Hub to find unexpected ideas, discover student-made tools, and meet the makers turning “what if?” into “it works!”</p>
              <div className="mt-7 flex flex-wrap gap-3"><a href="#gallery" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-black text-red-950 shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-orange-100">Explore the gallery <ArrowUpRight size={16} /></a><a href="/submit" className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/15"><Rocket size={16} /> Share your build</a></div>
            </div>
            <div className="relative hidden min-w-[245px] rotate-2 lg:block"><div className="rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl backdrop-blur-xl"><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-[0.18em] text-orange-100">Made at NIAT</span><Sparkles size={18} className="text-amber-200" /></div><div className="mt-7 flex items-end gap-2"><span className="text-6xl font-black leading-none text-white">{projects.length}</span><span className="pb-1 text-sm font-semibold text-slate-200">projects<br />and counting</span></div><div className="mt-6 flex flex-wrap gap-2 text-[10px] font-bold"><span className="rounded-full bg-amber-400/20 px-3 py-1.5 text-amber-100">MAKE</span><span className="rounded-full bg-orange-300/20 px-3 py-1.5 text-orange-100">SHIP</span><span className="rounded-full bg-lime-300/20 px-3 py-1.5 text-lime-100">REPEAT</span></div></div><div className="absolute -right-5 -top-5 grid h-12 w-12 place-items-center rounded-2xl bg-amber-300 text-2xl shadow-xl">✦</div><div className="absolute -bottom-5 -left-5 rounded-xl border border-white/15 bg-[#17213c] px-4 py-2 text-xs font-black text-orange-100 shadow-xl">YOUR NEXT FAVOURITE BUILD ↗</div></div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">{[["PROJECTS", projects.length, "from-red-500/20 to-amber-500/10", "text-amber-200"], ["LANGUAGES", languages.length, "from-orange-500/20 to-amber-500/10", "text-orange-200"], ["ON DISPLAY", visible.length, "from-lime-500/20 to-emerald-500/10", "text-lime-200"]].map(([label, value, shade, tint]) => <div key={label} className={`rounded-2xl border ${border} bg-gradient-to-br ${shade} px-4 py-3 sm:px-5 sm:py-4`}><p className={`text-[9px] font-black tracking-[0.18em] ${muted}`}>{label}</p><p className={`mt-1 text-2xl font-black tabular-nums sm:text-3xl ${tint}`}>{value}</p></div>)}</div>
      </section>

      {!loading && !error && projects.length > 0 && <section className="mx-auto grid max-w-[1440px] gap-5 px-4 pb-8 sm:px-7 lg:grid-cols-[1.1fr_0.9fr]">
        {featuredProject && <a href={`/project/${featuredProject.id}`} className="group relative overflow-hidden rounded-[28px] border border-amber-300/20 bg-gradient-to-br from-[#332047] via-[#1d1b36] to-[#102c3a] p-6 shadow-xl transition hover:-translate-y-1 hover:border-amber-300/40 sm:p-8">
          <div className="absolute -right-10 -top-14 h-56 w-56 rounded-full border-[28px] border-amber-200/10" />
          <div className="relative flex h-full flex-col justify-between gap-8 sm:flex-row sm:items-end">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-200/25 bg-amber-200/10 px-3 py-1.5 text-[10px] font-black tracking-widest text-amber-200"><Sparkles size={13} /> COMMUNITY SPOTLIGHT</span>
              <h2 className="mt-5 text-2xl font-black text-white sm:text-3xl">{featuredProject.title}</h2>
              <p className="mt-2 max-w-lg text-sm leading-6 text-slate-300">{featuredProject.tagline || featuredProject.description || "A project made by the NIAT community."}</p>
              <p className="mt-4 text-xs font-semibold text-orange-200">by {featuredProject.maker} · {featuredProject.votes} community upvotes</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl bg-white px-4 py-3 text-xs font-black text-red-950 transition group-hover:bg-amber-100 sm:self-auto">Meet the project <ArrowUpRight size={15} /></span>
          </div>
        </a>}
        <div className={`rounded-[28px] border ${border} ${panel} p-5 sm:p-6`}>
          <div className="mb-4 flex items-center justify-between"><div><p className="flex items-center gap-2 text-[10px] font-black tracking-[0.18em] text-orange-300"><Rocket size={13} /> FRESH OFF THE PRESS</p><h2 className="mt-1 text-lg font-black">Recently shipped</h2></div><span className={`text-[10px] ${muted}`}>Latest builds</span></div>
          <div className="space-y-3">{recentlyShipped.map((p, i) => <a key={p.id} href={`/project/${p.id}`} className={`flex items-center gap-3 rounded-xl border ${border} ${soft} p-3 transition hover:border-orange-300/30`}>
            <div className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br ${gradients[i % gradients.length]}`}><img src={p.thumbnail_url || getExplorePreview(p)} alt={`${p.title} preview`} className="h-full w-full object-cover" /></div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{p.title}</p><p className={`mt-0.5 truncate text-[10px] ${muted}`}>by {p.maker} · {new Date(p.created_at).toLocaleDateString()}</p></div><ArrowUpRight size={15} className={muted} />
          </a>)}</div>
        </div>
      </section>}

      <section id="gallery" className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-7">
        <div className={`rounded-3xl border ${panel} p-4 shadow-2xl shadow-red-950/10 sm:p-5`}>
          <div className="flex flex-col gap-3 lg:flex-row"><label className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl border ${border} ${soft} px-4`}><Search size={18} className={muted} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search projects, technologies, tags, or builders..." className="w-full bg-transparent py-3.5 text-sm outline-none placeholder:text-slate-500" />{search && <button onClick={() => setSearch("")} aria-label="Clear search" className={muted}><X size={16} /></button>}</label>
            <div className="flex gap-2"><label className={`flex flex-1 items-center gap-2 rounded-xl border ${border} ${soft} px-3 sm:min-w-40`}><SlidersHorizontal size={15} className={muted} /><select value={sort} onChange={e => setSort(e.target.value)} className="w-full bg-transparent py-3 text-xs font-semibold outline-none"><option value="newest">Newest first</option><option value="trending">Most upvoted</option><option value="az">Name A–Z</option></select></label><button onClick={() => setShowFilters(v => !v)} className={`inline-flex items-center gap-2 rounded-xl border ${border} px-4 py-3 text-xs font-bold`}><Filter size={15} /> Filters</button></div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2"><span className={`mr-1 text-[10px] font-bold uppercase tracking-widest ${muted}`}>Sharing</span>{[["all", "All projects"], ["showcase", "Showcase"], ["open_source", "Open source"]].map(([value, label]) => <button key={value} onClick={() => setSharing(value)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${sharing === value ? "border-orange-400/40 bg-orange-400/10 text-orange-300" : `${border} ${muted}`}`}>{label}</button>)}<button onClick={() => setCollabOnly(v => !v)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${collabOnly ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" : `${border} ${muted}`}`}><Users size={12} className="mr-1 inline" />Open to collaborators</button></div>
          {showFilters && <div className={`mt-4 grid gap-3 border-t ${border} pt-4 sm:grid-cols-2`}><label><span className={`mb-2 block text-[10px] font-bold uppercase tracking-widest ${muted}`}>Programming language</span><select value={language} onChange={e => setLanguage(e.target.value)} className={`w-full rounded-xl border ${border} ${soft} px-3 py-3 text-sm`}><option value="all">All languages</option>{languages.map(x => <option key={x} value={x}>{x}</option>)}</select></label><label><span className={`mb-2 block text-[10px] font-bold uppercase tracking-widest ${muted}`}>Project tag</span><select value={tag} onChange={e => setTag(e.target.value)} className={`w-full rounded-xl border ${border} ${soft} px-3 py-3 text-sm`}><option value="all">All tags</option>{tags.map(x => <option key={x} value={x}>{x}</option>)}</select></label></div>}
          {activeFilters && <div className={`mt-4 flex items-center justify-between border-t ${border} pt-3`}><p className={`text-xs ${muted}`}>Filters are narrowing your discovery feed.</p><button onClick={clearFilters} className="text-xs font-bold text-orange-300">Clear all filters</button></div>}
        </div>

        <div className="mb-6 mt-10 flex flex-wrap items-end justify-between gap-3"><div><p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300"><Flame size={14} /> THE COMMUNITY GALLERY</p><h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">A little inspiration goes a long way<span className="text-orange-300">.</span></h2><p className={`mt-2 text-sm ${muted}`}>Scroll around. Find something brilliant. Give a builder some love.</p></div><p className={`rounded-full border ${border} ${panel} px-3 py-2 text-xs font-bold ${muted}`}>{visible.length} {visible.length === 1 ? "project" : "projects"} to explore</p></div>
        {loading ? <div className={`rounded-2xl border ${panel} py-20 text-center`}><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-red-400/20 border-t-orange-300" /><p className={`mt-4 text-sm ${muted}`}>Finding the latest builds...</p></div> : error ? <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-sm text-red-300"><b>Could not load Explore.</b><p className="mt-2">{error}</p><button onClick={() => window.location.reload()} className="mt-4 underline">Try again</button></div> : visible.length === 0 ? <div className={`rounded-3xl border border-dashed ${border} ${panel} px-6 py-16 text-center`}><Code2 size={30} className="mx-auto text-red-300" /><h3 className="mt-5 text-xl font-black">No builds found.</h3><p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>Try a different search or clear some filters.</p><button onClick={clearFilters} className={`mt-6 rounded-xl px-5 py-3 text-sm font-bold text-white ${gradient}`}>Clear filters</button></div> :
          <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-3">{visible.map((p, i) => <article key={p.id} className={`group flex h-full w-full flex-col overflow-hidden rounded-[26px] border ${panel} shadow-lg shadow-black/10 transition duration-300 hover:-translate-y-1.5 hover:border-amber-300/40 hover:shadow-2xl hover:shadow-red-950/30`}>
            <a href={`/project/${p.id}`} className={`relative block overflow-hidden bg-gradient-to-br ${gradients[i % gradients.length]} h-56`}><img src={p.thumbnail_url || getExplorePreview(p)} alt={`${p.title} preview`} className="h-full w-full object-cover transition duration-700 group-hover:scale-110" />{false && <div className="absolute inset-0 flex items-center justify-center"><div className="absolute h-52 w-52 rounded-full border border-white/15" /><div className="absolute h-36 w-36 rounded-full border border-white/15" /><div className="absolute -right-5 top-8 h-24 w-24 rounded-full bg-amber-300/20 blur-2xl" /><div className="relative grid h-20 w-20 place-items-center rounded-[26px] border border-white/25 bg-black/20 text-white shadow-2xl backdrop-blur-sm"><Code2 size={36} /></div><span className="absolute bottom-5 left-5 text-[10px] font-black tracking-[0.22em] text-white/70">BUILT WITH CURIOSITY</span></div>}<div className="absolute left-4 top-4 flex flex-wrap gap-2">{trendingIds.has(p.id) && <span className="inline-flex items-center gap-1 rounded-full border border-orange-200/30 bg-orange-500/90 px-2.5 py-1 text-[10px] font-black text-white"><Flame size={11} /> TRENDING</span>}<span className="rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-[10px] font-bold text-white">{p.sharing_mode === "open_source" ? "OPEN SOURCE" : "SHOWCASE"}</span>{p.collab_status === "open" && <span className="rounded-full border border-emerald-300/30 bg-emerald-500/80 px-2.5 py-1 text-[10px] font-bold text-white">COLLAB OPEN</span>}</div><span className="absolute bottom-4 right-4 rounded-full border border-white/20 bg-black/40 px-3 py-1.5 text-[10px] font-bold text-white">{p.github_language || "PROJECT"}</span></a>
            <div className="flex flex-1 flex-col bg-gradient-to-b from-white/[0.025] to-transparent p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><a href={`/project/${p.id}`} className="text-lg font-black tracking-tight transition-colors group-hover:text-orange-300">{p.title} <ArrowUpRight size={14} className="inline" /></a><p className={`mt-1 text-xs ${muted}`}>by <b>{p.maker}</b> · @{p.username}</p></div><span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-xs font-black text-amber-200"><Heart size={13} />{p.votes}</span></div>
              <p className={`mt-3 line-clamp-2 min-h-10 text-sm leading-5 ${muted}`}>{p.tagline || p.description || "A new project from the NIAT community."}</p>
              {!!p.tags?.length && <div className="mt-4 flex min-h-10 flex-wrap content-start gap-1.5">{p.tags.slice(0, 4).map((t, n) => <button key={t} onClick={() => setTag(t)} className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${n % 2 ? "border-orange-400/20 bg-orange-500/10 text-orange-300" : "border-red-400/20 bg-red-500/10 text-red-300"}`}>{t}</button>)}</div>}
              <div className={`mt-auto flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-t ${border} pt-4`}>{p.github_language && <span className={`inline-flex items-center gap-1.5 text-[11px] ${muted}`}><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: languageColors[p.github_language] || "#8b949e" }} />{p.github_language}</span>}{p.github_license_spdx_id && <span className={`inline-flex items-center gap-1 text-[11px] ${muted}`}><Check size={12} className="text-emerald-400" />{p.github_license_spdx_id}</span>}</div>
              <div className="mt-4 flex items-center justify-between"><a href={`/project/${p.id}`} className="inline-flex items-center gap-1 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-black text-red-200 transition hover:bg-red-500/20">Explore build <ArrowUpRight size={13} /></a><div className="flex items-center gap-3">{p.github_repo_url && <a href={p.github_repo_url} target="_blank" rel="noreferrer" aria-label="GitHub repository" className={muted}><Github size={15} /></a>}{p.live_demo_url && <a href={p.live_demo_url} target="_blank" rel="noreferrer" aria-label="Live demo" className="text-orange-300"><ExternalLink size={15} /></a>}</div></div><p className={`mt-auto pt-3 text-[10px] ${muted}`}>{new Date(p.created_at).toLocaleDateString()}</p>
            </div>
          </article>)}</div>}
      </section>
      <footer className={`border-t ${border} px-4 py-7 sm:px-7`}><div className="mx-auto flex max-w-[1440px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><a href="/" className="text-sm font-black">Phoenix <span className="text-amber-300">Innovation Hub</span> <span className={`ml-1 text-xs font-medium ${muted}`}>· Made for NIAT builders</span></a><p className={`text-xs ${muted}`}>Ship it. Show it. Grow together.</p><a href="/" className={`text-xs font-bold ${muted}`}>Back home ↑</a></div></footer>
    </div>
  </main>;
}
