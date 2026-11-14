
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Code2,
  Compass,
  Flame,
  Github,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  Users,
  Zap,
  Sun,
  Moon,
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
  campus: string | null;
  created_at: string;
  github_language: string | null;
  github_license_name: string | null;
  github_license_spdx_id: string | null;
  sharing_mode: string | null;
  votes: number;
  maker: string;
  username: string;
  avatar: string | null;
};

type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  rep_points: number;
  projectCount?: number;
  totalUpvotes?: number;
  achievementBadges?: string[];
};

const languageColors: Record<string, string> = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  Java: "#b07219",
  HTML: "#e34c26",
  CSS: "#8b5cf6",
  Rust: "#dea584",
  Go: "#00ADD8",
  C: "#8b949e",
  "C++": "#f34b7d",
  PHP: "#4F5D95",
  Ruby: "#cc342d",
  Swift: "#F05138",
};

const accents = [
  "from-violet-600/25 via-purple-500/10 to-transparent",
  "from-cyan-500/20 via-blue-500/10 to-transparent",
  "from-emerald-500/20 via-teal-500/10 to-transparent",
  "from-orange-500/20 via-rose-500/10 to-transparent",
];

// Generate relevant project artwork locally.
// Uploaded student thumbnails always take priority.
function projectArtwork(
  project: Pick<
    Project,
    "title" | "tagline" | "description" | "tags" | "github_language"
  >
) {
  const text = `${project.title} ${project.tagline || ""} ${
    project.description || ""
  } ${(project.tags || []).join(" ")} ${
    project.github_language || ""
  }`.toLowerCase();

  const palettes = [
    {
      keys: ["ai", "machine learning", "neural", "chatbot", "llm"],
      a: "#7c3aed",
      b: "#06b6d4",
      label: "AI / INTELLIGENCE",
    },
    {
      keys: ["game", "unity", "unreal", "gaming"],
      a: "#db2777",
      b: "#7c3aed",
      label: "GAME DEVELOPMENT",
    },
    {
      keys: ["health", "medical", "fitness", "care"],
      a: "#0d9488",
      b: "#2563eb",
      label: "HEALTH TECHNOLOGY",
    },
    {
      keys: ["web", "frontend", "website", "next", "react", "html"],
      a: "#2563eb",
      b: "#06b6d4",
      label: "WEB EXPERIENCE",
    },
    {
      keys: ["data", "analytics", "dashboard", "visual"],
      a: "#4f46e5",
      b: "#0891b2",
      label: "DATA & ANALYTICS",
    },
    {
      keys: ["robot", "iot", "hardware", "arduino", "embedded"],
      a: "#ea580c",
      b: "#7c3aed",
      label: "HARDWARE / IOT",
    },
    {
      keys: ["security", "cyber", "privacy", "blockchain"],
      a: "#0f766e",
      b: "#4f46e5",
      label: "SECURITY & SYSTEMS",
    },
  ];

  const palette = palettes.find((item) =>
    item.keys.some((key) => text.includes(key))
  ) || {
    a: "#6d28d9",
    b: "#0891b2",
    label: (project.github_language || "STUDENT PROJECT").toUpperCase(),
  };

  const title = project.title.replace(/[&<>]/g, "").slice(0, 28);

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg"
    width="1200" height="700" viewBox="0 0 1200 700">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="${palette.a}"/>
        <stop offset="1" stop-color="${palette.b}"/>
      </linearGradient>
      <radialGradient id="r">
        <stop stop-color="#fff" stop-opacity=".32"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </radialGradient>
      <pattern id="p" width="44" height="44"
        patternUnits="userSpaceOnUse">
        <path d="M44 0H0V44" fill="none"
          stroke="#fff" stroke-opacity=".13"/>
      </pattern>
    </defs>
    <rect width="1200" height="700" fill="#091226"/>
    <rect width="1200" height="700" fill="url(#g)" opacity=".78"/>
    <circle cx="940" cy="180" r="330" fill="url(#r)"/>
    <circle cx="950" cy="210" r="190" fill="none"
      stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
    <circle cx="950" cy="210" r="135" fill="none"
      stroke="#fff" stroke-opacity=".2" stroke-width="2"/>
    <path d="M0 520 360 300l190 130 250-220 400 290v200H0Z"
      fill="#050b19" opacity=".24"/>
    <rect width="1200" height="700" fill="url(#p)"/>
    <g fill="#fff">
      <text x="72" y="530" font-family="Arial,sans-serif"
        font-size="24" letter-spacing="8" opacity=".72">
        ${palette.label}
      </text>
      <text x="68" y="605" font-family="Arial,sans-serif"
        font-size="54" font-weight="700">
        ${title.replace(/&/g, "and")}
      </text>
    </g>
    <path d="M820 350l85-90 85 90-85 90z"
      fill="#fff" fill-opacity=".14"
      stroke="#fff" stroke-opacity=".55" stroke-width="3"/>
  </svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export default function Home() {
  const supabase = useMemo(() => createClient(), []);

  const [projects, setProjects] = useState<Project[]>([]);
  const [leaderboard, setLeaderboard] = useState<Profile[]>([]);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userVotes, setUserVotes] = useState<string[]>([]);
  const [sort, setSort] = useState<"trending" | "newest">("newest");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "open_source" | "showcase"
  >("all");
  const [loading, setLoading] = useState(true);
  const [voting, setVoting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);

  useEffect(() => {
    const saved = window.localStorage.getItem("build-log-theme");
    setDark(saved !== "light");
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    window.localStorage.setItem(
      "build-log-theme",
      next ? "dark" : "light"
    );
  };

  const loadData = useCallback(async (userId?: string) => {
    setLoading(true);
    setError("");

    try {
      const [projectResult, leaderboardResult, voteResult] =
        await Promise.all([
          supabase
            .from("projects")
            .select(
              "id, author_id, title, tagline, description, github_repo_url, live_demo_url, thumbnail_url, tags, collab_status, campus, created_at, github_language, github_license_name, github_license_spdx_id, sharing_mode"
            )
            .order("created_at", { ascending: false }),

          supabase
            .from("profiles")
            .select("id, username, full_name, avatar_url, rep_points")
            .order("rep_points", { ascending: false })
            .limit(5),

          supabase
            .from("project_upvotes")
            .select("project_id, user_id"),
        ]);

      if (projectResult.error) throw projectResult.error;
      if (leaderboardResult.error) throw leaderboardResult.error;
      if (voteResult.error) throw voteResult.error;

      const rawProjects = projectResult.data || [];
      const votes = voteResult.data || [];
      const authors = [...new Set(rawProjects.map((p) => p.author_id))];

      let authorProfiles: Profile[] = [];

      if (authors.length > 0) {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url, rep_points")
          .in("id", authors);

        if (profileError) throw profileError;
        authorProfiles = data || [];
      }

      const profileMap = new Map(
        authorProfiles.map((p) => [p.id, p])
      );

      const enrichedProjects: Project[] = rawProjects.map((p) => {
        const author = profileMap.get(p.author_id);

        return {
          ...p,
          votes: votes.filter((v) => v.project_id === p.id).length,
          maker: author?.full_name || author?.username || "NIAT Builder",
          username: author?.username || "student",
          avatar: author?.avatar_url || null,
        };
      });

      setProjects(enrichedProjects);

      const rankedProfiles: Profile[] = (
        leaderboardResult.data || []
      ).map((builder) => {
        const builderProjects = enrichedProjects.filter(
          (project) => project.author_id === builder.id
        );

        const projectCount = builderProjects.length;
        const totalUpvotes = builderProjects.reduce(
          (sum, project) => sum + project.votes,
          0
        );

        const hasLicensedOpenSource = builderProjects.some(
          (project) =>
            project.sharing_mode === "open_source" &&
            Boolean(project.github_license_spdx_id)
        );

        const achievementBadges: string[] = [];
        if (projectCount >= 1) achievementBadges.push("First Launch");
        if (totalUpvotes >= 10) achievementBadges.push("Community Love");
        if (hasLicensedOpenSource)
          achievementBadges.push("Open Source Hero");

        return {
          ...builder,
          projectCount,
          totalUpvotes,
          achievementBadges,
        };
      });

      setLeaderboard(rankedProfiles);

      if (userId) {
        setUserVotes(
          votes
            .filter((v) => v.user_id === userId)
            .map((v) => v.project_id)
        );
      } else {
        setUserVotes([]);
      }
    } catch (err: any) {
      console.error("Build Log loading error:", err);
      setError(err.message || "Could not load projects.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      if (!active) return;

      setUser(currentUser);

      if (currentUser) {
        const { data } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", currentUser.id)
          .maybeSingle();

        if (active) setProfile(data);
      }

      if (active) await loadData(currentUser?.id);
    }

    initialize();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;

      const currentUser = session?.user || null;
      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        setUserVotes([]);
      }

      // Never run Supabase queries directly inside this callback (it can
      // deadlock the auth lock). Defer them to the next tick.
      setTimeout(() => {
        if (!active) return;
        if (currentUser) {
          supabase
            .from("profiles")
            .select("*")
            .eq("id", currentUser.id)
            .maybeSingle()
            .then(({ data }) => {
              if (active) setProfile(data);
            });
        }
        loadData(currentUser?.id);
      }, 0);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase, loadData]);

  const handleUpvote = async (projectId: string) => {
    if (!user) {
      window.location.href = "/auth/login";
      return;
    }

    if (voting) return;

    setVoting(projectId);
    const alreadyVoted = userVotes.includes(projectId);

    try {
      if (alreadyVoted) {
        const { error } = await supabase
          .from("project_upvotes")
          .delete()
          .eq("project_id", projectId)
          .eq("user_id", user.id);

        if (error) throw error;

        setUserVotes((prev) => prev.filter((id) => id !== projectId));
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? { ...p, votes: Math.max(0, p.votes - 1) }
              : p
          )
        );
      } else {
        const { error } = await supabase
          .from("project_upvotes")
          .insert({
            project_id: projectId,
            user_id: user.id,
          });

        if (error) throw error;

        setUserVotes((prev) => [...prev, projectId]);
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? { ...p, votes: p.votes + 1 }
              : p
          )
        );
      }
    } catch (err: any) {
      alert(err.message || "Could not update vote.");
      await loadData(user.id);
    } finally {
      setVoting(null);
    }
  };

  const sortedProjects = [...projects]
    .filter((p) => {
      const term = search.toLowerCase();

      const matchesSearch =
        !term ||
        p.title.toLowerCase().includes(term) ||
        (p.tagline || "").toLowerCase().includes(term) ||
        (p.description || "").toLowerCase().includes(term) ||
        (p.username || "").toLowerCase().includes(term) ||
        (p.tags || []).some((tag) => tag.toLowerCase().includes(term)) ||
        (p.github_language || "").toLowerCase().includes(term);

      const mode = p.sharing_mode || "showcase";
      const matchesFilter = filter === "all" || mode === filter;

      return matchesSearch && matchesFilter;
    })
    .sort((a, b) => {
      if (sort === "trending") return b.votes - a.votes;
      return (
        new Date(b.created_at).getTime() -
        new Date(a.created_at).getTime()
      );
    });

  const totalVotes = projects.reduce((sum, p) => sum + p.votes, 0);
  const openSourceCount = projects.filter(
    (p) => p.sharing_mode === "open_source"
  ).length;
  const collaboratorCount = projects.filter(
    (p) => p.collab_status === "open"
  ).length;

  const featuredProjects = sortedProjects.slice(0, 2);
  const galleryProjects = sortedProjects.slice(2);

  return (
    <main
      data-theme={dark ? "dark" : "light"}
      className="buildlog-home min-h-screen bg-[#080b1b] text-slate-100"
    >
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 top-20 h-96 w-96 rounded-full bg-violet-700/15 blur-[130px]" />
        <div className="absolute right-0 top-40 h-96 w-96 rounded-full bg-cyan-500/10 blur-[140px]" />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-[1600px]">
        {/* Left navigation rail */}
        <aside className="hidden w-[220px] shrink-0 border-r border-white/[0.08] bg-[#0b1022]/90 px-4 py-6 lg:flex lg:flex-col">
          <a href="/" className="mb-9 flex items-center gap-3 px-2">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500 via-purple-600 to-cyan-400 text-xl font-black shadow-lg shadow-violet-600/20">B</span>
            <span className="text-lg font-black tracking-tight">build<span className="text-cyan-300">log</span><span className="ml-1.5 rounded border border-white/10 px-1 py-0.5 text-[8px] tracking-widest text-slate-400">NIAT</span></span>
          </a>
          <p className="px-3 pb-3 text-[10px] font-bold uppercase tracking-[.22em] text-slate-500">Workspace</p>
          <nav className="space-y-1 text-sm">
            <a href="/" className="flex items-center gap-3 rounded-xl bg-violet-500/15 px-3 py-3 font-semibold text-violet-200"><Compass size={17}/> Home</a>
            <a href="#discover" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-400 transition hover:bg-white/5 hover:text-white"><Search size={17}/> Explore</a>
            <a href="/messages" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-400 transition hover:bg-white/5 hover:text-white"><MessageCircle size={17}/> Messages</a>
            <a href="#leaderboard" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-400 transition hover:bg-white/5 hover:text-white"><Trophy size={17}/> Leaderboard</a>
            <a href="/submit" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-400 transition hover:bg-white/5 hover:text-white"><Plus size={17}/> Submit a project</a>
          </nav>
          <div className="mt-auto rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-violet-500/15 to-cyan-500/10 p-4">
            <Sparkles className="text-cyan-300" size={19}/>
            <p className="mt-3 text-sm font-bold">Ship something today.</p>
            <p className="mt-1 text-xs leading-5 text-slate-400">Your next collaboration could start with one project.</p>
            <a href="/submit" className="mt-4 inline-flex rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-500">Share your build</a>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Top bar */}
          <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#080b1b]/85 px-4 py-3 backdrop-blur-xl sm:px-7">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3 lg:hidden">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 font-black">B</span>
                <span className="font-black">build<span className="text-cyan-300">log</span></span>
              </div>
              <div className="relative hidden max-w-md flex-1 md:block">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects, tech, or builders..." className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-10 pr-4 text-sm outline-none transition placeholder:text-slate-500 focus:border-violet-400/50"/>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <a href="/explore" className="hidden rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-white sm:block">Explore</a>
                <button type="button" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"} className="theme-toggle rounded-xl border border-white/10 bg-white/[0.05] p-2.5 text-slate-300 transition hover:-translate-y-0.5 hover:border-violet-300/50 hover:text-violet-200">{dark ? <Sun size={17}/> : <Moon size={17}/>}</button>
                {user ? (
                  <a href={`/profile/${encodeURIComponent(profile?.username || user.user_metadata?.user_name || "student")}`} className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] p-1 pr-3">
                    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover"/> : <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-600 font-bold">{(profile?.username || "B").slice(0,1).toUpperCase()}</span>}
                    <span className="hidden text-xs font-semibold sm:block">{profile?.full_name || profile?.username || "My profile"}</span>
                  </a>
                ) : (
                  <a href="/auth" className="signup-cta rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-900/30 transition hover:-translate-y-0.5 hover:shadow-violet-500/30">Sign up</a>
                )}
                <a href="/submit" className="hidden items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2.5 text-sm font-bold text-white hover:brightness-110 sm:inline-flex"><Plus size={15}/> Ship a project</a>
              </div>
            </div>
            <div className="relative mt-3 md:hidden">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects and builders..." className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-9 pr-3 text-sm outline-none placeholder:text-slate-500"/>
            </div>
          </header>

          <div className="grid gap-7 px-4 py-7 sm:px-7 xl:grid-cols-[minmax(0,1fr)_285px]">
            <div className="min-w-0 space-y-9">
              {/* Intro */}
              <section>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1.5 text-[10px] font-bold tracking-[.18em] text-violet-200"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400"/> THE NIAT BUILDER COMMUNITY</div>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Discover what we're <span className="bg-gradient-to-r from-violet-300 to-cyan-300 bg-clip-text text-transparent">building.</span></h1>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Projects, experiments and ideas from the people building at NIAT.</p>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <span className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-slate-300">{projects.length} projects</span>
                    <span className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-slate-300">{totalVotes} upvotes</span>
                  </div>
                </div>
              </section>

              {/* Featured image cards */}
              <section>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-300">Featured builds</p>
                    <h2 className="mt-1 text-lg font-extrabold">Worth a closer look</h2>
                  </div>
                  <a href="/explore" className="text-xs font-semibold text-slate-400 hover:text-cyan-300">See all ↗</a>
                </div>
                {loading ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="h-56 animate-pulse rounded-2xl bg-white/5"/>
                    <div className="h-56 animate-pulse rounded-2xl bg-white/5"/>
                  </div>
                ) : featuredProjects.length ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {featuredProjects.map((p, index) => (
                      <a key={p.id} href={`/project/${p.id}`} className="group relative h-56 overflow-hidden rounded-2xl border border-white/10 bg-[#171d35] shadow-xl shadow-black/20">
                        <img src={p.thumbnail_url || projectArtwork(p)} alt={`${p.title} project artwork`} loading={index === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={index === 0 ? "high" : "auto"} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = projectArtwork(p); }} className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105"/>
                        <div className="absolute inset-0 bg-gradient-to-t from-[#080b1b] via-[#080b1b]/30 to-transparent"/>
                        <div className="absolute inset-x-0 bottom-0 p-5">
                          <div className="mb-2 flex items-center gap-2">
                            <span className="rounded-full border border-white/20 bg-black/35 px-2.5 py-1 text-[9px] font-bold tracking-wider text-white backdrop-blur">FEATURED PROJECT</span>
                            {p.github_language && <span className="text-[10px] font-semibold text-white/80">{p.github_language}</span>}
                          </div>
                          <h3 className="text-xl font-black text-white">{p.title}</h3>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-200">{p.tagline || p.description || `Built by ${p.maker}`}</p>
                          <div className="mt-3 flex items-center justify-between text-[11px] text-white/80">
                            <span>by {p.maker}</span>
                            <span className="rounded-lg bg-white/15 px-2.5 py-1.5 backdrop-blur">View project ↗</span>
                          </div>
                        </div>
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-8 text-center">
                    <p className="font-bold">Your first featured build goes here.</p>
                    <p className="mt-1 text-sm text-slate-400">Publish a project to bring this space to life.</p>
                    <a href="/submit" className="mt-4 inline-flex rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold">Publish a project</a>
                  </div>
                )}
              </section>

              {/* Project gallery */}
              <section id="discover">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-300">Open projects</p>
                    <h2 className="mt-1 text-lg font-extrabold">Explore the community</h2>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setSort("newest")} className={`rounded-lg px-3 py-2 text-xs font-bold ${sort === "newest" ? "bg-violet-600 text-white" : "bg-white/5 text-slate-400"}`}>Latest</button>
                    <button onClick={() => setSort("trending")} className={`rounded-lg px-3 py-2 text-xs font-bold ${sort === "trending" ? "bg-orange-500 text-white" : "bg-white/5 text-slate-400"}`}>
                      <Flame className="mr-1 inline" size={13}/> Trending
                    </button>
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap gap-2">
                  {[{value:"all",label:"All builds"},{value:"open_source",label:"Open source"},{value:"showcase",label:"Showcase"}].map((item) => (
                    <button key={item.value} onClick={() => setFilter(item.value as typeof filter)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${filter === item.value ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-200" : "border-white/10 text-slate-400 hover:border-white/20"}`}>
                      {item.label}
                    </button>
                  ))}
                  <button onClick={() => loadData(user?.id)} className="ml-auto rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-cyan-300" title="Refresh projects">
                    <RefreshCw size={15}/>
                  </button>
                </div>

                {error ? (
                  <div className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
                    {error} <button onClick={() => loadData(user?.id)} className="ml-2 underline">Try again</button>
                  </div>
                ) : loading ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="h-64 animate-pulse rounded-2xl bg-white/5"/>
                    <div className="h-64 animate-pulse rounded-2xl bg-white/5"/>
                  </div>
                ) : sortedProjects.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-10 text-center">
                    <Code2 className="mx-auto text-violet-300" size={28}/>
                    <p className="mt-3 font-bold">{search ? "No matching projects" : "No projects shared yet"}</p>
                    <p className="mt-1 text-sm text-slate-400">Be the first to share something with the NIAT community.</p>
                    <a href="/submit" className="mt-4 inline-flex rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold">Share your build</a>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {(featuredProjects.length > 0 ? galleryProjects : sortedProjects).map((p) => {
                      const voted = userVotes.includes(p.id);

                      return (
                        <article key={p.id} className="group overflow-hidden glass-panel rounded-2xl border border-white/[0.09] bg-[#11182d] transition hover:-translate-y-1 hover:border-violet-400/40 hover:shadow-xl hover:shadow-violet-950/20">
                          <a href={`/project/${p.id}`} className="relative block h-40 overflow-hidden bg-slate-900">
                            <img src={p.thumbnail_url || projectArtwork(p)} alt={`${p.title} preview`} loading="lazy" decoding="async" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = projectArtwork(p); }} className="h-full w-full object-cover transition duration-700 group-hover:scale-105"/>
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent"/>
                            <span className="absolute bottom-3 left-3 rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-[9px] font-bold text-white backdrop-blur">{p.github_language || "STUDENT PROJECT"}</span>
                          </a>

                          <div className="p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <a href={`/project/${p.id}`} className="truncate text-sm font-extrabold hover:text-cyan-300">{p.title}</a>
                                <p className="mt-1 text-[11px] text-slate-500">by {p.maker} · @{p.username}</p>
                              </div>
                              <button onClick={() => handleUpvote(p.id)} disabled={voting === p.id} className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${voted ? "border-violet-400/30 bg-violet-500/15 text-violet-200" : "border-white/10 text-slate-400 hover:text-violet-200"}`}>
                                <ArrowUp size={13}/>{p.votes}
                              </button>
                            </div>

                            <p className="mt-3 line-clamp-2 min-h-9 text-xs leading-5 text-slate-400">{p.tagline || p.description || "A new build from the NIAT community."}</p>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {(p.tags || []).slice(0,3).map(tag => (
                                <span key={tag} className="rounded-md border border-cyan-300/10 bg-cyan-300/[0.06] px-2 py-1 text-[9px] text-cyan-200">{tag}</span>
                              ))}
                            </div>

                            <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[10px]">
                              <span className="flex items-center gap-3">
                                <a href={`/project/${p.id}`} className="font-bold text-violet-300 hover:text-violet-200">Details ↗</a>
                                {p.github_repo_url && <a href={p.github_repo_url} target="_blank" rel="noreferrer" className="font-semibold text-slate-400 hover:text-white">GitHub</a>}
                                {p.live_demo_url && <a href={p.live_demo_url} target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:text-cyan-200">Live demo</a>}
                              </span>
                              <span className="text-slate-500">{new Date(p.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Community stream */}
              <section id="activity" className="glass-panel rounded-2xl border border-white/[0.08] bg-[#10172a] p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.2em] text-cyan-300">Community stream</p>
                    <h2 className="mt-1 text-lg font-extrabold">What's happening</h2>
                  </div>
                  <Github className="text-slate-500" size={22}/>
                </div>
                <div className="mt-5 space-y-3">
                  {projects.slice(0,3).map((p) => (
                    <a key={p.id} href={`/project/${p.id}`} className="flex items-center gap-3 rounded-xl bg-white/[0.035] p-3 transition hover:bg-white/[0.06]">
                      {p.avatar ? (
                        <img src={p.avatar} alt="" loading="lazy" decoding="async" className="h-10 w-10 rounded-xl object-cover"/>
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 text-xs font-black">{p.maker.slice(0,1).toUpperCase()}</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold">{p.maker} shared {p.title}</p>
                        <p className="mt-1 truncate text-[10px] text-slate-500">{p.tagline || "A new project on Build Log"}</p>
                      </div>
                      <ArrowUpRight size={15} className="text-slate-500"/>
                    </a>
                  ))}
                  {projects.length === 0 && <p className="text-sm text-slate-400">Project launches and GitHub activity will appear here as the community grows.</p>}
                </div>
              </section>
            </div>

            {/* Right-hand community sidebar */}
            <aside className="space-y-5">
              <section className="overflow-hidden glass-panel rounded-2xl border border-white/[0.09] bg-[#11182d] p-5 text-center">
                {user ? (
                  <>
                    <div className="mx-auto h-20 w-20 overflow-hidden rounded-full border-2 border-violet-300/50 bg-gradient-to-br from-violet-500 to-cyan-500 p-1">
                      {profile?.avatar_url ? (
                        <img src={profile.avatar_url} alt="" className="h-full w-full rounded-full object-cover"/>
                      ) : (
                        <div className="grid h-full w-full place-items-center rounded-full text-2xl font-black">{(profile?.username || "B").slice(0,1).toUpperCase()}</div>
                      )}
                    </div>
                    <h3 className="mt-3 font-extrabold">{profile?.full_name || profile?.username || "NIAT Builder"}</h3>
                    <p className="mt-1 text-xs text-slate-500">@{profile?.username || user.user_metadata?.user_name || "student"}</p>
                    <a href={`/profile/${encodeURIComponent(profile?.username || user.user_metadata?.user_name || "student")}`} className="mt-4 inline-flex rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5">View profile</a>
                  </>
                ) : (
                  <>
                    <div className="mx-auto grid h-20 w-20 place-items-center rounded-full border border-violet-300/30 bg-gradient-to-br from-violet-500/30 to-cyan-500/20 text-3xl font-black text-violet-200">B</div>
                    <h3 className="mt-3 font-extrabold">Join the builders</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-400">Sign in with GitHub to share projects and support other students.</p>
                  </>
                )}
              </section>

              <section className="glass-panel rounded-2xl border border-white/[0.09] bg-[#11182d] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold">Community stats</h3>
                  <Sparkles size={15} className="text-cyan-300"/>
                </div>
                <div className="mt-4 space-y-3">
                  {[{label:"Projects shared",value:projects.length,color:"text-violet-300"},{label:"Community upvotes",value:totalVotes,color:"text-cyan-300"},{label:"Open-source builds",value:openSourceCount,color:"text-emerald-300"},{label:"Open to collaborators",value:collaboratorCount,color:"text-orange-300"}].map((stat) => (
                    <div key={stat.label} className="flex items-center justify-between rounded-xl bg-white/[0.035] px-3 py-3">
                      <span className="text-xs text-slate-400">{stat.label}</span>
                      <span className={`text-lg font-black ${stat.color}`}>{stat.value}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section id="leaderboard" className="glass-panel rounded-2xl border border-white/[0.09] bg-[#11182d] p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold">Top builders</h3>
                  <Trophy size={16} className="text-amber-300"/>
                </div>
                <div className="mt-4 space-y-3">
                  {leaderboard.slice(0,5).map((builder,index) => (
                    <a key={builder.id} href={`/profile/${encodeURIComponent(builder.username)}`} className="flex items-center gap-3">
                      <span className="w-4 text-xs font-bold text-slate-500">{index+1}</span>
                      {builder.avatar_url ? (
                        <img src={builder.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover"/>
                      ) : (
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 text-xs font-black">{(builder.username || "?").slice(0,1).toUpperCase()}</span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold">{builder.full_name || builder.username}</span>
                        <span className="text-[10px] text-slate-500">@{builder.username}</span>
                      </span>
                      <span className="text-[10px] font-bold text-cyan-300">{builder.rep_points || 0} XP</span>
                    </a>
                  ))}
                  {leaderboard.length === 0 && <p className="text-xs text-slate-500">The leaderboard is waiting for its first builders.</p>}
                </div>
              </section>

              <section className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-500/10 to-violet-500/10 p-5">
                <Zap className="text-cyan-300" size={19}/>
                <h3 className="mt-3 text-sm font-extrabold">Have an idea?</h3>
                <p className="mt-1 text-xs leading-5 text-slate-400">Turn your next experiment into something the campus can see.</p>
                <a href="/submit" className="mt-4 inline-flex text-xs font-bold text-cyan-300 hover:text-cyan-200">Start building ↗</a>
              </section>
            </aside>
          </div>

          <footer className="border-t border-white/[0.08] px-6 py-6 text-center text-xs text-slate-500">
            build<span className="text-cyan-300">log</span> · Ship it. Show it. Grow together.
          </footer>
        </div>
      </div>
    </main>
  );
}
