
"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Github,
  ArrowUpRight,
  ArrowLeft,
  Rocket,
  Star,
  Trophy,
  Users,
  CalendarDays,
  ExternalLink,
  Loader2,
  FolderGit2,
  Sun,
  Moon,
  Pencil,
  X,
  Save,
  LogOut,
  Check,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  campus: string | null;
  bio: string | null;
  rep_points: number | null;
  created_at: string;
};

type ActivityEvent = {
  id: string;
  type: "project" | "upvote";
  label: string;
  created_at: string;
};

type Project = {
  id: string;
  title: string;
  tagline: string | null;
  description: string | null;
  github_repo_url: string | null;
  live_demo_url: string | null;
  tags: string[] | null;
  github_language: string | null;
  github_license_name: string | null;
  sharing_mode: string | null;
  upvotes_count: number | null;
  created_at: string;
  collab_status: string | null;
};

export default function ProfilePage() {

  useEffect(() => {
    const syncTheme = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (next === "dark" || next === "light") setDark(next === "dark");
    };
    window.addEventListener("pin-theme-change", syncTheme);
    return () => window.removeEventListener("pin-theme-change", syncTheme);
  }, []);

  const params = useParams<{ username: string }>();
  const username = params.username;

  const supabase = useMemo(() => createClient(), []);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [totalUpvotes, setTotalUpvotes] = useState(0);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [dark, setDark] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editCampus, setEditCampus] = useState("");

  const isOwner = authChecked && !!profile && currentUserId === profile.id;
  const displayName = profile?.full_name || profile?.username || "Builder";

  useEffect(() => {
    const saved = localStorage.getItem("build-log-theme");
    setDark(saved !== "light");
  }, []);

  useEffect(() => {
    let active = true;

    async function loadUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (active) {
        setCurrentUserId(user?.id || null);
        setAuthChecked(true);
      }
    }

    loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setCurrentUserId(session?.user?.id || null);
        setAuthChecked(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!username) return;

    let active = true;

    async function loadProfile() {
      setLoading(true);
      setError("");

      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("username", username)
        .maybeSingle();

      if (!active) return;

      if (profileError) {
        setError("We couldn't load this profile. Please try again.");
        setLoading(false);
        return;
      }

      if (!profileData) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setProfile(profileData as Profile);

      const { data: projectData, error: projectError } = await supabase
        .from("projects")
        .select("*")
        .eq("author_id", profileData.id)
        .order("created_at", { ascending: false });

      if (!active) return;

      if (projectError) {
        setError("We found the profile, but couldn't load its projects.");
        setLoading(false);
        return;
      }

      const loadedProjects = (projectData || []) as Project[];
      setProjects(loadedProjects);

      const events: ActivityEvent[] = loadedProjects.map((project) => ({
        id: `project-${project.id}`,
        type: "project",
        label: `Published ${project.title}`,
        created_at: project.created_at,
      }));

      if (loadedProjects.length > 0) {
        const ids = loadedProjects.map((project) => project.id);

        const { data: votes } = await supabase
          .from("project_upvotes")
          .select("project_id, created_at")
          .in("project_id", ids);

        if (!active) return;

        setTotalUpvotes(votes?.length || 0);

        (votes || []).forEach((vote, index) => {
          const project = loadedProjects.find((item) => item.id === vote.project_id);
          if (project && vote.created_at) {
            events.push({
              id: `upvote-${vote.project_id}-${vote.created_at}-${index}`,
              type: "upvote",
              label: `Received an upvote on ${project.title}`,
              created_at: vote.created_at,
            });
          }
        });
      } else {
        setTotalUpvotes(0);
      }

      events.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setActivityEvents(events);
      setLoading(false);
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [username, supabase]);

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      // Clears the Supabase session and the sb-*-auth-token cookies in the browser.
      const { error: signOutError } = await supabase.auth.signOut({
        scope: "local",
      });

      if (signOutError) throw signOutError;

      // Verify the session is really gone before leaving the page.
      const {
        data: { session: leftoverSession },
      } = await supabase.auth.getSession();

      if (leftoverSession) {
        throw new Error("Session is still active after sign out.");
      }

      setCurrentUserId(null);
      setAuthChecked(true);
      setEditOpen(false);

      // IMPORTANT: go to the homepage, NOT /auth/login.
      // /auth/login starts GitHub OAuth, which silently signs you back in.
      window.location.replace("/");
    } catch (err: any) {
      console.error("Logout failed:", err);
      setLoggingOut(false);
      setLogoutError(err?.message || "Could not log out. Please try again.");
    }
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    localStorage.setItem("build-log-theme", next ? "dark" : "light");
    document.documentElement.dataset.theme = next ? "dark" : "light";
    window.dispatchEvent(new CustomEvent("pin-theme-change", { detail: next ? "dark" : "light" }));
  };

  const openEditor = async () => {
    if (!profile || !isOwner) return;

    const { data: { user: verifiedUser }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !verifiedUser || verifiedUser.id !== profile.id) {
      setCurrentUserId(null);
      setAuthChecked(true);
      setEditOpen(false);
      setError("Please sign in with this account to edit this profile.");
      return;
    }

    setEditName(profile.full_name || "");
    setEditBio(profile.bio || "");
    setEditCampus(profile.campus || "");
    setSaveError("");
    setSaveSuccess(false);
    setEditOpen(true);
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!profile || !isOwner || saving) return;

    const { data: { user: verifiedUser }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !verifiedUser || verifiedUser.id !== profile.id) {
      setCurrentUserId(null);
      setAuthChecked(true);
      setEditOpen(false);
      setSaveError("Your session is no longer authorized to edit this profile. Please sign in again.");
      return;
    }

    setSaving(true);
    setSaveError("");
    setSaveSuccess(false);

    const { data, error: updateError } = await supabase
      .from("profiles")
      .update({
        full_name: editName.trim() || null,
        bio: editBio.trim() || null,
        campus: editCampus.trim() || null,
      })
      .eq("id", profile.id)
      .select("*")
      .single();

    setSaving(false);

    if (updateError) {
      setSaveError(updateError.message);
      return;
    }

    setProfile(data as Profile);
    setSaveSuccess(true);

    setTimeout(() => {
      setEditOpen(false);
      setSaveSuccess(false);
    }, 1000);
  };

  const page = dark
    ? "bg-[#090d18] text-slate-100"
    : "bg-[#f5f6fa] text-slate-900";

  const panel = dark
    ? "border-white/[0.08] bg-[#111827]"
    : "border-slate-200 bg-white";

  const border = dark ? "border-white/[0.08]" : "border-slate-200";
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const secondary = dark ? "text-slate-300" : "text-slate-700";
  const soft = dark ? "bg-white/[0.035]" : "bg-slate-50";

  const inputStyle = dark
    ? "border-white/10 bg-[#0b1120] text-white placeholder:text-slate-500"
    : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400";

  if (loading) {
    return (
      <main className={`flex min-h-screen items-center justify-center ${page}`}>
        <div className="text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-red-400" />
          <p className={`mt-4 text-sm ${muted}`}>Loading builder profile...</p>
        </div>
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main className={`flex min-h-screen items-center justify-center p-6 ${page}`}>
        <div className="max-w-md text-center">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-red-500/10 text-red-400">
            <Users size={30} />
          </div>
          <h1 className="text-3xl font-black">
            {error ? "Something went wrong" : "Builder not found"}
          </h1>
          <p className={`mb-7 mt-3 text-sm ${muted}`}>
            {error || "This builder hasn't joined Phoenix Innovation Hub yet."}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-500"
          >
            <ArrowLeft size={16} /> Back to home
          </Link>
        </div>
      </main>
    );
  }

  // Build a 52-week calendar from real Phoenix Innovation Hub events:
  // project publication dates and upvotes received on this builder's projects.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const graphEnd = new Date(today);
  graphEnd.setDate(graphEnd.getDate() + (6 - graphEnd.getDay()));
  const graphStart = new Date(graphEnd);
  graphStart.setDate(graphStart.getDate() - (52 * 7 - 1));

  const activityByDay = new Map<string, number>();
  activityEvents.forEach((event) => {
    const date = new Date(event.created_at);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    activityByDay.set(key, (activityByDay.get(key) || 0) + 1);
  });

  const contributionDays = Array.from({ length: 52 * 7 }, (_, index) => {
    const date = new Date(graphStart);
    date.setDate(graphStart.getDate() + index);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const count = activityByDay.get(key) || 0;
    return { date, count };
  });

  const activeDays = contributionDays.filter((day) => day.count > 0).length;
  const totalContributions = contributionDays.reduce((sum, day) => sum + day.count, 0);
  const activityLevel = (count: number) => {
    if (count === 0) return dark ? "bg-slate-800" : "bg-slate-200";
    if (count === 1) return "bg-emerald-900";
    if (count <= 3) return "bg-emerald-700";
    if (count <= 5) return "bg-emerald-500";
    return "bg-emerald-300";
  };

  const stats = [
    {
      label: "Projects shipped",
      value: projects.length,
      icon: Rocket,
      color: "text-red-400",
      bg: "bg-red-500/10",
    },
    {
      label: "Total upvotes",
      value: totalUpvotes,
      icon: Star,
      color: "text-amber-400",
      bg: "bg-amber-500/10",
    },
    {
      label: "Reputation",
      value: profile.rep_points || 0,
      icon: Trophy,
      color: "text-orange-400",
      bg: "bg-orange-500/10",
    },
  ];

  return (
    <main className={`min-h-screen transition-colors duration-300 ${page}`}>
      {/* Navigation */}
      <header className={`sticky top-0 z-40 border-b ${border} ${dark ? "bg-[#090d18]/95" : "bg-white/95"} backdrop-blur-lg`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <span className="relative grid h-11 w-11 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-red-500 via-amber-600 to-orange-400 text-xl font-black text-white shadow-lg shadow-red-600/20">
              B
              <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-orange-300 blur-[5px]" />
            </span>

            <span className="text-xl font-black tracking-tight">
              <span className={dark ? "text-white" : "text-slate-900"}>build</span>
              <span className="bg-gradient-to-r from-red-400 to-amber-300 bg-clip-text text-transparent">Innovation Hub</span>
            </span>

            <span className={`hidden rounded-md border ${border} px-1.5 py-1 text-[9px] font-bold tracking-[0.18em] sm:inline-block ${muted}`}>
              NIAT
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle theme"
              className={`rounded-xl border ${border} p-2.5 transition hover:border-red-400/50`}
            >
              {dark ? (
                <Sun size={17} className="text-amber-300" />
              ) : (
                <Moon size={17} className="text-red-500" />
              )}
            </button>

            <Link
              href="/"
              className={`inline-flex items-center gap-2 rounded-xl border ${border} ${soft} px-3.5 py-2.5 text-sm ${secondary} transition hover:opacity-75`}
            >
              <ArrowLeft size={15} />
              <span className="hidden sm:inline">Back to explore</span>
              <span className="sm:hidden">Back</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {/* Profile hero */}
        <section className={`mb-7 overflow-hidden rounded-3xl border ${panel} p-6 sm:p-9`}>
          <div className="flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative h-24 w-24 shrink-0">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={displayName}
                    className="h-24 w-24 rounded-2xl border border-red-400/30 object-cover"
                  />
                ) : (
                  <div className="grid h-24 w-24 place-items-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 text-3xl font-black text-white">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="absolute -bottom-2 -right-2 grid h-8 w-8 place-items-center rounded-xl border-4 border-[#111827] bg-emerald-400 text-[#07130f]">
                  <Check size={15} />
                </span>
              </div>

              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-red-400/20 bg-red-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.15em] text-red-400">
                    Phoenix Innovation Hub Builder
                  </span>
                  <span className={`text-xs ${muted}`}>
                    Member since{" "}
                    {new Date(profile.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </div>

                <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                  {displayName}
                </h1>
                <p className="mt-1 text-sm text-red-400">
                  @{profile.username}
                </p>

                <div className={`mt-3 flex flex-wrap items-center gap-4 text-sm ${muted}`}>
                  {profile.campus && (
                    <span className="flex items-center gap-2">
                      <Users size={15} /> {profile.campus}
                    </span>
                  )}
                  <span className="flex items-center gap-2">
                    <CalendarDays size={15} /> Building in public
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {isOwner && (
                <button
                  onClick={openEditor}
                  className={`inline-flex items-center gap-2 rounded-xl border ${border} ${soft} px-4 py-3 text-sm font-semibold ${secondary} transition hover:border-red-400/40 hover:text-red-400`}
                >
                  <Pencil size={15} /> Edit profile
                </button>
              )}

              <a
                href={`https://github.com/${encodeURIComponent(profile.username)}`}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-2 rounded-xl border ${border} ${soft} px-4 py-3 text-sm font-semibold ${secondary} transition hover:opacity-75`}
              >
                <Github size={17} /> GitHub <ExternalLink size={13} />
              </a>

              {isOwner && (
                <Link
                  href="/submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-red-500"
                >
                  <Rocket size={16} /> Ship a project
                </Link>
              )}

              {isOwner && (
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-400/20 px-4 py-3 text-sm font-semibold text-red-400 transition hover:border-red-400/40 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <LogOut size={16} />
                  {loggingOut ? "Logging out..." : "Log out"}
                </button>
              )}

              {logoutError && (
                <p role="alert" className="w-full rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300">
                  {logoutError}
                </p>
              )}
            </div>
          </div>

          {profile.bio && (
            <div className={`mt-7 max-w-3xl border-t ${border} pt-5`}>
              <p className={`text-sm leading-7 ${secondary}`}>{profile.bio}</p>
            </div>
          )}
        </section>

        {/* Stats */}
        <section className="mb-10 grid gap-4 sm:grid-cols-3">
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <div
                key={stat.label}
                className={`rounded-2xl border ${panel} p-5 transition hover:border-red-400/30`}
              >
                <div className="flex items-center justify-between">
                  <div className={`rounded-xl p-3 ${stat.bg} ${stat.color}`}>
                    <Icon size={20} />
                  </div>
                  <span className={`text-xs ${muted}`}>All time</span>
                </div>

                <p className="mt-5 text-3xl font-black tabular-nums">
                  {stat.value.toLocaleString()}
                </p>
                <p className={`mt-1 text-sm ${muted}`}>{stat.label}</p>
              </div>
            );
          })}
        </section>

        {/* Contribution activity */}
        <section className={`mb-10 rounded-2xl border ${panel} p-5 sm:p-7`}>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-500">
                BUILDER ACTIVITY
              </p>
              <h2 className="text-2xl font-black">Contribution activity</h2>
              <p className={`mt-1 text-sm ${muted}`}>
                Projects published and upvotes received on Phoenix Innovation Hub.
              </p>
            </div>
            <div className="flex gap-5 text-sm">
              <div>
                <p className="text-xl font-black">{totalContributions}</p>
                <p className={`text-xs ${muted}`}>Contributions</p>
              </div>
              <div>
                <p className="text-xl font-black">{activeDays}</p>
                <p className={`text-xs ${muted}`}>Active days</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[680px]">
              <div className="mb-2 grid grid-cols-[30px_1fr] gap-2">
                <div className={`flex flex-col justify-around text-[10px] ${muted}`}>
                  <span>Mon</span><span>Wed</span><span>Fri</span>
                </div>
                <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
                  {contributionDays.map((day, index) => (
                    <div
                      key={index}
                      title={`${day.count} contribution${day.count === 1 ? "" : "s"} on ${day.date.toLocaleDateString()}`}
                      className={`h-[11px] w-[11px] rounded-[3px] ${activityLevel(day.count)}`}
                    />
                  ))}
                </div>
              </div>
              <div className={`flex items-center justify-between text-[11px] ${muted}`}>
                <span>52 weeks ago</span>
                <span>Today</span>
                <span className="flex items-center gap-1.5">
                  Less
                  <i className={`h-[11px] w-[11px] rounded-[3px] ${dark ? "bg-slate-800" : "bg-slate-200"}`} />
                  <i className="h-[11px] w-[11px] rounded-[3px] bg-emerald-900" />
                  <i className="h-[11px] w-[11px] rounded-[3px] bg-emerald-700" />
                  <i className="h-[11px] w-[11px] rounded-[3px] bg-emerald-500" />
                  <i className="h-[11px] w-[11px] rounded-[3px] bg-emerald-300" />
                  More
                </span>
              </div>
            </div>
          </div>

          <div className={`mt-6 border-t ${border} pt-5`}>
            <h3 className="mb-3 text-sm font-bold">Recent activity</h3>
            {activityEvents.length === 0 ? (
              <p className={`text-sm ${muted}`}>
                No Phoenix Innovation Hub activity yet. Publish a project or receive an upvote to start your history.
              </p>
            ) : (
              <div className="space-y-3">
                {activityEvents.slice(0, 5).map((event) => (
                  <div key={event.id} className="flex items-center gap-3">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${event.type === "project" ? "bg-red-500/10 text-red-400" : "bg-amber-500/10 text-amber-400"}`}>
                      {event.type === "project" ? <Rocket size={15} /> : <Star size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm ${secondary}`}>{event.label}</p>
                      <p className={`text-xs ${muted}`}>
                        {new Date(event.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Achievements */}
        <section className="mb-12">
          <div className="mb-6">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-red-400">
              BUILDER MILESTONES
            </p>
            <h2 className="text-2xl font-black sm:text-3xl">Achievements</h2>
            <p className={`mt-2 text-sm ${muted}`}>
              Earn badges by building, sharing, and showing up for the community.
            </p>
          </div>

          {(() => {
            const openSourceProjects = projects.filter(
              (project) =>
                project.sharing_mode === "open_source" &&
                !!project.github_license_name
            ).length;

            const achievements = [
              {
                title: "First Launch",
                description: "Publish your first project.",
                icon: Rocket,
                current: projects.length,
                target: 1,
                unlocked: projects.length >= 1,
                color: "red",
              },
              {
                title: "Community Love",
                description: "Receive 10 upvotes across your projects.",
                icon: Star,
                current: totalUpvotes,
                target: 10,
                unlocked: totalUpvotes >= 10,
                color: "amber",
              },
              {
                title: "Open Source Hero",
                description: "Publish a project with an open-source license.",
                icon: FolderGit2,
                current: openSourceProjects,
                target: 1,
                unlocked: openSourceProjects >= 1,
                color: "emerald",
              },
              {
                title: "Consistency",
                description: "Be active on 7 different days.",
                icon: CalendarDays,
                current: activeDays,
                target: 7,
                unlocked: activeDays >= 7,
                color: "orange",
              },
            ];

            const colorClasses: Record<string, { icon: string; badge: string; bar: string }> = {
              red: {
                icon: "bg-red-500/10 text-red-400",
                badge: "border-red-400/20 bg-red-500/10 text-red-400",
                bar: "bg-red-500",
              },
              amber: {
                icon: "bg-amber-500/10 text-amber-400",
                badge: "border-amber-400/20 bg-amber-500/10 text-amber-400",
                bar: "bg-amber-500",
              },
              emerald: {
                icon: "bg-emerald-500/10 text-emerald-400",
                badge: "border-emerald-400/20 bg-emerald-500/10 text-emerald-400",
                bar: "bg-emerald-500",
              },
              orange: {
                icon: "bg-orange-500/10 text-orange-400",
                badge: "border-orange-400/20 bg-orange-500/10 text-orange-400",
                bar: "bg-orange-500",
              },
            };

            return (
              <div className="grid gap-4 sm:grid-cols-2">
                {achievements.map((achievement) => {
                  const Icon = achievement.icon;
                  const colors = colorClasses[achievement.color];
                  const progress = Math.min(
                    100,
                    Math.round((achievement.current / achievement.target) * 100)
                  );

                  return (
                    <article
                      key={achievement.title}
                      className={`rounded-2xl border ${panel} p-5 transition hover:border-red-400/30`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${colors.icon}`}>
                          <Icon size={22} />
                        </div>
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${achievement.unlocked ? colors.badge : `${border} ${muted}`}`}>
                          {achievement.unlocked ? "Unlocked" : "In progress"}
                        </span>
                      </div>

                      <h3 className="mt-4 text-base font-bold">{achievement.title}</h3>
                      <p className={`mt-1 min-h-10 text-sm leading-5 ${muted}`}>
                        {achievement.description}
                      </p>

                      <div className="mt-4">
                        <div className={`mb-2 flex justify-between text-xs ${muted}`}>
                          <span>Progress</span>
                          <span className="font-semibold tabular-nums">
                            {Math.min(achievement.current, achievement.target)} / {achievement.target}
                          </span>
                        </div>
                        <div className={`h-1.5 overflow-hidden rounded-full ${dark ? "bg-slate-800" : "bg-slate-100"}`}>
                          <div
                            className={`h-full rounded-full transition-all ${colors.bar}`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          })()}
        </section>

        {/* Projects */}
        <section className="mb-12">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-500">
                <FolderGit2 size={15} /> The portfolio
              </div>
              <h2 className="text-2xl font-black sm:text-3xl">
                Projects <span className={muted}>({projects.length})</span>
              </h2>
              <p className={`mt-2 text-sm ${muted}`}>
                Things built, ideas explored, and experiments shipped.
              </p>
            </div>

            <span className={`rounded-full border ${border} ${soft} px-4 py-2 text-xs ${muted}`}>
              Creator portfolio
            </span>
          </div>

          {projects.length === 0 ? (
            <div className={`rounded-2xl border border-dashed ${border} ${panel} px-6 py-16 text-center`}>
              <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-red-500/10 text-red-400">
                <Rocket size={26} />
              </div>
              <h3 className="text-xl font-bold">The next big thing starts here.</h3>
              <p className={`mx-auto mt-2 max-w-md text-sm leading-6 ${muted}`}>
                This builder hasn&apos;t published any projects yet.
              </p>
              {isOwner && (
                <Link
                  href="/submit"
                  className="mt-6 inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-500"
                >
                  <Rocket size={16} /> Publish your first project
                </Link>
              )}
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {projects.map((project, index) => (
                <article
                  key={project.id}
                  className={`overflow-hidden rounded-2xl border ${panel} transition hover:-translate-y-0.5 hover:border-red-400/30`}
                >
                  <div className="relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-red-500/15 via-slate-800 to-orange-500/10">
                    <div className={`grid h-14 w-14 place-items-center rounded-2xl border ${border} bg-black/10 text-red-300`}>
                      <FolderGit2 size={26} />
                    </div>

                    <span className="absolute left-4 top-4 rounded-full border border-white/10 bg-black/25 px-3 py-1 text-[10px] font-bold tracking-wider text-white/80">
                      PROJECT {String(index + 1).padStart(2, "0")}
                    </span>

                    {project.sharing_mode === "open_source" && (
                      <span className="absolute right-4 top-4 rounded-full border border-emerald-400/20 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold text-emerald-300">
                        OPEN SOURCE
                      </span>
                    )}
                  </div>

                  <div className="p-5 sm:p-6">
                    <h3 className="text-lg font-bold">{project.title}</h3>

                    {project.tagline && (
                      <p className="mt-2 text-sm font-medium text-orange-500">
                        {project.tagline}
                      </p>
                    )}

                    <p className={`mt-3 line-clamp-3 min-h-[60px] text-sm leading-6 ${muted}`}>
                      {project.description ||
                        "A project built and shared on Phoenix Innovation Hub."}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {(project.tags || []).slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-lg border ${border} ${soft} px-2.5 py-1 text-xs ${secondary}`}
                        >
                          {tag}
                        </span>
                      ))}

                      {project.github_language && (
                        <span className="rounded-lg border border-red-400/20 bg-red-500/10 px-2.5 py-1 text-xs text-red-400">
                          {project.github_language}
                        </span>
                      )}
                    </div>

                    <div className={`mt-5 flex items-center justify-between border-t ${border} pt-4`}>
                      <span className={`flex items-center gap-2 text-sm ${muted}`}>
                        <Star size={15} className="text-amber-400" />
                        {project.upvotes_count || 0} upvotes
                      </span>

                      <div className="flex items-center gap-2">
                        {project.github_repo_url && (
                          <a
                            href={project.github_repo_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="Open GitHub repository"
                            className={`rounded-lg border ${border} p-2.5 ${muted} hover:text-red-400`}
                          >
                            <Github size={17} />
                          </a>
                        )}

                        {project.live_demo_url && (
                          <a
                            href={project.live_demo_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="Open live demo"
                            className={`rounded-lg border ${border} p-2.5 ${muted} hover:text-orange-500`}
                          >
                            <ArrowUpRight size={17} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className={`flex flex-col items-center justify-between gap-3 border-t ${border} py-7 text-xs ${muted} sm:flex-row`}>
          <p>Made for builders, by builders.</p>
          <p>Phoenix Innovation Hub · Ship it. Show it. Grow together.</p>
          <Link href="/" className="font-semibold hover:text-red-400">
            Back to home ↑
          </Link>
        </footer>
      </div>

      {/* Edit profile modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/65 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setEditOpen(false);
            }
          }}
        >
          <div className={`my-auto w-full max-w-lg rounded-2xl border ${panel} p-6 shadow-2xl sm:p-8`}>
            <div className="mb-7 flex items-start justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-red-400">
                  Your identity
                </p>
                <h2 className="mt-2 text-2xl font-black">Edit profile</h2>
                <p className={`mt-1 text-sm ${muted}`}>
                  Tell the community a little about yourself.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditOpen(false)}
                disabled={saving}
                aria-label="Close editor"
                className={`rounded-xl border ${border} p-2.5 ${muted} hover:text-red-400`}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={saveProfile} className="space-y-5">
              <div>
                <label className={`mb-2 block text-sm font-semibold ${secondary}`}>
                  Display name
                </label>
                <input
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  maxLength={80}
                  placeholder="Your name"
                  className={`w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-red-400 ${inputStyle}`}
                />
              </div>

              <div>
                <label className={`mb-2 block text-sm font-semibold ${secondary}`}>
                  Campus
                </label>
                <input
                  value={editCampus}
                  onChange={(event) => setEditCampus(event.target.value)}
                  maxLength={100}
                  placeholder="Your campus"
                  className={`w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-red-400 ${inputStyle}`}
                />
              </div>

              <div>
                <label className={`mb-2 block text-sm font-semibold ${secondary}`}>
                  About you
                </label>
                <textarea
                  value={editBio}
                  onChange={(event) => setEditBio(event.target.value)}
                  maxLength={300}
                  rows={4}
                  placeholder="What are you building? What do you love working on?"
                  className={`w-full resize-none rounded-xl border px-4 py-3 text-sm outline-none focus:border-red-400 ${inputStyle}`}
                />
                <p className={`mt-1 text-right text-xs ${muted}`}>
                  {editBio.length}/300
                </p>
              </div>

              <div className={`rounded-xl border ${border} ${soft} p-3`}>
                <p className={`text-xs leading-5 ${muted}`}>
                  <Github size={14} className="mr-1 inline" />
                  Your GitHub username and avatar remain linked to your GitHub account.
                </p>
              </div>

              {saveError && (
                <p className="rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-400">
                  {saveError}
                </p>
              )}

              {saveSuccess && (
                <p className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-400">
                  <Check size={17} /> Profile updated successfully!
                </p>
              )}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditOpen(false)}
                  className={`rounded-xl border ${border} px-5 py-3 text-sm font-semibold ${secondary} hover:opacity-70`}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Save size={17} />
                  )}
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
