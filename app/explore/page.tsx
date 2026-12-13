 "use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight, Check, Code2, ExternalLink, Filter, Flame, Github,
  Heart, Layers3, Search, SlidersHorizontal, Sparkles, Sun, Users, X,
  BrainCircuit, BarChart3, Gamepad2, Cpu, Globe2, Smartphone, Palette,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Project = {
  id: string;
  author_id: string;
  title: string;
  tagline: string | null;
  description: string | null;
  github_repo_url: string | null;
  live_demo_url: string | null;
  thumbnail_url: string | null;
  tags: string[] | null;
  collab_status: string | null;
  created_at: string;
  github_language: string | null;
  github_license_spdx_id: string | null;
  sharing_mode: string | null;
  votes: number;
  maker: string;
  username: string;
  avatar: string | null;
};

const languageColors: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5",
  Java: "#b07219", HTML: "#e34c26", CSS: "#dc2626", Rust: "#dea584",
  Go: "#00ADD8", C: "#8b949e", "C++": "#f34b7d", PHP: "#4F5D95",
  Ruby: "#cc342d", Swift: "#F05138",
};

const categoryDefinitions = [
  { id: "all", label: "All projects", icon: Layers3, match: () => true, tint: "amber" },
  { id: "ai", label: "AI & Machine Learning", icon: BrainCircuit, match: (s: string) => /ai|ml|machine learning|model|neural|chatbot|llm|vision/.test(s), tint: "orange" },
  { id: "web", label: "Web & Developer tools", icon: Globe2, match: (s: string) => /web|frontend|backend|full.?stack|javascript|typescript|react|next|api|developer|website/.test(s), tint: "red" },
  { id: "data", label: "Data & Analytics", icon: BarChart3, match: (s: string) => /data|analytics|dashboard|chart|finance|visuali[sz]ation|sql/.test(s), tint: "gold" },
  { id: "games", label: "Games & Interactive", icon: Gamepad2, match: (s: string) => /game|gaming|unity|unreal|3d|interactive/.test(s), tint: "rose" },
  { id: "hardware", label: "Hardware & IoT", icon: Cpu, match: (s: string) => /hardware|robot|iot|embedded|arduino|raspberry|electronics/.test(s), tint: "copper" },
  { id: "mobile", label: "Mobile apps", icon: Smartphone, match: (s: string) => /mobile|android|ios|flutter|react native|app/.test(s), tint: "amber" },
  { id: "design", label: "Design & Creative", icon: Palette, match: (s: string) => /design|creative|ui|ux|graphic|art|figma/.test(s), tint: "orange" },
];

const previewImages = [
  "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1200&q=85",
];

function projectText(project: Project) {
  return `${project.title} ${project.tagline || ""} ${project.description || ""} ${(project.tags || []).join(" ")} ${project.github_language || ""}`.toLowerCase();
}

function getExplorePreview(project: Project) {
  const text = projectText(project);
  if (/ai|ml|machine|model|neural|chatbot|llm/.test(text)) return "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1200&q=85";
  if (/data|analytics|dashboard|chart|finance/.test(text)) return "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=85";
  if (/game|gaming|unity|unreal/.test(text)) return "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=85";
  if (/hardware|robot|iot|embedded/.test(text)) return "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=85";
  if (/shop|store|commerce|payment/.test(text)) return "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=85";
  if (/mobile|android|ios|flutter/.test(text)) return "https://images.unsplash.com/photo-1512941937669-90a1b58e7e9?auto=format&fit=crop&w=1200&q=85";
  if (/design|figma|creative|ui|ux/.test(text)) return "https://images.unsplash.com/photo-1558655146-d09347e92766?auto=format&fit=crop&w=1200&q=85";
  return previewImages[0];
}

export default function ExplorePage() {

  useEffect(() => {
    const syncTheme = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    window.addEventListener("pin-theme-change", syncTheme);
    return () => window.removeEventListener("pin-theme-change", syncTheme);
  }, []);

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
  const [sort, setSort] = useState("trending");
  const [showFilters, setShowFilters] = useState(false);
  const [category, setCategory] = useState("all");

  useEffect(() => {
    setDark(localStorage.getItem("build-log-theme") !== "light");
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("build-log-theme", next ? "dark" : "light");
    document.documentElement.dataset.theme = next ? "dark" : "light";
    window.dispatchEvent(new CustomEvent("pin-theme-change", { detail: next ? "dark" : "light" }));
  };

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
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
        return {
          ...p,
          votes: counts.get(p.id) || 0,
          maker: maker?.full_name || maker?.username || "NIAT Builder",
          username: maker?.username || "student",
          avatar: maker?.avatar_url || null,
        };
      }));
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [supabase]);

  const languages = useMemo(() => [...new Set(projects.map(p => p.github_language).filter(Boolean) as string[])].sort(), [projects]);
  const tags = useMemo(() => [...new Set(projects.flatMap(p => p.tags || []))].sort(), [projects]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    categoryDefinitions.forEach(c => {
      counts[c.id] = c.id === "all" ? projects.length : projects.filter(p => c.match(projectText(p))).length;
    });
    return counts;
  }, [projects]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter(p => {
      const searchable = [p.title, p.tagline || "", p.description || "", p.maker, p.username, p.github_language || "", ...(p.tags || [])].join(" ").toLowerCase();
      const categoryMatch = categoryDefinitions.find(c => c.id === category)?.match(projectText(p)) ?? true;
      return (!q || searchable.includes(q)) &&
        categoryMatch &&
        (language === "all" || p.github_language === language) &&
        (tag === "all" || (p.tags || []).includes(tag)) &&
        (sharing === "all" || (p.sharing_mode || "showcase") === sharing) &&
        (!collabOnly || p.collab_status === "open");
    }).sort((a, b) =>
      sort === "trending" ? b.votes - a.votes || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      : sort === "az" ? a.title.localeCompare(b.title)
      : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [projects, search, category, language, tag, sharing, collabOnly, sort]);

  const trending = useMemo(() => [...projects].sort((a, b) => b.votes - a.votes || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 4), [projects]);
  const clearFilters = () => {
    setSearch(""); setLanguage("all"); setTag("all"); setSharing("all");
    setCollabOnly(false); setSort("trending"); setCategory("all");
  };
  const activeFilters = !!search.trim() || category !== "all" || language !== "all" || tag !== "all" || sharing !== "all" || collabOnly;

  const bg = dark ? "bg-[#0b0a09] text-[#f7f1e8]" : "bg-[#fbf8f2] text-[#211b16]";
  const panel = dark ? "border-white/[0.09] bg-[#151311]" : "border-[#e9dfd1] bg-white";
  const muted = dark ? "text-[#a9a097]" : "text-[#796e63]";
  const border = dark ? "border-white/[0.09]" : "border-[#e9dfd1]";
  const soft = dark ? "bg-white/[0.035]" : "bg-[#f7f2e9]";
  const action = "bg-gradient-to-r from-[#b72d22] to-[#d45a25] hover:from-[#ca3528] hover:to-[#e36a2c]";

  return (
    <main className={`${bg} relative min-h-screen overflow-hidden transition-colors duration-300`}>
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-48 top-20 h-[440px] w-[440px] rounded-full bg-[#a52a20]/[0.12] blur-[140px]" />
        <div className="absolute -right-40 top-64 h-[460px] w-[460px] rounded-full bg-[#c58b32]/[0.09] blur-[150px]" />
      </div>

      <div className="relative z-10">
        <header className={`sticky top-0 z-40 border-b ${border} ${dark ? "bg-[#0b0a09]/90" : "bg-[#fbf8f2]/90"} backdrop-blur-xl`}>
          <div className="mx-auto flex max-w-[1480px] items-center justify-between gap-4 px-4 py-3 sm:px-7">
            <Link href="/" className="flex shrink-0 items-center gap-3">
              <img src="/phoenix-mark.webp" alt="Phoenix bird" className="h-10 w-9 rounded-lg bg-black object-contain" />
              <span className="text-lg font-black tracking-tight sm:text-xl">Phoenix <span className="text-[#e0a642]">Innovation Hub</span><span className={`ml-2 hidden rounded-md border ${border} px-1.5 py-0.5 align-middle text-[9px] font-bold tracking-[0.18em] sm:inline-block ${muted}`}>PIN</span></span>
            </Link>
            <nav className={`hidden items-center gap-6 text-sm font-semibold md:flex ${muted}`}>
              <Link href="/" className="transition hover:text-[#e4b24f]">Home</Link>
              <a href="/explore" className="text-[#e4b24f]">Explore</a>
              <Link href="/#leaderboard" className="transition hover:text-[#e4b24f]">Leaderboard</Link>
            </nav>
            <div className="flex items-center gap-2">
              <button onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme" className={`rounded-xl border ${border} p-2.5 ${muted}`}><Sun size={17} /></button>
              <a href="/submit" className={`rounded-xl px-3.5 py-2.5 text-sm font-bold text-white transition ${action}`}><Sparkles size={15} className="mr-2 inline" />Ship a project</a>
            </div>
          </div>
        </header>

        <section className="mx-auto max-w-[1480px] px-4 pb-8 pt-8 sm:px-7 sm:pt-11">
          <div className={`relative overflow-hidden rounded-[30px] border ${dark ? "border-[#a94c2e]/30 bg-[#17100d]" : "border-[#e9d7bd] bg-[#f3e9d9]"} px-6 py-8 sm:px-10 sm:py-10`}>
            <div className="pointer-events-none absolute -right-16 -top-24 h-80 w-80 rounded-full border-[38px] border-[#d39a3a]/[0.08]" />
            <div className="pointer-events-none absolute -bottom-28 right-[18%] h-72 w-72 rounded-full bg-[#bd3827]/[0.14] blur-3xl" />
            <div className="relative grid items-end gap-8 lg:grid-cols-[1fr_auto]">
              <div>
                <div className={`mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] ${dark ? "border-[#d7a64a]/25 bg-[#d7a64a]/[0.08] text-[#e7bd69]" : "border-[#c89a4b]/40 bg-white/60 text-[#8e5b20]"}`}><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d49a38]" /> Discover what NIAT is building</div>
                <h1 className={`max-w-4xl text-4xl font-black leading-[1.04] tracking-tight sm:text-5xl lg:text-6xl ${dark ? "text-[#fff8ed]" : "text-[#211812]"}`}>Find your next<br className="hidden sm:block" /> <span className="text-[#d99b37]">favorite build.</span></h1>
                <p className={`mt-4 max-w-2xl text-sm leading-7 sm:text-base ${muted}`}>Explore student projects by category, see what’s gaining momentum, and find the people building things worth sharing.</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <a href="#discover" className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-lg shadow-black/20 transition hover:-translate-y-0.5 ${action}`}>Browse projects <ArrowUpRight size={16} /></a>
                  <a href="/submit" className={`inline-flex items-center gap-2 rounded-xl border ${border} ${soft} px-5 py-3 text-sm font-bold transition hover:border-[#d49a38]/50`}><Sparkles size={16} className="text-[#d49a38]" /> Share your work</a>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:min-w-[300px]">
                {[
                  ["PROJECTS", projects.length],
                  ["CATEGORIES", categoryDefinitions.length - 1],
                  ["BUILDERS", new Set(projects.map(p => p.author_id)).size],
                ].map(([label, value]) => (
                  <div key={label} className={`rounded-2xl border ${dark ? "border-white/10 bg-white/[0.045]" : "border-white/80 bg-white/70"} p-3 sm:p-4`}>
                    <p className={`text-[9px] font-black tracking-[0.16em] ${muted}`}>{label}</p>
                    <p className="mt-2 text-2xl font-black tabular-nums text-[#dfa744] sm:text-3xl">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1480px] px-4 pb-7 sm:px-7">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#d49a38]">Explore by interest</p><h2 className="mt-1 text-xl font-black sm:text-2xl">Find your corner of innovation</h2></div>
            <span className={`hidden text-xs ${muted} sm:block`}>Choose a category to focus your feed</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
            {categoryDefinitions.filter(c => c.id !== "all").map(c => {
              const Icon = c.icon;
              const selected = category === c.id;
              return (
                <button key={c.id} onClick={() => { setCategory(selected ? "all" : c.id); document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" }); }} className={`group flex min-h-[112px] flex-col justify-between rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-1 ${selected ? "border-[#d49a38]/60 bg-[#d49a38]/[0.12] shadow-lg shadow-[#8d4b16]/10" : `${border} ${panel} hover:border-[#d49a38]/40`}`}>
                  <div className="flex items-center justify-between"><span className={`grid h-9 w-9 place-items-center rounded-xl ${selected ? "bg-[#d49a38] text-[#1b1208]" : dark ? "bg-white/[0.06] text-[#dca84c]" : "bg-[#f2e8d8] text-[#a96d25]"}`}><Icon size={18} /></span><span className={`text-xs font-bold tabular-nums ${muted}`}>{categoryCounts[c.id] || 0}</span></div>
                  <span className="mt-4 text-xs font-bold leading-4 sm:text-sm">{c.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {projects.length > 0 && !loading && (
          <section className="mx-auto max-w-[1480px] px-4 pb-8 sm:px-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div><p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-[#d49a38]"><Flame size={14} /> Community pulse</p><h2 className="mt-1 text-xl font-black sm:text-2xl">Trending right now</h2></div>
              <button onClick={() => { setSort("trending"); setCategory("all"); }} className={`text-xs font-bold ${muted} transition hover:text-[#d49a38]`}>See all trending <ArrowUpRight size={13} className="inline" /></button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {trending.map((p, i) => (
                <a href={`/project/${p.id}`} key={p.id} className={`group flex items-center gap-3 rounded-2xl border ${border} ${panel} p-3 transition hover:-translate-y-0.5 hover:border-[#d49a38]/40`}>
                  <div className="relative h-[68px] w-[78px] shrink-0 overflow-hidden rounded-xl bg-black"><img src={p.thumbnail_url || getExplorePreview(p)} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-110" /><span className="absolute left-1.5 top-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-black text-[#f1c46e]">#{i + 1}</span></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{p.title}</p><p className={`mt-1 truncate text-[11px] ${muted}`}>by {p.maker}</p><p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[#e2b04e]"><Heart size={11} /> {p.votes} upvotes</p></div><ArrowUpRight size={15} className={`${muted} shrink-0`} />
                </a>
              ))}
            </div>
          </section>
        )}

        <section id="discover" className="mx-auto max-w-[1480px] px-4 pb-16 sm:px-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#d49a38]">The project directory</p><h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{category === "all" ? "Explore all projects" : categoryDefinitions.find(c => c.id === category)?.label}</h2><p className={`mt-1 text-sm ${muted}`}>Find a project, learn how it was made, and connect with its builder.</p></div>
            <span className={`rounded-full border ${border} ${panel} px-3 py-2 text-xs font-bold ${muted}`}>{visible.length} {visible.length === 1 ? "project" : "projects"}</span>
          </div>

          <div className={`mb-6 rounded-2xl border ${border} ${panel} p-3 sm:p-4`}>
            <div className="flex flex-col gap-3 lg:flex-row">
              <label className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl border ${border} ${soft} px-4`}><Search size={17} className={muted} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search projects, technologies, tags, or builders..." className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-slate-500" />{search && <button onClick={() => setSearch("")} aria-label="Clear search" className={muted}><X size={16} /></button>}</label>
              <div className="flex gap-2">
                <label className={`flex flex-1 items-center gap-2 rounded-xl border ${border} ${soft} px-3 sm:min-w-40`}><SlidersHorizontal size={15} className={muted} /><select value={sort} onChange={e => setSort(e.target.value)} className="w-full bg-transparent py-3 text-xs font-semibold outline-none"><option value="trending">Trending first</option><option value="newest">Newest first</option><option value="az">Name A–Z</option></select></label>
                <button onClick={() => setShowFilters(v => !v)} className={`inline-flex items-center gap-2 rounded-xl border ${border} px-4 py-3 text-xs font-bold transition hover:border-[#d49a38]/50`}><Filter size={15} /> Filters</button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {[["all", "Everything"], ["showcase", "Showcase"], ["open_source", "Open source"]].map(([value, label]) => <button key={value} onClick={() => setSharing(value)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${sharing === value ? "border-[#d49a38]/50 bg-[#d49a38]/[0.12] text-[#e4b65c]" : `${border} ${muted} hover:border-[#d49a38]/30`}`}>{label}</button>)}
              <button onClick={() => setCollabOnly(v => !v)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${collabOnly ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" : `${border} ${muted}`}`}><Users size={12} className="mr-1 inline" />Open to collaborators</button>
            </div>
            {showFilters && <div className={`mt-4 grid gap-3 border-t ${border} pt-4 sm:grid-cols-2`}><label><span className={`mb-2 block text-[10px] font-bold uppercase tracking-widest ${muted}`}>Programming language</span><select value={language} onChange={e => setLanguage(e.target.value)} className={`w-full rounded-xl border ${border} ${soft} px-3 py-3 text-sm`}><option value="all">All languages</option>{languages.map(x => <option key={x} value={x}>{x}</option>)}</select></label><label><span className={`mb-2 block text-[10px] font-bold uppercase tracking-widest ${muted}`}>Project tag</span><select value={tag} onChange={e => setTag(e.target.value)} className={`w-full rounded-xl border ${border} ${soft} px-3 py-3 text-sm`}><option value="all">All tags</option>{tags.map(x => <option key={x} value={x}>{x}</option>)}</select></label></div>}
            {activeFilters && <div className={`mt-3 flex items-center justify-between border-t ${border} pt-3`}><p className={`text-xs ${muted}`}>Your feed is filtered.</p><button onClick={clearFilters} className="text-xs font-bold text-[#e1ad4b]">Clear all filters</button></div>}
          </div>

          {loading ? <div className={`rounded-2xl border ${panel} py-20 text-center`}><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#d49a38]/20 border-t-[#d49a38]" /><p className={`mt-4 text-sm ${muted}`}>Finding the latest builds...</p></div>
          : error ? <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-sm text-red-300"><b>Could not load Explore.</b><p className="mt-2">{error}</p><button onClick={() => window.location.reload()} className="mt-4 underline">Try again</button></div>
          : visible.length === 0 ? <div className={`rounded-3xl border border-dashed ${border} ${panel} px-6 py-16 text-center`}><Code2 size={30} className="mx-auto text-[#d49a38]" /><h3 className="mt-5 text-xl font-black">No builds found yet.</h3><p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>Try another category or clear some filters to see more projects.</p><button onClick={clearFilters} className={`mt-6 rounded-xl px-5 py-3 text-sm font-bold text-white ${action}`}>Clear filters</button></div>
          : <div className="grid auto-rows-fr grid-cols-1 items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((p, i) => (
                <article key={p.id} className={`group flex h-full flex-col overflow-hidden rounded-[22px] border ${panel} shadow-lg shadow-black/[0.08] transition duration-300 hover:-translate-y-1 hover:border-[#d49a38]/40 hover:shadow-xl`}>
                  <a href={`/project/${p.id}`} className="relative block h-52 overflow-hidden bg-black sm:h-56">
                    <img src={p.thumbnail_url || getExplorePreview(p)} alt={`${p.title} preview`} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/10" />
                    <div className="absolute left-4 top-4 flex flex-wrap gap-2">{i < 3 && p.votes > 0 && <span className="inline-flex items-center gap-1 rounded-full border border-[#f0c36b]/30 bg-black/65 px-2.5 py-1 text-[10px] font-black text-[#f0c36b]"><Flame size={11} /> TRENDING</span>}<span className="rounded-full border border-white/20 bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white">{p.sharing_mode === "open_source" ? "OPEN SOURCE" : "SHOWCASE"}</span>{p.collab_status === "open" && <span className="rounded-full border border-emerald-300/30 bg-emerald-950/70 px-2.5 py-1 text-[10px] font-bold text-emerald-200">COLLAB OPEN</span>}</div>
                    <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#f0c36b]">{p.github_language || "COMMUNITY PROJECT"}</p><h3 className="mt-1 truncate text-xl font-black text-white">{p.title}</h3></div><span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/20 bg-black/55 px-3 py-2 text-xs font-black text-white"><Heart size={13} className="text-[#e4b65c]" /> {p.votes}</span></div>
                  </a>
                  <div className="flex flex-1 flex-col p-5">
                    <p className={`text-xs ${muted}`}>Built by <b className={dark ? "text-[#eee1cf]" : "text-[#30251c]"}>{p.maker}</b> <span className="opacity-70">· @{p.username}</span></p>
                    <p className={`mt-3 line-clamp-2 min-h-10 text-sm leading-5 ${muted}`}>{p.tagline || p.description || "A new project from the NIAT community."}</p>
                    {!!p.tags?.length && <div className="mt-4 flex min-h-8 flex-wrap content-start gap-1.5">{p.tags.slice(0, 4).map(t => <button key={t} onClick={() => { setTag(t); document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" }); }} className={`rounded-lg border ${border} ${soft} px-2.5 py-1 text-[10px] font-semibold ${muted} transition hover:border-[#d49a38]/40`}>{t}</button>)}</div>}
                    <div className={`mt-auto flex items-center justify-between gap-3 border-t ${border} pt-4`}>
                      <a href={`/project/${p.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-[#d49a38]/[0.12] px-3 py-2 text-xs font-black text-[#e4b65c] transition hover:bg-[#d49a38]/20">View project <ArrowUpRight size={13} /></a>
                      <div className="flex items-center gap-3">{p.github_language && <span className={`inline-flex items-center gap-1.5 text-[10px] ${muted}`}><span className="h-2 w-2 rounded-full" style={{ backgroundColor: languageColors[p.github_language] || "#8b949e" }} />{p.github_language}</span>}{p.github_repo_url && <a href={p.github_repo_url} target="_blank" rel="noreferrer" aria-label="GitHub repository" className={muted}><Github size={15} /></a>}{p.live_demo_url && <a href={p.live_demo_url} target="_blank" rel="noreferrer" aria-label="Live demo" className="text-[#d49a38]"><ExternalLink size={15} /></a>}</div>
                    </div>
                    <p className={`mt-3 text-[10px] ${muted}`}>{new Date(p.created_at).toLocaleDateString()}</p>
                  </div>
                </article>
              ))}
            </div>}
        </section>

        <footer className={`border-t ${border} px-4 py-7 sm:px-7`}>
          <div className="mx-auto flex max-w-[1480px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Link href="/" className="flex items-center gap-2 text-sm font-black"><img src="/phoenix-mark.webp" alt="" className="h-7 w-6 rounded bg-black object-contain" />Phoenix <span className="text-[#dca342]">Innovation Hub</span><span className={`ml-1 text-xs font-medium ${muted}`}>· PIN Network</span></Link>
            <p className={`text-xs ${muted}`}>Discover. Build. Rise together.</p>
            <Link href="/" className={`text-xs font-bold ${muted}`}>Back home ↑</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
