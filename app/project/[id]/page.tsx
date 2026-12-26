"use client";
import ProjectJourney from "@/app/components/community/ProjectJourney";
import HelpWanted from "@/app/components/community/HelpWanted";
import { safeUrl } from "@/lib/url";

import Link from "next/link";
import ReadmeView from "@/app/components/ReadmeView";
import OwnerBar from "@/app/components/OwnerBar";
import Collab from "@/app/components/Collab";
import ProjectMedia from "@/app/components/ProjectMedia";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Code2,
  ExternalLink,
  GitBranch,
  Github,
  Globe,
  Heart,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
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
};

type Maker = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio?: string | null;
  campus?: string | null;
  rep_points?: number | null;
};


function projectFallbackImage(project: Project) {
  const text = `${project.title} ${(project.tags || []).join(" ")} ${project.github_language || ""}`.toLowerCase();
  if (/ai|ml|machine|model|neural|chatbot|llm/.test(text)) return "https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1800&q=90";
  if (/data|analytics|dashboard|chart|finance/.test(text)) return "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1800&q=90";
  if (/game|gaming|unity|unreal/.test(text)) return "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1800&q=90";
  if (/hardware|robot|iot|embedded/.test(text)) return "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1800&q=90";
  if (/shop|store|commerce|payment/.test(text)) return "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1800&q=90";
  return "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1800&q=90";
}

function getRepoCoordinates(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.replace(/^www\./, "") !== "github.com") return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1].replace(/\.git$/, "") };
  } catch {
    return null;
  }
}

export default function ProjectDetailsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params?.id;
  const supabase = useMemo(() => createClient(), []);

  const [project, setProject] = useState<Project | null>(null);
  const [maker, setMaker] = useState<Maker | null>(null);
  const [user, setUser] = useState<any>(null);
  const [hasVoted, setHasVoted] = useState(false);
  const [voteCount, setVoteCount] = useState(0);
  const [readme, setReadme] = useState("");
  const [readmeError, setReadmeError] = useState("");
  const [readmeLoading, setReadmeLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [voting, setVoting] = useState(false);
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);
  const [dark, setDark] = useState(true);

  useEffect(() => {
    setDark(localStorage.getItem("build-log-theme") !== "light");
    const sync = (e: Event) => setDark((e as CustomEvent<string>).detail !== "light");
    window.addEventListener("pin-theme-change", sync);
    return () => window.removeEventListener("pin-theme-change", sync);
  }, []);

  const loadProject = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError("");

    try {
      const [{ data: authData }, projectResult] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("projects").select("*").eq("id", projectId).maybeSingle(),
      ]);

      if (projectResult.error) throw projectResult.error;
      if (!projectResult.data) {
        setProject(null);
        setError("This project could not be found. It may have been removed.");
        return;
      }

      const currentProject = projectResult.data as Project;
      setProject(currentProject);
      setUser(authData.user);

      const [makerResult, votesResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url, bio, campus, rep_points")
          .eq("id", currentProject.author_id)
          .maybeSingle(),
        supabase
          .from("project_upvotes")
          .select("user_id")
          .eq("project_id", currentProject.id),
      ]);

      if (makerResult.error) throw makerResult.error;
      if (votesResult.error) throw votesResult.error;

      setMaker(makerResult.data as Maker | null);
      const voteRows = votesResult.data || [];
      setVoteCount(voteRows.length);
      setHasVoted(Boolean(authData.user && voteRows.some((v) => v.user_id === authData.user.id)));
    } catch (err: any) {
      console.error("Project details loading error:", err);
      setError(err.message || "Could not load this project.");
    } finally {
      setLoading(false);
    }
  }, [projectId, supabase]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  useEffect(() => {
    let cancelled = false;
    async function loadReadme() {
      const repo = getRepoCoordinates(project?.github_repo_url || null);
      if (!repo) {
        setReadme("");
        return;
      }

      setReadmeLoading(true);
      try {
        const response = await fetch(`/api/github/readme?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.repo)}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "README unavailable");
        const content: string = result.html;
        if (!cancelled) setReadmeError("");
        if (!cancelled) setReadme(content);
      } catch (error) {
        if (!cancelled) { setReadme(""); setReadmeError(error instanceof Error ? error.message : ""); }
      } finally {
        if (!cancelled) setReadmeLoading(false);
      }
    }
    if (project) loadReadme();
    return () => {
      cancelled = true;
    };
  }, [project]);

  const handleVote = async () => {
    if (!project) return;
    if (!user) {
      setShowSignInPrompt(true);
      return;
    }
    if (voting) return;
    setVoting(true);

    try {
      if (hasVoted) {
        const { error: deleteError } = await supabase
          .from("project_upvotes")
          .delete()
          .eq("project_id", project.id)
          .eq("user_id", user.id);
        if (deleteError) throw deleteError;
        setHasVoted(false);
        setVoteCount((count) => Math.max(0, count - 1));
      } else {
        const { error: insertError } = await supabase
          .from("project_upvotes")
          .insert({ project_id: project.id, user_id: user.id });
        if (insertError) throw insertError;
        setHasVoted(true);
        setVoteCount((count) => count + 1);
      }
    } catch (err: any) {
      alert(err.message || "Could not update your vote.");
      await loadProject();
    } finally {
      setVoting(false);
    }
  };

  const bg = dark ? "bg-[#0b0b0a] text-slate-100" : "bg-[#fbf9f4] text-slate-900";
  const panel = dark ? "border-white/[0.09] bg-[#121210]" : "border-slate-200 bg-white";
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const border = dark ? "border-white/[0.09]" : "border-slate-200";
  const soft = dark ? "bg-white/[0.04]" : "bg-slate-50";
  const repo = getRepoCoordinates(project?.github_repo_url || null);

  return (
    <main className={`${bg} relative min-h-screen overflow-hidden transition-colors duration-300`}>
      {project && <OwnerBar id={project.id} authorId={project.author_id} />}
      {dark && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-40 top-20 h-96 w-96 rounded-full bg-red-700/[0.10] blur-[130px]" />
          <div className="absolute -right-40 top-96 h-96 w-96 rounded-full bg-orange-500/[0.08] blur-[140px]" />
          <div
            className="absolute inset-0 opacity-[0.025]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
              backgroundSize: "44px 44px",
            }}
          />
        </div>
      )}

      <div className="relative z-10">

        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-7 sm:py-12">
          {loading ? (
            <div className={`rounded-3xl border ${panel} py-24 text-center`}>
              <Loader2 className="mx-auto animate-spin text-orange-300" size={30} />
              <p className={`mt-4 text-sm ${muted}`}>Opening this build...</p>
            </div>
          ) : error || !project ? (
            <div className={`rounded-3xl border ${panel} px-6 py-20 text-center`}>
              <Code2 className="mx-auto text-red-300" size={34} />
              <h1 className="mt-5 text-2xl font-black">Project not found</h1>
              <p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>{error || "This project is not available."}</p>
              <Link href="/" className="mt-6 inline-flex rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white">Back to Phoenix Innovation Hub</Link>
            </div>
          ) : (
            <>
              <div className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full border border-red-400/25 bg-red-500/10 px-3 py-1.5 text-red-300">PROJECT SHOWCASE</span>
                {project.sharing_mode === "open_source" && (
                  <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">OPEN SOURCE</span>
                )}
                {project.collab_status === "open" && (
                  <span className="rounded-full border border-orange-400/25 bg-orange-500/10 px-3 py-1.5 text-orange-300">OPEN TO COLLABORATORS</span>
                )}
              </div>

              <section className={`overflow-hidden rounded-3xl border ${panel}`}>
                <div className="relative min-h-56 overflow-hidden bg-gradient-to-br from-red-700/40 via-amber-600/20 to-orange-500/20 sm:min-h-80">
                  {project.thumbnail_url ? (
                    <img src={project.thumbnail_url} alt={`${project.title} preview`} className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <img src={projectFallbackImage(project)} alt={`${project.title} project preview`} className="absolute inset-0 h-full w-full object-cover" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b0a]/80 via-transparent to-black/10" />
                  <div className="absolute bottom-5 left-5 right-5 sm:bottom-8 sm:left-8">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-200">A NIAT student build</p>
                    <h1 className="mt-2 max-w-4xl text-3xl font-black tracking-tight text-white sm:text-5xl">{project.title}</h1>
                    {project.tagline && <p className="mt-3 max-w-2xl text-sm leading-6 text-white/80 sm:text-base">{project.tagline}</p>}
                  </div>
                </div>

                <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        onClick={handleVote}
                        disabled={voting}
                        className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition ${
                          hasVoted
                            ? "border-red-400/40 bg-red-500/15 text-red-300"
                            : `${border} ${muted} hover:border-red-400/40 hover:text-red-300`
                        }`}
                      >
                        {voting ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={16} />}
                        {hasVoted ? "Upvoted" : "Upvote"} · {voteCount}
                      </button>
                      {project.github_repo_url && (
                        <a href={safeUrl(project.github_repo_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-110">
                          <Github size={16} /> View source <ArrowUpRight size={15} />
                        </a>
                      )}
                      {project.live_demo_url && (
                        <a href={safeUrl(project.live_demo_url)} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 rounded-xl border ${border} px-4 py-2.5 text-sm font-bold transition hover:border-orange-400/40 hover:text-orange-300`}>
                          <Globe size={16} /> Live demo <ExternalLink size={14} />
                        </a>
                      )}
                      {user?.id === project.author_id && (
                        <Link href={`/project/${project.id}/reviews`} className="inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-sm font-bold text-amber-200 transition hover:border-amber-300/60 hover:bg-amber-400/15">
                          <ShieldCheck size={16} /> Review Center <ArrowUpRight size={14} />
                        </Link>
                      )}
                    </div>

                    {showSignInPrompt && !user && (
                      <div className={`mt-4 rounded-2xl border ${border} ${soft} p-4`}>
                        <p className="text-sm font-bold">Sign in to support this project</p>
                        <p className={`mt-1 text-xs leading-5 ${muted}`}>
                          Upvotes are for signed-in NIAT students so each person can vote once.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <a
                            href={`/auth/login?next=${encodeURIComponent(`/project/${project.id}`)}`}
                            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110"
                          >
                            <Github size={15} /> Sign in with GitHub
                          </a>
                          <button
                            type="button"
                            onClick={() => setShowSignInPrompt(false)}
                            className={`rounded-xl border ${border} px-4 py-2.5 text-xs font-semibold ${muted} transition hover:text-white`}
                          >
                            Maybe later
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-8">
                      <div className="mb-3 flex items-center gap-2">
                        <BookOpen size={17} className="text-red-300" />
                        <h2 className="text-lg font-black">About this project</h2>
                      </div>
                      <p className={`whitespace-pre-wrap text-sm leading-7 ${muted}`}>
                        {project.description || project.tagline || "The maker hasn't added a description yet."}
                      </p>
                    </div>

                    {project.tags && project.tags.length > 0 && (
                      <div className="mt-7">
                        <h2 className="mb-3 text-sm font-black">Built with</h2>
                        <div className="flex flex-wrap gap-2">
                          {project.tags.map((tag, i) => (
                            <span key={`${tag}-${i}`} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              i % 3 === 0
                                ? "border-red-400/20 bg-red-500/10 text-red-300"
                                : i % 3 === 1
                                  ? "border-orange-400/20 bg-orange-500/10 text-orange-300"
                                  : "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
                            }`}>{tag}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-9">
                      <div className="mb-3 flex items-center gap-2">
                        <BookOpen size={17} className="text-orange-300" />
                        <h2 className="text-lg font-black">Repository README</h2>
                      </div>
                      <div className={`rounded-2xl border ${border} ${soft} p-5`}>
                        {readmeLoading ? (
                          <p className={`flex items-center gap-2 text-sm ${muted}`}><RefreshCw size={15} className="animate-spin" /> Loading README from GitHub...</p>
                        ) : readme ? (
                          <ReadmeView html={readme} repoUrl={(project?.github_repo_url || "").trim()} />
                        ) : (
                          <p className={`text-sm ${muted}`}>
                            {repo ? (readmeError || "No README was found in this public repository.") : "A GitHub repository link has not been added to this project."}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <aside className="space-y-4">
                    <div className={`rounded-2xl border ${border} ${soft} p-5`}>
                      <p className={`text-[10px] font-bold uppercase tracking-[0.18em] ${muted}`}>Built by</p>
                      {maker ? (
                        <a href={`/profile/${encodeURIComponent(maker.username)}`} className="mt-4 flex items-center gap-3 group">
                          {maker.avatar_url ? (
                            <img src={maker.avatar_url} alt="" className="h-12 w-12 rounded-full border border-white/10 object-cover" />
                          ) : (
                            <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-red-500 to-orange-500 text-lg font-black text-white">{(maker.username || "?").slice(0, 1).toUpperCase()}</span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-black group-hover:text-orange-300">{maker.full_name || maker.username}</span>
                            <span className={`mt-1 block truncate text-xs ${muted}`}>@{maker.username}</span>
                          </span>
                        </a>
                      ) : (
                        <p className={`mt-3 text-sm ${muted}`}>Builder profile unavailable.</p>
                      )}
                      {maker?.bio && <p className={`mt-4 text-xs leading-5 ${muted}`}>{maker.bio}</p>}
                      {maker?.campus && <p className={`mt-3 text-xs ${muted}`}>{maker.campus}</p>}
                      {maker && <p className="mt-4 text-xs font-bold text-orange-300">{maker.rep_points || 0} XP</p>}
                    </div>

                    <div className={`rounded-2xl border ${border} ${panel} p-5`}>
                      <h2 className="text-sm font-black">Project details</h2>
                      <div className="mt-4 space-y-4">
                        {project.github_language && (
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className={muted}>Language</span><span className="font-bold">{project.github_language}</span>
                          </div>
                        )}
                        {project.github_license_name && (
                          <div className="flex items-start justify-between gap-3 text-xs">
                            <span className={muted}>License</span><span className="text-right font-bold">{project.github_license_name}{project.github_license_spdx_id ? ` (${project.github_license_spdx_id})` : ""}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className={muted}>Sharing</span>
                          <span className={`font-bold ${project.sharing_mode === "open_source" ? "text-emerald-300" : "text-red-300"}`}>
                            {project.sharing_mode === "open_source" ? "Open source" : "Showcase"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className={muted}>Published</span><span className="font-bold">{new Date(project.created_at).toLocaleDateString()}</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className={muted}>Collaborators</span><span className={`font-bold ${project.collab_status === "open" ? "text-emerald-300" : muted}`}>{project.collab_status === "open" ? "Open to connect" : "Not listed"}</span>
                        </div>
                      </div>
                      {project.sharing_mode === "open_source" && project.github_license_spdx_id && (
                        <div className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3">
                          <p className="flex items-center gap-2 text-xs font-bold text-emerald-300"><ShieldCheck size={14} /> Licensed open source</p>
                          <p className="mt-1 text-[11px] leading-5 text-emerald-200/70">Reuse and modification are governed by the repository&apos;s {project.github_license_spdx_id} license.</p>
                        </div>
                      )}
                    </div>

                    {project.collab_status === "open" && (
                      <div className="rounded-2xl border border-orange-400/20 bg-orange-500/10 p-5">
                        <div className="flex items-center gap-2 text-orange-300"><Users size={17} /><h2 className="text-sm font-black">Want to collaborate?</h2></div>
                        <p className="mt-2 text-xs leading-5 text-orange-500/70">This builder is open to connecting with potential teammates.</p>
                        {maker && <a href={`/profile/${encodeURIComponent(maker.username)}`} className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-orange-200 hover:text-white">View builder profile <ArrowUpRight size={14} /></a>}
                      </div>
                    )}
                  </aside>
                </div>
              </section>

              <p className={`mt-5 flex items-center gap-2 text-xs ${muted}`}>
                <Heart size={13} /> Built and shared by the NIAT community.
              </p>
            </>
          )}
        </div>
      </div>
      {project && <ProjectMedia project={project} />}
      {project && <ProjectJourney projectId={project.id} ownerId={project.author_id} />}
      {project && <HelpWanted projectId={project.id} owner={user?.id === project.author_id} />}
      {project && (project.sharing_mode === "open_source" || project.collab_status === "open" || user?.id === project.author_id) && <Collab project={project} />}
    </main>
  );
}
