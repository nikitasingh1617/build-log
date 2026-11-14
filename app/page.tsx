
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Code2,
  Compass,
  ExternalLink,
  Flame,
  Github,
  GitBranch,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Sun,
  Trophy,
  Users,
  Zap,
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

// Generates a lightweight, relevant-looking cover locally for projects without
// an uploaded thumbnail. No third-party image requests or slow remote placeholders.
function projectArtwork(project: Pick<Project, "title" | "tagline" | "github_language" | "tags">): string {
  const palettes = [
    ["#6d4aff", "#11b8c7", "#17112f"],
    ["#e05b9b", "#7655f5", "#21132f"],
    ["#12a889", "#4e78ed", "#0d2430"],
    ["#f08a45", "#d64e75", "#29182a"],
    ["#438be8", "#24c4b5", "#10243b"],
  ];
  const seedText = `${project.title}${project.github_language || ""}${(project.tags || []).join("")}`;
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) hash = (hash * 31 + seedText.charCodeAt(i)) | 0;
  const [a, b, base] = palettes[Math.abs(hash) % palettes.length];
  const title = project.title.replace(/[&<>"']/g, " ").slice(0, 34);
  const label = (project.github_language || project.tags?.[0] || "NIAT BUILDER PROJECT")
    .replace(/[&<>"']/g, " ").slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 480" width="900" height="480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${base}"/><stop offset="1" stop-color="#090d1d"/></linearGradient>
    <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <pattern id="grid" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="#fff" stroke-opacity=".10" stroke-width="1"/></pattern>
    <filter id="blur"><feGaussianBlur stdDeviation="38"/></filter>
  </defs>
  <rect width="900" height="480" fill="url(#bg)"/><rect width="900" height="480" fill="url(#grid)"/>
  <circle cx="700" cy="120" r="170" fill="${a}" opacity=".35" filter="url(#blur)"/><circle cx="250" cy="390" r="150" fill="${b}" opacity=".28" filter="url(#blur)"/>
  <path d="M560 35L830 175L700 420L430 280Z" fill="url(#glow)" opacity=".17" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
  <path d="M600 85L770 175L680 340L510 250Z" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
  <circle cx="675" cy="215" r="86" fill="none" stroke="url(#glow)" stroke-width="3"/><circle cx="675" cy="215" r="58" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>
  <path d="M625 215h100M675 165v100M640 180l70 70M710 180l-70 70" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
  <rect x="58" y="58" width="8" height="8" rx="4" fill="${b}"/><text x="82" y="66" fill="#fff" fill-opacity=".72" font-family="Arial,sans-serif" font-size="16" letter-spacing="5">${label.toUpperCase()}</text>
  <text x="58" y="360" fill="#fff" font-family="Arial,sans-serif" font-size="46" font-weight="700">${title}</text>
  <text x="60" y="397" fill="#fff" fill-opacity=".62" font-family="Arial,sans-serif" font-size="17" letter-spacing="3">BUILT AT NIAT  /  BUILD LOG</text>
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
  const [filter, setFilter] = useState<"all" | "open_source" | "showcase">("all");
  const [loading, setLoading] = useState(true);
  const [voting, setVoting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);
  const [showIntro, setShowIntro] = useState(false);

  // Dark mode is the default. A saved light preference is still respected.
  useEffect(() => {
    const saved = localStorage.getItem("build-log-theme");
    setDark(saved !== "light");
  }, []);

  // Short Build Log identity intro: once per browser tab, never blocks the app.
  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const alreadySeen = sessionStorage.getItem("build-log-intro-seen");
    if (reduceMotion || alreadySeen) return;

    setShowIntro(true);
    sessionStorage.setItem("build-log-intro-seen", "1");
    const timer = window.setTimeout(() => setShowIntro(false), 1450);
    return () => window.clearTimeout(timer);
  }, []);

  // Reveal real content as it enters the viewport; gracefully fall back if unsupported.
  useEffect(() => {
    const root = document.querySelector(".buildlog-home");
    if (!root) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || !("IntersectionObserver" in window)) return;

    root.classList.add("bl-motion-ready");
    const targets = root.querySelectorAll(
      ".community-ribbon, #discover > div, #discover article, #leaderboard, #activity"
    );
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("bl-in-view");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });

    targets.forEach((target) => {
      target.classList.add("bl-reveal");
      observer.observe(target);
    });
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("build-log-theme", next ? "dark" : "light");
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

      const rankedProfiles: Profile[] = (leaderboardResult.data || []).map((builder) => {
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
        if (hasLicensedOpenSource) achievementBadges.push("Open Source Hero");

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

  const bg = dark ? "bg-[#080b16] text-slate-100" : "bg-[#f6f5fb] text-slate-900";
  const panel = dark
    ? "border-white/[0.09] bg-[#111626]"
    : "border-slate-200 bg-white";
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const soft = dark ? "bg-white/[0.04]" : "bg-slate-50";
  const border = dark ? "border-white/[0.09]" : "border-slate-200";
  const accent = "text-cyan-300";
  const buttonGradient =
    "bg-gradient-to-r from-violet-600 via-purple-600 to-blue-600 hover:from-violet-500 hover:via-purple-500 hover:to-blue-500";

  return (
    <main data-theme={dark ? "dark" : "light"} className={`buildlog-home ${bg} relative min-h-screen overflow-hidden transition-colors duration-300`}>
      {showIntro && (
        <div className="bl-intro" aria-label="Welcome to Build Log">
          <div className="bl-intro-mark">B<span>.</span></div>
          <div className="bl-intro-word">BUILD<span>LOG</span></div>
          <div className="bl-intro-rule"><i /></div>
          <div className="bl-intro-tag">THE NIAT BUILDER COMMUNITY</div>
        </div>
      )}
      {/* Animated neon atmosphere: decorative only, never blocks interaction */}
      <div className="party-ambient pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <span className="party-orb party-orb--violet" />
        <span className="party-orb party-orb--cyan" />
        <span className="party-orb party-orb--pink" />
        <span className="party-scanline" />
      </div>

      {/* Background atmosphere */}
      {dark && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-40 top-24 h-[440px] w-[440px] rounded-full bg-violet-700/[0.12] blur-[130px]" />
          <div className="absolute -right-40 top-80 h-[480px] w-[480px] rounded-full bg-cyan-500/[0.09] blur-[140px]" />
          <div
            className="absolute inset-0 opacity-[0.035]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
              backgroundSize: "44px 44px",
            }}
          />
        </div>
      )}

      <div className="relative z-10">
        {/* Navigation */}
        <header className={`sticky top-0 z-40 border-b ${border} ${dark ? "bg-[#080b16]/85" : "bg-white/85"} backdrop-blur-xl`}>
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-7">
            <a href="/" className="group flex shrink-0 items-center gap-3">
              <span className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-500 via-purple-600 to-cyan-400 text-xl font-black text-white shadow-lg shadow-violet-600/20">
                B
                <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-cyan-300 blur-[5px]" />
              </span>
              <span className="text-xl font-black tracking-tight">
                build<span className="bg-gradient-to-r from-violet-400 to-cyan-300 bg-clip-text text-transparent">log</span>
                <span className={`ml-2 hidden rounded-md border ${border} px-1.5 py-0.5 align-middle text-[9px] font-bold tracking-[0.18em] sm:inline-block ${muted}`}>
                  NIAT
                </span>
              </span>
            </a>

            <nav className={`hidden items-center gap-7 text-sm font-medium md:flex ${muted}`}>
              <a href="#discover" className="text-cyan-300 transition hover:text-cyan-200">Discover</a>
              <a href="#activity" className="transition hover:text-white">Activity</a>
              <a href="#leaderboard" className="transition hover:text-white">Leaderboard</a>
              <a
                href="/explore"
                className="inline-flex items-center gap-1.5 transition hover:text-cyan-300"
              >
                <Compass size={15} />
                Explore
              </a>
              <a
                href="/messages"
                className="inline-flex items-center gap-1.5 transition hover:text-cyan-300"
              >
                <MessageCircle size={15} />
                Messages
              </a>
            </nav>

            <div className="flex items-center gap-2 sm:gap-3">
              <button
                onClick={toggleTheme}
                className={`rounded-xl border ${border} p-2.5 ${muted} transition hover:border-violet-400/50 hover:text-violet-300`}
                title={dark ? "Switch to light mode" : "Switch to dark mode"}
                aria-label="Toggle theme"
              >
                {dark ? <Sun size={17} /> : <Moon size={17} />}
              </button>

              {user ? (
                <a
                  href={`/profile/${encodeURIComponent(profile?.username || user.user_metadata?.user_name || "student")}`}
                  aria-label="Open your profile"
                  title="My profile"
                  className={`grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border ${border} bg-gradient-to-br from-violet-500/20 to-cyan-500/20 text-sm font-black text-violet-200 transition hover:border-violet-400/60 hover:ring-2 hover:ring-violet-400/20`}
                >
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (profile?.username || user.user_metadata?.user_name || "B")
                      .slice(0, 1)
                      .toUpperCase()
                  )}
                </a>
              ) : (
                <a
                  href="/auth"
                  className={`signup-cta rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-700/20 transition hover:-translate-y-0.5 ${buttonGradient}`}
                >
                  Sign up
                </a>
              )}

              <a
                href="/submit"
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-700/20 transition ${buttonGradient}`}
              >
                <Plus size={16} />
                <span className="hidden sm:inline">Ship a project</span>
                <span className="sm:hidden">Ship</span>
              </a>
            </div>
          </div>
        </header>

        {/* Hero */}
        <section className="hero-stage mx-auto max-w-[1440px] px-4 pb-8 pt-12 sm:px-7 sm:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="hero-kicker mb-6 inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3.5 py-2 text-xs font-semibold text-violet-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                THE NIAT BUILDER COMMUNITY
                <Sparkles size={13} />
              </div>

              <div className="hero-overline mb-4 flex items-center gap-3 text-[10px] font-black uppercase tracking-[.34em] text-fuchsia-300 sm:text-xs">
                <span className="hero-equalizer" aria-hidden="true"><i /><i /><i /><i /><i /></span>
                THE INTERNET IS YOUR PLAYGROUND
              </div>
              <h1 className="hero-headline max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Don't just learn.
                <br />
                <span className="bg-gradient-to-r from-violet-400 via-fuchsia-300 to-cyan-300 bg-clip-text text-transparent">
                  Build something.
                </span>
                <br />
                <span className={dark ? "text-white" : "text-slate-900"}>
                  Show the world.
                </span>
              </h1>

              <p className={`mt-6 max-w-xl text-base leading-7 sm:text-lg ${muted}`}>
                A home for NIAT builders. Discover student projects, find your
                next collaborator, share what you're shipping, and celebrate
                the people who make things happen.
              </p>

              <div className="hero-pills mt-5 flex flex-wrap gap-2">
                <span>✦ Build in public</span><span>↗ Find your people</span><span>⚡ Get discovered</span>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="/submit"
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-xl shadow-violet-700/20 transition hover:-translate-y-0.5 ${buttonGradient}`}
                >
                  <Zap size={17} />
                  Share your build
                  <ArrowUpRight size={16} />
                </a>
                <a
                  href="#discover"
                  className={`inline-flex items-center gap-2 rounded-xl border ${border} px-5 py-3.5 text-sm font-bold transition hover:border-cyan-400/40 hover:text-cyan-300`}
                >
                  Explore projects
                  <ArrowDownRight size={16} />
                </a>
              </div>

              <div className={`mt-9 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs ${muted}`}>
                <span className="inline-flex items-center gap-2">
                  <Github size={15} /> GitHub connected
                </span>
                <span className="inline-flex items-center gap-2">
                  <Users size={15} /> Made for NIAT students
                </span>
                <span className="inline-flex items-center gap-2">
                  <Sparkles size={15} /> Build in public
                </span>
              </div>
            </div>

            {/* Colourful community feature panel */}
            <div className="hero-visual relative mx-auto w-full max-w-xl">
              <div className="disco-orbit disco-orbit--one" aria-hidden="true" />
              <div className="disco-orbit disco-orbit--two" aria-hidden="true" />
              <div className="disco-spark disco-spark--one" aria-hidden="true">✦</div>
              <div className="disco-spark disco-spark--two" aria-hidden="true">✧</div>
              <div className="absolute -inset-5 rounded-[36px] bg-gradient-to-br from-violet-600/30 via-fuchsia-500/20 to-cyan-400/25 blur-2xl" />
              <div className={`relative overflow-hidden rounded-[28px] border ${border} ${dark ? "bg-[#111626]" : "bg-white"} p-5 shadow-2xl`}>
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <p className={`text-[10px] font-bold uppercase tracking-[0.2em] ${muted}`}>
                      The builder space
                    </p>
                    <h2 className="mt-1 text-lg font-bold">Your next big thing starts here.</h2>
                  </div>
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500/15 text-violet-300">
                    <Code2 size={20} />
                  </span>
                </div>

                <div className="hero-stat-grid grid grid-cols-2 gap-3">
                  <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-violet-600 to-purple-800 p-4 text-white">
                    <div className="absolute -right-5 -top-5 h-24 w-24 rounded-full border-[12px] border-white/10" />
                    <Sparkles size={19} />
                    <p className="mt-6 text-xs font-semibold text-white/70">PROJECTS SHARED</p>
                    <p className="mt-1 text-3xl font-black tabular-nums">{projects.length}</p>
                    <p className="mt-1 text-[10px] text-white/70">Ideas made real</p>
                  </div>

                  <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-700 p-4 text-white">
                    <div className="absolute -bottom-8 -right-5 h-28 w-28 rounded-full border-[16px] border-white/10" />
                    <Users size={19} />
                    <p className="mt-6 text-xs font-semibold text-white/70">BUILDERS RANKED</p>
                    <p className="mt-1 text-3xl font-black tabular-nums">{leaderboard.length}</p>
                    <p className="mt-1 text-[10px] text-white/70">Community leaders</p>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 p-4 text-white">
                    <GitBranch size={19} />
                    <p className="mt-6 text-xs font-semibold text-white/70">OPEN SOURCE</p>
                    <p className="mt-1 text-3xl font-black tabular-nums">{openSourceCount}</p>
                    <p className="mt-1 text-[10px] text-white/70">Licensed projects</p>
                  </div>

                  <div className="rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 p-4 text-white">
                    <Flame size={19} />
                    <p className="mt-6 text-xs font-semibold text-white/70">COMMUNITY VOTES</p>
                    <p className="mt-1 text-3xl font-black tabular-nums">{totalVotes}</p>
                    <p className="mt-1 text-[10px] text-white/70">Support the builders</p>
                  </div>
                </div>

                <div className={`mt-3 flex items-center justify-between rounded-2xl border ${border} ${soft} px-4 py-3`}>
                  <div className="flex items-center gap-3">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-lime-400/15 text-lime-300">
                      <Zap size={17} />
                    </div>
                    <div>
                      <p className="text-xs font-bold">Have an idea?</p>
                      <p className={`text-[10px] ${muted}`}>Turn it into your next project.</p>
                    </div>
                  </div>
                  <a href="/submit" className="text-xs font-bold text-cyan-300 hover:text-cyan-200">
                    Let's go →
                  </a>
                </div>
              </div>

              <div className="absolute -right-3 -top-5 hidden rotate-6 rounded-xl border border-fuchsia-300/20 bg-[#281442] px-3 py-2 text-xs font-bold text-fuchsia-200 shadow-xl sm:block">
                MAKE. SHIP. REPEAT.
              </div>
              <div className="absolute -bottom-4 -left-4 hidden -rotate-3 rounded-xl border border-cyan-300/20 bg-[#102a3b] px-3 py-2 text-xs font-bold text-cyan-200 shadow-xl sm:block">
                YOUR CAMPUS. YOUR BUILDS.
              </div>
            </div>
          </div>
        </section>

        {/* Community ticker */}
        <div className={`community-ribbon border-y ${border} ${dark ? "bg-white/[0.025]" : "bg-white"}`}>
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs sm:px-7">
            <span className={`font-bold uppercase tracking-[0.16em] ${muted}`}>
              Built at NIAT
            </span>
            <div className={`flex flex-wrap items-center gap-x-6 gap-y-2 ${muted}`}>
              <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-violet-400" /> Discover ideas</span>
              <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-cyan-400" /> Find collaborators</span>
              <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-lime-400" /> Ship projects</span>
              <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-rose-400" /> Earn recognition</span>
            </div>
          </div>
        </div>

        {/* Main discovery area */}
        <section
          id="discover"
          className="mx-auto grid max-w-[1440px] gap-7 px-4 py-12 sm:px-7 lg:grid-cols-[minmax(0,1fr)_310px]"
        >
          <div className="min-w-0">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-violet-400">
                  <Sparkles size={14} /> Explore the community
                </div>
                <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
                  Projects worth a look<span className="text-cyan-300">.</span>
                </h2>
                <p className={`mt-2 text-sm ${muted}`}>
                  Real ideas, real code, built by students like you.
                </p>
              </div>
              <a href="/submit" className="inline-flex items-center gap-2 text-sm font-bold text-cyan-300 transition hover:text-cyan-200">
                Publish your project <ArrowUpRight size={16} />
              </a>
            </div>

            {/* Search and filters */}
            <div className={`rounded-2xl border ${panel} p-3 shadow-xl shadow-black/5`}>
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className={`flex flex-1 items-center gap-3 rounded-xl border ${border} ${soft} px-4`}>
                  <Search size={17} className={muted} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search projects, tech, or builders..."
                    aria-label="Search projects, technologies, or builders"
                    className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-slate-500"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear search"
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${muted} transition hover:bg-violet-500/10 hover:text-violet-500`}
                    >
                      ×
                    </button>
                  )}
                  <span className={`hidden rounded-md border ${border} px-2 py-1 text-[10px] ${muted} sm:block`}>
                    SEARCH
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSort("newest")}
                    className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      sort === "newest"
                        ? "bg-violet-600 text-white shadow-lg shadow-violet-600/20"
                        : `${soft} ${muted} hover:text-white`
                    }`}
                  >
                    Latest
                  </button>
                  <button
                    onClick={() => setSort("trending")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                      sort === "trending"
                        ? "bg-orange-500 text-white shadow-lg shadow-orange-500/20"
                        : `${soft} ${muted} hover:text-white`
                    }`}
                  >
                    <Flame size={14} /> Trending
                  </button>
                </div>
              </div>

              <div className={`mt-3 flex flex-wrap items-center gap-2 border-t ${border} pt-3`}>
                <span className={`mr-1 text-[10px] font-bold uppercase tracking-widest ${muted}`}>
                  Filter
                </span>
                {[
                  { value: "all", label: "Everything" },
                  { value: "open_source", label: "Open source" },
                  { value: "showcase", label: "Showcase" },
                ].map((item) => (
                  <button
                    key={item.value}
                    onClick={() => setFilter(item.value as typeof filter)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      filter === item.value
                        ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-300"
                        : `${border} ${muted} hover:border-white/20`
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  onClick={() => loadData(user?.id)}
                  className={`ml-auto rounded-lg p-2 ${muted} transition hover:bg-white/5 hover:text-cyan-300`}
                  title="Refresh projects"
                >
                  <RefreshCw size={15} />
                </button>
              </div>
            </div>

            <div className="mb-4 mt-7 flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {search ? "Search results" : "Fresh from the community"}
                <span className={`ml-2 font-medium ${muted}`}>{sortedProjects.length}</span>
              </h3>
              <span className={`text-[10px] font-semibold uppercase tracking-widest ${muted}`}>
                {sort === "newest" ? "Recently published" : "Most upvoted"}
              </span>
            </div>

            {/* Loading state */}
            {loading ? (
              <div className={`feed-loading rounded-2xl border ${panel} py-20 text-center`}>
                <div className="loading-reactor mx-auto" aria-hidden="true"><RefreshCw className="animate-spin text-cyan-300" size={25} /></div>
                <p className="mt-4 text-sm font-semibold">Tuning into the builder frequency...</p>
                <p className={`mt-1 text-[11px] ${muted}`}>Pulling in fresh projects and community activity</p>
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-6 text-sm text-rose-300">
                <b>Could not load the project feed.</b>
                <p className="mt-2">{error}</p>
                <button onClick={() => loadData(user?.id)} className="mt-4 underline">
                  Try again
                </button>
              </div>
            ) : sortedProjects.length === 0 ? (
              <div className={`relative overflow-hidden rounded-3xl border border-dashed ${border} ${panel} px-6 py-16 text-center`}>
                <div className="absolute left-1/2 top-0 h-32 w-64 -translate-x-1/2 rounded-full bg-violet-500/10 blur-3xl" />
                <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-cyan-500/20 text-violet-300">
                  <Code2 size={29} />
                </div>
                <h3 className="relative mt-5 text-xl font-black">Your next discovery starts here.</h3>
                <p className={`relative mx-auto mt-2 max-w-md text-sm leading-6 ${muted}`}>
                  {search
                    ? "No projects match that search. Try another keyword or change the filters."
                    : "No projects have been shared yet. Be the first NIAT builder to put something out there."}
                </p>
                <a
                  href="/submit"
                  className={`relative mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white ${buttonGradient}`}
                >
                  <Plus size={16} /> Publish the first project
                </a>
              </div>
            ) : (
              <div className="grid gap-5 xl:grid-cols-2">
                {sortedProjects.map((p, index) => {
                  const voted = userVotes.includes(p.id);
                  const isOpenSource = p.sharing_mode === "open_source";
                  const accentGradient = accents[index % accents.length];

                  return (
                    <article
                      key={p.id}
                      className={`project-card group relative overflow-hidden rounded-[22px] border ${panel} shadow-lg shadow-black/[0.06] transition duration-300 hover:-translate-y-1 hover:border-violet-400/40 hover:shadow-2xl hover:shadow-violet-950/20`}
                      style={{ "--card-index": index } as React.CSSProperties}
                    >
                      {/* Project preview */}
                      <div className={`relative h-48 overflow-hidden bg-gradient-to-br ${accentGradient}`}>
                        <img
                          src={p.thumbnail_url || projectArtwork(p)}
                          alt={`${p.title} project artwork`}
                          loading="lazy"
                          decoding="async"
                          onError={(event) => {
                            event.currentTarget.onerror = null;
                            event.currentTarget.src = projectArtwork(p);
                          }}
                          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080b16]/70 via-transparent to-black/10" />

                        <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                          <span className="rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
                            PUBLIC REPO
                          </span>
                          {isOpenSource && (
                            <span className="rounded-full border border-emerald-300/30 bg-emerald-500/80 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
                              OPEN SOURCE
                            </span>
                          )}
                        </div>

                        <div className="absolute bottom-4 right-4 rounded-full border border-white/20 bg-black/40 px-3 py-1.5 text-[10px] font-bold text-white backdrop-blur-md">
                          {p.github_language || "PROJECT"}
                        </div>
                      </div>

                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <a
                              href={`/project/${p.id}`}
                              className="text-lg font-black tracking-tight transition group-hover:text-cyan-300"
                            >
                              {p.title}
                              <ArrowUpRight className="ml-1 inline-block opacity-0 transition group-hover:opacity-100" size={15} />
                            </a>
                            <p className={`mt-1 text-xs ${muted}`}>
                              by <span className="font-semibold">{p.maker}</span>
                              <span className="mx-1.5">·</span>
                              @{p.username}
                            </p>
                          </div>

                          <button
                            onClick={() => handleUpvote(p.id)}
                            disabled={voting === p.id}
                            aria-label={`Upvote ${p.title}`}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                              voted
                                ? "border-violet-400/40 bg-violet-500/15 text-violet-300"
                                : `${border} ${muted} hover:border-violet-400/40 hover:text-violet-300`
                            }`}
                          >
                            <ArrowUp size={14} />
                            {voting === p.id ? "..." : p.votes}
                          </button>
                        </div>

                        <p className={`mt-3 line-clamp-2 min-h-10 text-sm leading-5 ${muted}`}>
                          {p.tagline || p.description || "A new project from the NIAT community."}
                        </p>

                        {p.tags && p.tags.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-1.5">
                            {p.tags.slice(0, 4).map((tag, tagIndex) => {
                              const tagStyles = [
                                "border-violet-400/20 bg-violet-500/10 text-violet-300",
                                "border-cyan-400/20 bg-cyan-500/10 text-cyan-300",
                                "border-emerald-400/20 bg-emerald-500/10 text-emerald-300",
                                "border-orange-400/20 bg-orange-500/10 text-orange-300",
                              ];
                              return (
                                <span
                                  key={tag}
                                  className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold ${tagStyles[tagIndex % tagStyles.length]}`}
                                >
                                  {tag}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        <div className={`mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t ${border} pt-4`}>
                          {p.github_language && (
                            <span className={`inline-flex items-center gap-1.5 text-[11px] ${muted}`}>
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{
                                  backgroundColor:
                                    languageColors[p.github_language] || "#8b949e",
                                }}
                              />
                              {p.github_language}
                            </span>
                          )}

                          {p.github_license_spdx_id && (
                            <span className={`inline-flex items-center gap-1 text-[11px] ${muted}`}>
                              <Check size={12} className="text-emerald-400" />
                              {p.github_license_spdx_id}
                            </span>
                          )}

                          {p.collab_status === "open" && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <Users size={12} /> Open to collaborators
                            </span>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-4">
                            <a
                              href={`/project/${p.id}`}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300 transition hover:text-violet-200"
                            >
                              Project details <ArrowUpRight size={13} />
                            </a>
                            {p.github_repo_url && (
                              <a
                                href={p.github_repo_url}
                                target="_blank"
                                rel="noreferrer"
                                className={`inline-flex items-center gap-1.5 text-xs font-bold ${muted} transition hover:text-white`}
                              >
                                <Github size={14} /> Code
                              </a>
                            )}
                            {p.live_demo_url && (
                              <a
                                href={p.live_demo_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300 transition hover:text-cyan-200"
                              >
                                <ExternalLink size={13} /> Live demo
                              </a>
                            )}
                          </div>
                          <span className={`text-[10px] ${muted}`}>
                            {new Date(p.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sidebar */}
          <aside className="space-y-5">
            {/* Collaboration card */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-600 via-blue-700 to-indigo-800 p-5 text-white shadow-xl shadow-blue-950/20">
              <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full border-[20px] border-white/10" />
              <div className="relative">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/15">
                  <Users size={20} />
                </div>
                <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-100">
                  Build together
                </p>
                <h3 className="mt-2 text-xl font-black leading-tight">
                  Great projects don't happen alone.
                </h3>
                <p className="mt-2 text-xs leading-5 text-blue-100">
                  Find teammates, explore ideas and connect with builders across NIAT.
                </p>
                <p className="mt-5 text-3xl font-black">{collaboratorCount}</p>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-blue-100">
                  Projects open to collaborators
                </p>
                <a
                  href="#discover"
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black text-blue-800 transition hover:bg-cyan-100"
                >
                  Find a project <ArrowUpRight size={14} />
                </a>
              </div>
            </div>

            {/* Project sharing guide */}
            <div className={`rounded-2xl border ${panel} p-5`}>
              <div className="flex items-center gap-2">
                <BookOpen size={17} className="text-cyan-300" />
                <h3 className="text-sm font-black">Sharing on Build Log</h3>
              </div>
              <div className="mt-5 space-y-4">
                <div className="flex gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-300">
                    <BookOpen size={16} />
                  </div>
                  <div>
                    <p className="text-xs font-bold">Showcase</p>
                    <p className={`mt-1 text-[11px] leading-5 ${muted}`}>
                      Display your public project and let others explore it.
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
                    <GitBranch size={16} />
                  </div>
                  <div>
                    <p className="text-xs font-bold">Open source</p>
                    <p className={`mt-1 text-[11px] leading-5 ${muted}`}>
                      Share code under the actual license attached to your GitHub repository.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Small callout */}
            <div className={`rounded-2xl border ${border} ${soft} p-4`}>
              <div className="flex items-center gap-2 text-amber-300">
                <Star size={15} />
                <span className="text-xs font-bold">A little reminder</span>
              </div>
              <p className={`mt-2 text-xs leading-5 ${muted}`}>
                Every great product started as an idea someone decided to build.
              </p>
            </div>
          </aside>
        </section>

        {/* Full-width builder leaderboard */}
        <section
          id="leaderboard"
          className={`border-y ${border} ${dark ? "bg-[#0d1220]/75" : "bg-white"}`}
        >
          <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-7 lg:py-16">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
                  <Trophy size={15} /> Recognition
                </div>
                <h2 className="text-3xl font-black tracking-tight sm:text-4xl">
                  The builders' arena<span className="text-cyan-300">.</span>
                </h2>
                <p className={`mt-2 max-w-2xl text-sm leading-6 ${muted}`}>
                  The people shipping ideas, earning community love and raising the bar at NIAT.
                </p>
              </div>
              <div className={`rounded-xl border ${border} ${panel} px-4 py-3`}>
                <p className={`text-[10px] font-bold uppercase tracking-widest ${muted}`}>Builders ranked</p>
                <p className="mt-1 text-2xl font-black tabular-nums">{leaderboard.length}</p>
              </div>
            </div>

            {leaderboard.length === 0 ? (
              <div className={`rounded-2xl border ${border} ${panel} px-6 py-12 text-center`}>
                <Trophy className="mx-auto text-amber-300" size={30} />
                <p className="mt-4 text-base font-bold">The leaderboard is waiting for its first champions.</p>
                <p className={`mt-2 text-sm ${muted}`}>Ship a project and start earning recognition.</p>
              </div>
            ) : (
              <>
                <div className="mb-7 grid items-end gap-3 sm:grid-cols-3">
                  {[1, 0, 2].map((rank) => {
                    const builder = leaderboard[rank];
                    if (!builder) return <div key={rank} />;
                    const podiumStyle =
                      rank === 0
                        ? "border-amber-400/30 bg-gradient-to-b from-amber-400/15 to-amber-400/[0.03] sm:-translate-y-3"
                        : rank === 1
                          ? "border-slate-400/20 bg-gradient-to-b from-slate-400/10 to-transparent"
                          : "border-orange-400/20 bg-gradient-to-b from-orange-400/10 to-transparent";
                    const medal = rank === 0 ? "🥇" : rank === 1 ? "🥈" : "🥉";
                    return (
                      <a
                        key={builder.id}
                        href={`/profile/${encodeURIComponent(builder.username)}`}
                        className={`flex min-w-0 flex-col items-center rounded-2xl border ${podiumStyle} px-4 py-6 text-center transition hover:-translate-y-1`}
                      >
                        <span className="text-3xl">{medal}</span>
                        {builder.avatar_url ? (
                          <img src={builder.avatar_url} alt="" className="mt-3 h-16 w-16 rounded-full border-2 border-white/20 object-cover" />
                        ) : (
                          <span className="mt-3 grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 text-xl font-black text-white">
                            {(builder.username || "?").slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="mt-3 max-w-full truncate text-base font-black">
                          {builder.full_name || builder.username}
                        </span>
                        <span className={`mt-1 text-xs ${muted}`}>@{builder.username}</span>
                        <span className="mt-3 text-xl font-black text-cyan-300">{builder.rep_points || 0} XP</span>
                        <span className={`mt-1 text-xs ${muted}`}>
                          {builder.projectCount || 0} projects · {builder.totalUpvotes || 0} upvotes
                        </span>
                      </a>
                    );
                  })}
                </div>

                <div className={`overflow-hidden rounded-2xl border ${border} ${panel}`}>
                  <div className={`hidden grid-cols-[72px_minmax(0,1fr)_120px_120px_120px] gap-4 border-b ${border} px-5 py-3 text-[10px] font-bold uppercase tracking-widest ${muted} sm:grid`}>
                    <span>Rank</span><span>Builder</span><span>Projects</span><span>Upvotes</span><span className="text-right">Reputation</span>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
                    {leaderboard.map((builder, index) => {
                      const badges = builder.achievementBadges || [];
                      return (
                        <a
                          key={builder.id}
                          href={`/profile/${encodeURIComponent(builder.username)}`}
                          className={`grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 transition hover:bg-white/[0.035] sm:grid-cols-[72px_minmax(0,1fr)_120px_120px_120px] sm:gap-4 sm:px-5`}
                        >
                          <span className={`text-sm font-black ${index === 0 ? "text-amber-300" : muted}`}>
                            #{index + 1}
                          </span>
                          <span className="flex min-w-0 items-center gap-3">
                            {builder.avatar_url ? (
                              <img src={builder.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-xl border border-white/10 object-cover" />
                            ) : (
                              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 text-sm font-black text-white">
                                {(builder.username || "?").slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold">{builder.full_name || builder.username}</span>
                              <span className={`mt-0.5 block truncate text-xs ${muted}`}>@{builder.username}</span>
                              {badges.length > 0 && (
                                <span className="mt-1.5 flex flex-wrap gap-1">
                                  {badges.map((badge) => (
                                    <span key={badge} className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold ${
                                      badge === "First Launch"
                                        ? "border-violet-400/20 bg-violet-500/10 text-violet-300"
                                        : badge === "Community Love"
                                          ? "border-amber-400/20 bg-amber-500/10 text-amber-300"
                                          : "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
                                    }`}>
                                      {badge === "First Launch" ? "🚀" : badge === "Community Love" ? "⭐" : "💻"} {badge}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </span>
                          </span>
                          <span className={`hidden text-sm sm:block`}>{builder.projectCount || 0}</span>
                          <span className={`hidden text-sm sm:block`}>{builder.totalUpvotes || 0}</span>
                          <span className="text-right text-sm font-black text-cyan-300">{builder.rep_points || 0} XP</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Activity section */}
        <section id="activity" className={`border-y ${border} ${dark ? "bg-[#0d1220]/80" : "bg-white"}`}>
          <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-7">
            <div>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-500/15 text-cyan-300">
                  <Github size={19} />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
                    The build stream
                  </p>
                  <h2 className="text-lg font-black">Shipping in public</h2>
                </div>
              </div>
              <p className={`mt-4 max-w-lg text-sm leading-6 ${muted}`}>
                Follow the work happening behind the projects. GitHub push and
                release events will appear here when webhook ingestion is connected.
              </p>
              <div className={`mt-5 rounded-2xl border ${border} ${panel} p-5`}>
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500/15 text-violet-300">
                    <Zap size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Live GitHub activity</p>
                    <p className={`mt-1 text-xs ${muted}`}>
                      Integration is coming next.
                    </p>
                  </div>
                  <span className="ml-auto rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[9px] font-bold text-amber-300">
                    IN PROGRESS
                  </span>
                </div>
              </div>
            </div>

          
          </div>
        </section>

        {/* Footer */}
        <footer className={`border-t ${border} px-4 py-7 sm:px-7`}>
          <div className="mx-auto flex max-w-[1440px] flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 text-sm font-black text-white">
                B
              </span>
              <div>
                <p className="text-sm font-black">
                  build<span className="text-cyan-300">log</span>
                </p>
                <p className={`text-[10px] ${muted}`}>
                  Made for NIAT builders.
                </p>
              </div>
            </div>
            <p className={`text-xs ${muted}`}>
              Ship it. Show it. Grow together.
            </p>
            <a href="#discover" className={`text-xs font-bold ${muted} transition hover:text-cyan-300`}>
              Back to top ↑
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
