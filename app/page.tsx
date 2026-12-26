"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Code2,
  Compass,
  Flame,
  Gamepad2,
  Github,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { Settings } from "lucide-react";
import Brand from "./components/Brand";
import CollabNotice from "./components/CollabNotice";
import UnreadNotice from "./components/UnreadNotice";
import { Badge, useUnread } from "./messages/extras";
import { createClient } from "@/lib/supabase/client";
import ProjectCard from "./components/ProjectCard";

// Types and helpers can stay in this file or be moved to a types file
export type Project = {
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

export type Profile = {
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
  CSS: "#dc2626",
  Rust: "#dea584",
  Go: "#00ADD8",
  C: "#8b949e",
  "C++": "#f34b7d",
  PHP: "#4F5D95",
  Ruby: "#cc342d",
  Swift: "#F05138",
};

const accents = [
  "from-red-600/25 via-amber-500/10 to-transparent",
  "from-orange-500/20 via-amber-500/10 to-transparent",
  "from-emerald-500/20 via-orange-500/10 to-transparent",
  "from-orange-500/20 via-red-500/10 to-transparent",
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
  const [leaderboard, setLeaderboard] = useState<Profile[]>([]);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const unreadTotal = Object.values(useUnread(supabase, user?.id)).reduce((a, b) => a + b, 0);
  const [userVotes, setUserVotes] = useState<string[]>([]);
  const [sort, setSort] = useState<"trending" | "newest">("newest");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "open_source" | "showcase">("all");
  const [loading, setLoading] = useState(true);
  const [voting, setVoting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);
  const [showIntro, setShowIntro] = useState(false);
  const [dashboardSidebarOpen, setDashboardSidebarOpen] = useState(true);

  // Dark mode is the default. A saved light preference is still respected.
  useEffect(() => {
    const saved = localStorage.getItem("build-log-theme");
    setDark(saved !== "light");
    document.documentElement.dataset.theme = saved === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = saved === "light" ? "light" : "dark";
  }, []);

  // Short Phoenix Innovation Hub identity intro: once per browser tab, never blocks the app.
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
      console.error("Phoenix Innovation Hub loading error:", err);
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

  const bg = dark ? "bg-[#0b0b0a] text-slate-100" : "bg-[#fbf9f4] text-slate-900";
  return (
    <main
      data-theme={dark ? "dark" : "light"}
      className={`buildlog-home bl-dashboard ${bg} min-h-screen transition-colors duration-300`}
    >
      {showIntro && (
        <div className="bl-intro" aria-label="Welcome to Phoenix Innovation Hub">
          <div className="bl-intro-mark">PIN</div>
          <div className="bl-intro-word">PHOENIX<span> INNOVATION HUB</span></div>
          <div className="bl-intro-rule"><i /></div>
          <div className="bl-intro-tag">THE NIAT BUILDER COMMUNITY</div>
        </div>
      )}

      <button type="button" className={`bl-dashboard-sidebar-toggle${dashboardSidebarOpen ? " is-open" : ""}`} onClick={() => setDashboardSidebarOpen(v => !v)} aria-label={dashboardSidebarOpen ? "Collapse dashboard sidebar" : "Expand dashboard sidebar"} aria-expanded={dashboardSidebarOpen}>
        {dashboardSidebarOpen ? <span aria-hidden="true">×</span> : <span aria-hidden="true">☰</span>}
      </button>
      <div className={`bl-dashboard-shell${dashboardSidebarOpen ? "" : " is-sidebar-collapsed"}`}>
        {/* Left workspace navigation */}
        <aside className="bl-sidebar" aria-hidden={!dashboardSidebarOpen}>
          <Brand />

          <div className="bl-nav-label">WORKSPACE</div>
          <nav className="bl-nav">
            <Link className="active" href="/"><Compass size={17} />Dashboard</Link>
            <Link href="/arcade"><Gamepad2 size={17} />Phoenix Arcade</Link>
            <a href="/explore"><Search size={17} />Explore</a>
            <a href="/messages"><MessageCircle size={17} />Messages<Badge n={unreadTotal} /></a>
            <Link href="/notifications"><Bell size={17} />Notifications</Link>
            <Link href="/updates"><Sparkles size={17} />All Updates</Link>
            <a href="/leaderboard"><Trophy size={17} />Leaderboard</a>
            <a href="#activity"><Zap size={17} />Build stream</a>
            <a href="/about"><Compass size={17} />About PIN</a>
            <a href="/settings"><Settings size={17} />Settings</a>
          </nav>

          <div className="bl-sidebar-divider" />
          <div className="bl-nav-label">CREATE</div>
          <a href="/submit" className="bl-sidebar-submit">
            <span className="bl-submit-icon"><Plus size={17} /></span>
            <span className="bl-submit-copy"><b>Create a project</b><small>Share what you&apos;re building</small></span>
            <ArrowUpRight size={15} className="bl-submit-arrow" />
          </a>

          <div className="bl-sidebar-bottom">
            {user ? (
              <a
                href={`/profile/${encodeURIComponent(profile?.username || user.user_metadata?.user_name || "student")}`}
                className="bl-account"
              >
                <span className="bl-account-avatar">
                  {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : (profile?.username || user.user_metadata?.user_name || "B").slice(0, 1).toUpperCase()}
                </span>
                <span><b>{profile?.full_name || profile?.username || "Your account"}</b><small>View profile</small></span>
                <ArrowUpRight size={14} />
              </a>
            ) : (
              <a href="/auth" className="bl-account bl-account-guest">
                <span className="bl-account-avatar">PIN</span>
                <span><b>Join Phoenix Innovation Hub</b><small>Sign in with GitHub</small></span>
                <ArrowUpRight size={14} />
              </a>
            )}
          </div>
        </aside>

        {/* Main workspace */}
        <div className="bl-main-column">
          <header className="bl-topbar">
            <div className="bl-topbar-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects, tech, or builders..."
                aria-label="Search projects, technologies, or builders"
              />
              {search && <button onClick={() => setSearch("")} aria-label="Clear search">×</button>}
              <kbd>⌘ K</kbd>
            </div>
            <div className="bl-topbar-actions">
              <UnreadNotice total={unreadTotal} />
              <CollabNotice />
              <a href="/explore">Explore</a>
              {user ? (
                <a href={`/profile/${encodeURIComponent(profile?.username || user.user_metadata?.user_name || "student")}`} className="bl-topbar-profile">
                  {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : (profile?.username || "B").slice(0, 1).toUpperCase()}
                </a>
              ) : (
                <>
                  <a href="/auth/login" className="bl-login-link">Log in</a>
                  <a href="/auth" className="bl-topbar-signup">Sign up</a>
                </>
              )}
              <a href="/submit" className="bl-topbar-ship"><Plus size={16} /> Ship a project</a>
            </div>
          </header>

          <div className="bl-content">
            {/* Compact hero */}
            <section className="bl-welcome">
              <div className="bl-welcome-copy">
                <div className="bl-eyebrow"><span /> THE NIAT BUILDER COMMUNITY</div>
                <h1>Discover what we&apos;re <span>building.</span></h1>
                <p>Projects, experiments and ideas from the people building at NIAT.</p>
              </div>
              <div className="bl-welcome-metrics">
                <div><b>{projects.length}</b><span>Projects</span></div>
                <div><b>{totalVotes}</b><span>Upvotes</span></div>
                <div><b>{leaderboard.length}</b><span>Builders</span></div>
              </div>
            </section>
            <Link href="/arcade" className="bl-arcade-shortcut">
              <span className="bl-arcade-shortcut-icon"><Gamepad2 size={19} /></span>
              <span><b>Bored? Let&apos;s play a game.</b><small>Take a quick break in Phoenix Arcade.</small></span>
              <ArrowUpRight size={16} className="bl-arcade-shortcut-arrow" />
            </Link>

            {/* Discovery feed */}
            <section id="discover" className="bl-discover-section">
              <div className="bl-section-heading bl-discover-heading">
                <div><span className="bl-section-kicker">OPEN PROJECTS</span><h2>Explore the community</h2></div>
                <div className="bl-sort-tabs">
                  <button onClick={() => setSort("newest")} className={sort === "newest" ? "selected" : ""}>Latest</button>
                  <button onClick={() => setSort("trending")} className={sort === "trending" ? "selected" : ""}><Flame size={13} /> Trending</button>
                </div>
              </div>

              <div className="bl-feed-tools">
                <div className="bl-filter-tabs">
                  {[
                    { value: "all", label: "All builds" },
                    { value: "open_source", label: "Open source" },
                    { value: "showcase", label: "Showcase" },
                  ].map((item) => (
                    <button
                      key={item.value}
                      onClick={() => setFilter(item.value as typeof filter)}
                      className={filter === item.value ? "selected" : ""}
                    >{item.label}</button>
                  ))}
                </div>
                <button className="bl-refresh-button" onClick={() => loadData(user?.id)} title="Refresh projects"><RefreshCw size={15} /></button>
              </div>

              {error && (
                <div className="bl-feed-error">
                  <b>Could not load the project feed.</b><span>{error}</span>
                  <button onClick={() => loadData(user?.id)}>Try again</button>
                </div>
              )}

              {loading ? (
                <div className="bl-feed-loading"><RefreshCw className="animate-spin" size={22} /><span>Finding the latest builds…</span></div>
              ) : sortedProjects.length ? (
                <>
                  <div className="bl-feed-meta">{search ? "SEARCH RESULTS" : "LATEST FROM THE COMMUNITY"} <span>{sortedProjects.length} PROJECTS</span></div>
                  <div className="bl-project-grid">
                    {sortedProjects.map((project, index) => (
                      <ProjectCard
                        key={project.id}
                        project={project}
                        index={index}
                        voted={userVotes.includes(project.id)}
                        voting={voting === project.id}
                        onUpvote={() => handleUpvote(project.id)}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="bl-empty-state">
                  <div className="bl-empty-symbol"><Code2 size={26} /></div>
                  <h3>{search ? "No matching builds" : "The community starts with you."}</h3>
                  <p>{search ? "Try another keyword or adjust the filters." : "Share your first project and give other builders something to discover."}</p>
                  <a href="/submit"><Plus size={15} /> Publish a project</a>
                </div>
              )}
            </section>

            {/* Recognition */}
            <section id="leaderboard" className="bl-leaderboard-section">
              <div className="bl-section-heading">
                <div><span className="bl-section-kicker">RECOGNITION</span><h2>Builders making moves</h2></div>
                <span className="bl-ranked-count">{leaderboard.length} ranked</span>
              </div>
              {leaderboard.length ? (
                <div className="bl-leaderboard-list">
                  {leaderboard.map((builder, index) => (
                    <a key={builder.id} href={`/profile/${encodeURIComponent(builder.username)}`} className="bl-leader-row">
                      <span className={`bl-rank-number ${index === 0 ? "top" : ""}`}>#{index + 1}</span>
                      <span className="bl-leader-avatar">
                        {builder.avatar_url ? <img src={builder.avatar_url} alt="" /> : (builder.username || "?").slice(0, 1).toUpperCase()}
                      </span>
                      <span className="bl-leader-person"><b>{builder.full_name || builder.username}</b><small>@{builder.username}</small></span>
                      <span className="bl-leader-projects">{builder.projectCount || 0}<small>projects</small></span>
                      <span className="bl-leader-xp">{builder.rep_points || 0} XP</span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="bl-empty-leaderboard"><Trophy size={22} /><span>The leaderboard is waiting for its first champions.</span></div>
              )}
            </section>

            {/* Activity */}
            <section id="activity" className="bl-activity-section">
              <div className="bl-section-heading">
                <div><span className="bl-section-kicker">COMMUNITY STREAM</span><h2>What&apos;s happening</h2></div>
                <Github size={19} />
              </div>
              <div className="bl-activity-card">
                <span className="bl-activity-icon"><Zap size={18} /></span>
                <div><b>GitHub activity</b><p>Push and release events will appear here when webhook ingestion is connected.</p></div>
                <span className="bl-in-progress">IN PROGRESS</span>
              </div>
            </section>

            <footer className="bl-dashboard-footer">
              <span>Phoenix <span>Innovation Hub</span> · Made for NIAT builders</span>
              <span>Ship it. Show it. Grow together.</span>
              <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Back to top ↑</a>
            </footer>
          </div>
        </div>

        {/* Right community rail */}
        <aside className="bl-right-rail">
          {!user && (
            <div className="bl-join-card">
              <div className="bl-join-mark">PIN</div>
              <h3>Join the builders</h3>
              <p>Sign in with GitHub to share projects and support other students.</p>
              <a href="/auth">Join Phoenix Innovation Hub</a>
            </div>
          )}
          <div className="bl-rail-card">
            <div className="bl-rail-heading"><b>Community stats</b><Sparkles size={15} /></div>
            <div className="bl-stat-row"><span>Projects shared</span><b>{projects.length}</b></div>
            <div className="bl-stat-row"><span>Community upvotes</span><b>{totalVotes}</b></div>
            <div className="bl-stat-row"><span>Open-source builds</span><b>{openSourceCount}</b></div>
            <div className="bl-stat-row"><span>Open to collaborators</span><b>{collaboratorCount}</b></div>
          </div>
          <div className="bl-rail-card">
            <div className="bl-rail-heading"><b>Top builders</b><Trophy size={15} /></div>
            {leaderboard.slice(0, 4).map((builder, index) => (
              <a key={builder.id} href={`/profile/${encodeURIComponent(builder.username)}`} className="bl-mini-builder">
                <span className="bl-mini-rank">{index + 1}</span>
                <span className="bl-mini-avatar">{builder.avatar_url ? <img src={builder.avatar_url} alt="" /> : (builder.username || "?").slice(0, 1).toUpperCase()}</span>
                <span><b>{builder.full_name || builder.username}</b><small>@{builder.username}</small></span>
                <strong>{builder.rep_points || 0}</strong>
              </a>
            ))}
            {!leaderboard.length && <p className="bl-rail-empty">Builder rankings will appear here.</p>}
            <a href="#leaderboard" className="bl-rail-link">View leaderboard <ArrowUpRight size={13} /></a>
          </div>
          <div className="bl-rail-promo">
            <span><Users size={17} /></span>
            <b>Build better, together.</b>
            <p>{collaboratorCount} projects are open to collaborators. Find your next teammate.</p>
            <a href="/explore">Find a project <ArrowUpRight size={13} /></a>
          </div>
        </aside>
      </div>
    </main>
  );
}
