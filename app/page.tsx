"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { MenuButton } from "./components/AppShell";
import CollabNotice from "./components/CollabNotice";
import UnreadNotice from "./components/UnreadNotice";
import MyDashboard from "./components/dashboard/MyDashboard";
import { useUnread } from "./messages/extras";
import { createClient } from "@/lib/supabase/client";
import "./components/dashboard/dashboard.css";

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

export default function Home() {

  useEffect(() => {
    const syncTheme = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    window.addEventListener("pin-theme-change", syncTheme);
    return () => window.removeEventListener("pin-theme-change", syncTheme);
  }, []);

  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [user, setUser] = useState<any>(undefined);
  const [profile, setProfile] = useState<Profile | null>(null);
  const unreadTotal = Object.values(useUnread(supabase, user?.id)).reduce((a, b) => a + b, 0);
  const [search, setSearch] = useState("");
  const [dark, setDark] = useState(true);
  const [showIntro, setShowIntro] = useState(false);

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

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUser(data.user));
    // Never query inside this callback (it can deadlock the auth lock).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!user) return setProfile(null);
    void supabase.from("profiles").select("*").eq("id", user.id).maybeSingle().then(({ data }) => setProfile(data));
  }, [supabase, user?.id]);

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

      <div className="bl-main-column">
          <header className="bl-topbar">
            <MenuButton />
            <form className="bl-topbar-search" role="search" onSubmit={(e) => { e.preventDefault(); if (search.trim()) router.push(`/explore?view=projects&q=${encodeURIComponent(search.trim())}`); }}>
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects, tech, or builders..."
                aria-label="Search projects, technologies, or builders"
              />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search">×</button>}
              <kbd>↵</kbd>
            </form>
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

        {user ? <MyDashboard key={user.id} db={supabase} uid={user.id} unread={unreadTotal} />
          : user === null && <div className="db"><div className="db-empty">
            <h1>Your space on Phoenix</h1>
            <p>Sign in to see your projects, goals and everything waiting for you.</p>
            <a href="/auth" className="db-btn is-primary">Join Phoenix Innovation Hub</a>
            <a href="/explore" className="db-btn">Explore projects</a>
          </div></div>}
      </div>
    </main>
  );
}
