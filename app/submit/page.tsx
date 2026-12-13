
"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Github,
  Rocket,
  Plus,
  X,
  RefreshCw,
  GitBranch,
  Star,
  Sun,
  Moon,
  Check,
  Code2,
  ExternalLink,
  Sparkles,
  BookOpen,
  Zap,
  Users,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Repository = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  url: string;
  language: string | null;
  stars: number;
  forks: number;
  default_branch: string;
  license: {
    name: string;
    spdx_id: string;
  } | null;
};

export default function SubmitProjectPage() {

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

  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);

  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [collabStatus, setCollabStatus] = useState("open");
  const [sharingMode, setSharingMode] = useState("showcase");

  const [loadingRepos, setLoadingRepos] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dark, setDark] = useState(true);

  // Match the homepage theme. Dark mode is the default.
  useEffect(() => {
    const saved = localStorage.getItem("build-log-theme");
    setDark(saved !== "light");
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("build-log-theme", next ? "dark" : "light");
    document.documentElement.dataset.theme = next ? "dark" : "light";
    window.dispatchEvent(new CustomEvent("pin-theme-change", { detail: next ? "dark" : "light" }));
  }

  async function fetchRepositories() {
    setLoadingRepos(true);
    setError("");

    try {
      const response = await fetch("/api/github/repos", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not fetch repositories.");
      }

      setRepositories(result.repositories || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load your GitHub repositories."
      );
    } finally {
      setLoadingRepos(false);
    }
  }

  useEffect(() => {
    fetchRepositories();
  }, []);

  function chooseRepository(repo: Repository) {
    setSelectedRepo(repo);
    setTitle(repo.name);
    setTagline(repo.description || "");
    setDescription(repo.description || "");
    setTags(repo.language ? [repo.language.toLowerCase()] : []);
    setSharingMode("showcase");
  }

  function addTag() {
    const value = tagInput.trim().toLowerCase();

    if (value && !tags.includes(value) && tags.length < 5) {
      setTags((current) => [...current, value]);
    }

    setTagInput("");
  }

  function removeTag(tag: string) {
    setTags((current) => current.filter((item) => item !== tag));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!selectedRepo) {
      setError("Please select a GitHub repository first.");
      return;
    }

    if (sharingMode === "open_source" && !selectedRepo.license) {
      setError(
        "This repository has no detected license. Add a license to GitHub before publishing it as open source."
      );
      return;
    }

    if (liveUrl.trim()) {
      try {
        const parsed = new URL(liveUrl.trim());

        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw new Error();
        }
      } catch {
        setError("Enter a valid live demo URL.");
        return;
      }
    }

    setLoading(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.push("/auth/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("campus")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        console.error("Profile lookup failed:", profileError);
        throw profileError;
      }

      let thumbnailUrl: string | null = null;
      if (thumbnailFile) {
        const extension = thumbnailFile.name.split(".").pop()?.toLowerCase() || "jpg";
        const objectPath = `${user.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from("project-images")
          .upload(objectPath, thumbnailFile, { upsert: false, contentType: thumbnailFile.type });
        if (uploadError) throw new Error(`Image upload failed: ${uploadError.message}. Check that the public "project-images" storage bucket exists.`);
        const { data: publicUrl } = supabase.storage.from("project-images").getPublicUrl(objectPath);
        thumbnailUrl = publicUrl.publicUrl;
      }

      const { error: insertError } = await supabase
        .from("projects")
        .insert({
          author_id: user.id,
          title: title.trim(),
          tagline: tagline.trim(),
          description: description.trim(),
          github_repo_url: selectedRepo.url,
          github_repo_id: selectedRepo.id,
          github_language: selectedRepo.language,
          github_license_name: selectedRepo.license?.name || null,
          github_license_spdx_id: selectedRepo.license?.spdx_id || null,
          sharing_mode: sharingMode,
          live_demo_url: liveUrl.trim() || null,
          thumbnail_url: thumbnailUrl,
          tags,
          collab_status: collabStatus,
          campus: profile?.campus || null,
        });

      if (insertError) throw insertError;

      router.push("/");
      router.refresh();
    } catch (err) {
      console.error("Project submission error:", err);

      const publishError = err as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
        status?: number;
      };

      const errorParts = [
        publishError?.message || (err instanceof Error ? err.message : null),
        publishError?.details,
        publishError?.hint,
        publishError?.code ? `Code: ${publishError.code}` : null,
        publishError?.status ? `HTTP: ${publishError.status}` : null,
      ].filter(Boolean);

      setError(
        errorParts.length
          ? `Could not publish project: ${errorParts.join(" — ")}`
          : "Could not publish project. Check the browser console for details."
      );
    } finally {
      setLoading(false);
    }
  }

  const page = dark
    ? "min-h-screen bg-[#100b0c] text-slate-100"
    : "min-h-screen bg-[#fffaf4] text-slate-900";

  const panel = dark
    ? "border-white/[0.09] bg-[#1b1113]"
    : "border-slate-200 bg-white";

  const heading = dark ? "text-slate-100" : "text-slate-900";
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const border = dark ? "border-white/[0.09]" : "border-slate-200";
  const subtle = dark ? "bg-white/[0.04]" : "bg-slate-50";

  const inputStyle = `w-full rounded-xl border ${border} ${
    dark
      ? "bg-[#0c1120] text-slate-100 placeholder:text-slate-600"
      : "bg-white text-slate-900 placeholder:text-slate-400"
  } px-4 py-3.5 text-sm outline-none transition focus:border-red-400 focus:ring-4 focus:ring-red-500/10`;

  const gradientButton =
    "bg-gradient-to-r from-red-600 via-amber-600 to-amber-600 hover:from-red-500 hover:via-amber-500 hover:to-amber-500";

  return (
    <main className={`${page} relative min-h-screen overflow-hidden transition-colors duration-300`}>
      {/* Ambient background */}
      {dark && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -left-40 top-20 h-[420px] w-[420px] rounded-full bg-red-700/10 blur-[130px]" />
          <div className="absolute -right-40 top-[500px] h-[460px] w-[460px] rounded-full bg-orange-500/[0.08] blur-[140px]" />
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
        {/* Navigation */}
        <header className={`sticky top-0 z-40 border-b ${border} ${dark ? "bg-[#100b0c]/85" : "bg-white/85"} backdrop-blur-xl`}>
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-7">
            <Link href="/" className="flex items-center gap-3">
              <span className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-red-500 via-amber-600 to-orange-400 text-xl font-black text-white shadow-lg shadow-red-600/20">
                B
                <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-orange-300 blur-[5px]" />
              </span>
              <span className="text-xl font-black tracking-tight">
                Phoenix <span className="bg-gradient-to-r from-red-400 to-amber-300 bg-clip-text text-transparent">Innovation Hub</span>
                <span className={`ml-2 hidden rounded-md border ${border} px-1.5 py-0.5 align-middle text-[9px] font-bold tracking-[0.18em] sm:inline-block ${muted}`}>
                  NIAT
                </span>
              </span>
            </Link>

            <div className="flex items-center gap-2 sm:gap-3">
              <Link
                href="/"
                className={`hidden items-center gap-2 text-sm font-medium transition hover:text-orange-300 sm:inline-flex ${muted}`}
              >
                <ArrowLeft size={16} />
                Back to Discover
              </Link>

              <button
                type="button"
                onClick={toggleTheme}
                className={`rounded-xl border ${border} p-2.5 ${muted} transition hover:border-red-400/50 hover:text-red-300`}
                title={dark ? "Switch to light mode" : "Switch to dark mode"}
                aria-label="Toggle theme"
              >
                {dark ? <Sun size={17} /> : <Moon size={17} />}
              </button>

              <a
                href="/auth/login"
                className={`rounded-xl border ${border} px-3 py-2.5 text-xs font-semibold ${muted} transition hover:text-orange-300`}
              >
                Account
              </a>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1100px] px-4 py-9 sm:px-7 sm:py-12">
          {/* Page intro */}
          <div className="mb-9">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-red-400/25 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300">
              <Sparkles size={14} />
              YOUR NEXT BUILD STARTS HERE
            </div>

            <div className="grid gap-7 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-orange-300">
                  <Code2 size={14} />
                  BUILD LOG / NEW PROJECT
                </div>

                <h1 className="text-4xl font-black leading-tight tracking-tight sm:text-5xl">
                  Put your work
                  <br />
                  <span className="bg-gradient-to-r from-red-400 via-amber-300 to-orange-300 bg-clip-text text-transparent">
                    out into the world.
                  </span>
                </h1>

                <p className={`mt-4 max-w-xl text-sm leading-7 sm:text-base ${muted}`}>
                  Pick a repository, tell your story, and let the NIAT community
                  discover what you&apos;ve been building.
                </p>
              </div>

              <div className={`hidden rounded-2xl border ${border} ${panel} p-4 lg:block`}>
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-red-500/20 to-orange-500/20 text-red-300">
                    <Rocket size={22} />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Ship it. Show it.</p>
                    <p className={`mt-1 text-xs ${muted}`}>Grow together.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Steps */}
            <div className={`mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-y ${border} py-4`}>
              {[
                { n: "01", label: "Choose a repo", color: "text-red-300" },
                { n: "02", label: "Tell your story", color: "text-orange-300" },
                { n: "03", label: "Publish your build", color: "text-emerald-300" },
              ].map((step, i) => (
                <div key={step.n} className="flex items-center gap-2.5">
                  <span className={`text-xs font-black ${step.color}`}>{step.n}</span>
                  <span className={`text-xs font-semibold ${muted}`}>{step.label}</span>
                  {i !== 2 && <span className={`ml-3 hidden h-px w-8 ${dark ? "bg-white/10" : "bg-slate-200"} sm:block`} />}
                </div>
              ))}
            </div>
          </div>

          {/* Repository picker */}
          <section className={`mb-6 overflow-hidden rounded-3xl border ${panel} shadow-xl shadow-black/5`}>
            <div className="relative overflow-hidden border-b border-white/[0.07] bg-gradient-to-r from-red-600/15 via-amber-500/[0.07] to-orange-500/10 p-5 sm:p-6">
              <div className="absolute -right-8 -top-16 h-44 w-44 rounded-full border-[22px] border-red-300/[0.06]" />
              <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <Github size={20} className="text-red-300" />
                    <h2 className="text-lg font-black">Connect your build</h2>
                  </div>
                  <p className={`mt-2 text-sm ${muted}`}>
                    Choose one of your public GitHub repositories.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={fetchRepositories}
                  disabled={loadingRepos}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl border ${border} ${subtle} px-4 py-2.5 text-sm font-semibold transition hover:border-orange-400/40 hover:text-orange-300 disabled:opacity-50`}
                >
                  <RefreshCw size={15} className={loadingRepos ? "animate-spin" : ""} />
                  Refresh repositories
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6">
              {loadingRepos ? (
                <div className="py-14 text-center">
                  <RefreshCw size={27} className="mx-auto animate-spin text-orange-300" />
                  <p className={`mt-4 text-sm ${muted}`}>Finding your public repositories...</p>
                </div>
              ) : repositories.length === 0 ? (
                <div className={`rounded-2xl border border-dashed ${border} ${subtle} px-5 py-12 text-center`}>
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-red-500/10 text-red-300">
                    <Github size={27} />
                  </div>
                  <p className="mt-4 font-bold">No public repositories found</p>
                  <p className={`mt-2 text-sm ${muted}`}>
                    Make sure your GitHub account has public repositories.
                  </p>
                  <button
                    type="button"
                    onClick={fetchRepositories}
                    className="mt-4 text-sm font-bold text-orange-300 hover:text-orange-200"
                  >
                    Try again →
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <p className={`text-xs font-semibold ${muted}`}>
                      {repositories.length} repositories found
                    </p>
                    <span className={`text-xs ${muted}`}>Select one to continue</span>
                  </div>

                  <div className="grid max-h-[470px] gap-3 overflow-y-auto pr-1 md:grid-cols-2">
                    {repositories.map((repo, index) => {
                      const selected = selectedRepo?.id === repo.id;
                      const colors = [
                        "from-red-500/15 to-amber-500/[0.03]",
                        "from-orange-500/15 to-amber-500/[0.03]",
                        "from-emerald-500/15 to-orange-500/[0.03]",
                        "from-orange-500/15 to-red-500/[0.03]",
                      ];

                      return (
                        <button
                          type="button"
                          key={repo.id}
                          onClick={() => chooseRepository(repo)}
                          className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 ${
                            selected
                              ? "border-orange-400/60 bg-orange-500/[0.08] ring-2 ring-orange-400/10"
                              : `${border} bg-gradient-to-br ${colors[index % colors.length]} hover:border-red-400/40`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                                selected ? "bg-orange-400/15 text-orange-300" : "bg-white/[0.06] text-red-300"
                              }`}>
                                <Github size={19} />
                              </div>
                              <div className="min-w-0">
                                <p className={`truncate font-bold ${selected ? "text-orange-300" : heading}`}>
                                  {repo.name}
                                </p>
                                <p className={`mt-0.5 truncate text-[10px] ${muted}`}>
                                  {repo.full_name}
                                </p>
                              </div>
                            </div>

                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                              selected
                                ? "bg-orange-400/15 text-orange-300"
                                : `${subtle} ${muted}`
                            }`}>
                              {selected ? "✓ SELECTED" : "SELECT"}
                            </span>
                          </div>

                          <p className={`mt-4 line-clamp-2 min-h-10 text-xs leading-5 ${muted}`}>
                            {repo.description || "No description provided."}
                          </p>

                          <div className={`mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t ${border} pt-3 text-[11px] ${muted}`}>
                            {repo.language && (
                              <span className="inline-flex items-center gap-1.5">
                                <Code2 size={12} /> {repo.language}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Star size={12} /> {repo.stars}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <GitBranch size={12} /> {repo.forks}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              {repo.license ? (
                                <>
                                  <Check size={12} className="text-emerald-400" />
                                  {repo.license.spdx_id}
                                </>
                              ) : (
                                <span className="text-amber-300">No license</span>
                              )}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Selected repository summary */}
          {selectedRepo && (
            <div className="mb-6 overflow-hidden rounded-2xl border border-orange-400/25 bg-gradient-to-r from-orange-500/10 via-amber-500/[0.06] to-red-500/10 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-400/15 text-orange-300">
                    <Check size={20} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-orange-300">REPOSITORY SELECTED</p>
                    <p className="mt-1 truncate text-sm font-bold">{selectedRepo.full_name}</p>
                  </div>
                </div>
                <a
                  href={selectedRepo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-300 hover:text-orange-200"
                >
                  View on GitHub <ExternalLink size={13} />
                </a>
              </div>
            </div>
          )}

          {/* Project details */}
          <form onSubmit={handleSubmit} className={`overflow-hidden rounded-3xl border ${panel} shadow-xl shadow-black/5`}>
            <div className="border-b border-white/[0.07] bg-gradient-to-r from-red-600/10 to-transparent p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-red-500/15 text-red-300">
                  <Rocket size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-black">Tell us about your project</h2>
                  <p className={`mt-1 text-xs ${muted}`}>Give the community a reason to check it out.</p>
                </div>
              </div>
            </div>

            <div className="space-y-7 p-5 sm:p-7">
              {!selectedRepo && (
                <div className={`flex items-start gap-3 rounded-2xl border ${border} ${subtle} p-4`}>
                  <BookOpen size={19} className="mt-0.5 shrink-0 text-red-300" />
                  <div>
                    <p className="text-sm font-bold">Choose a repository first</p>
                    <p className={`mt-1 text-xs leading-5 ${muted}`}>
                      Your selected GitHub repository will be linked to your Phoenix Innovation Hub project.
                    </p>
                  </div>
                </div>
              )}

              {/* Project name */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Project name <span className="text-red-400">*</span>
                </label>
                <input
                  required
                  maxLength={80}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Give your project a name"
                  className={inputStyle}
                />
                <p className={`mt-1.5 text-right text-[10px] ${muted}`}>{title.length}/80</p>
              </div>

              {/* Tagline */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  One-line description <span className="text-red-400">*</span>
                </label>
                <input
                  required
                  maxLength={160}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="What does your project do?"
                  className={inputStyle}
                />
                <p className={`mt-1.5 text-right text-[10px] ${muted}`}>{tagline.length}/160</p>
              </div>

              {/* Description */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  About your project <span className="text-red-400">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  maxLength={3000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain what you built, why you built it, and what technologies you used..."
                  className={`${inputStyle} resize-y`}
                />
                <p className={`mt-1.5 text-right text-[10px] ${muted}`}>{description.length}/3000</p>
              </div>

              {/* Project cover image */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Project cover image <span className={`font-normal ${muted}`}>(optional)</span>
                </label>
                <div className="rounded-2xl border border-dashed border-amber-500/30 bg-amber-500/[0.035] p-4">
                  {thumbnailPreview ? (
                    <div className="relative overflow-hidden rounded-xl">
                      <img src={thumbnailPreview} alt="Project cover preview" className="h-48 w-full object-cover" />
                      <button type="button" onClick={() => { setThumbnailFile(null); setThumbnailPreview(""); }} className="absolute right-3 top-3 rounded-lg bg-black/75 px-3 py-2 text-xs font-bold text-white">Remove image</button>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl px-4 py-8 text-center transition hover:bg-white/[0.04]">
                      <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-500/10 text-amber-300"><Plus size={21} /></span>
                      <span className="text-sm font-bold">Upload a project image</span>
                      <span className={`text-xs ${muted}`}>PNG, JPG or WebP · up to 5 MB</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        if (file.size > 5 * 1024 * 1024) { setError("Please choose an image smaller than 5 MB."); return; }
                        setError("");
                        setThumbnailFile(file);
                        setThumbnailPreview(URL.createObjectURL(file));
                      }} />
                    </label>
                  )}
                  <p className={`mt-3 text-[11px] leading-5 ${muted}`}>No image? We&apos;ll automatically show a relevant project preview until you upload your own.</p>
                </div>
              </div>

              {/* Demo URL */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Live demo URL <span className={`font-normal ${muted}`}>(optional)</span>
                </label>
                <div className="relative">
                  <ExternalLink size={16} className={`absolute left-4 top-1/2 -translate-y-1/2 ${muted}`} />
                  <input
                    type="url"
                    value={liveUrl}
                    onChange={(e) => setLiveUrl(e.target.value)}
                    placeholder="https://your-project.vercel.app"
                    className={`${inputStyle} pl-11`}
                  />
                </div>
              </div>

              {/* Tags */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Technologies / tags
                  <span className={`ml-2 text-xs font-normal ${muted}`}>Up to 5</span>
                </label>

                <div className="flex gap-2">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                    placeholder="e.g. nextjs"
                    className={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={addTag}
                    disabled={tags.length >= 5}
                    className={`shrink-0 rounded-xl border ${border} px-4 ${muted} transition hover:border-red-400/50 hover:text-red-300 disabled:opacity-40`}
                    aria-label="Add tag"
                  >
                    <Plus size={20} />
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {tags.map((tag, index) => {
                    const tagColors = [
                      "border-red-400/20 bg-red-500/10 text-red-300",
                      "border-orange-400/20 bg-orange-500/10 text-orange-300",
                      "border-emerald-400/20 bg-emerald-500/10 text-emerald-300",
                      "border-orange-400/20 bg-orange-500/10 text-orange-300",
                      "border-red-400/20 bg-red-500/10 text-red-300",
                    ];

                    return (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${tagColors[index % tagColors.length]}`}
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => removeTag(tag)}
                          aria-label={`Remove ${tag}`}
                          className="transition hover:text-white"
                        >
                          <X size={13} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Sharing mode */}
              <div>
                <label className="mb-3 block text-sm font-bold">
                  How can others use your project?
                </label>

                <div className="grid gap-3 md:grid-cols-2">
                  <label
                    className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${
                      sharingMode === "showcase"
                        ? "border-red-400/50 bg-red-500/[0.08] ring-2 ring-red-400/10"
                        : `${border} ${subtle} hover:border-red-400/30`
                    }`}
                  >
                    <input
                      type="radio"
                      name="sharingMode"
                      value="showcase"
                      checked={sharingMode === "showcase"}
                      onChange={() => setSharingMode("showcase")}
                      className="mt-1 accent-red-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-bold">
                        Showcase only
                        {sharingMode === "showcase" && <Check size={14} className="text-red-300" />}
                      </span>
                      <span className={`mt-2 block text-xs leading-5 ${muted}`}>
                        Everyone can view your project. No open-source reuse permission is implied.
                      </span>
                    </span>
                    <BookOpen size={19} className="shrink-0 text-red-300" />
                  </label>

                  <label
                    className={`flex gap-3 rounded-2xl border p-4 transition ${
                      selectedRepo?.license
                        ? `cursor-pointer ${
                            sharingMode === "open_source"
                              ? "border-emerald-400/50 bg-emerald-500/[0.08] ring-2 ring-emerald-400/10"
                              : `${border} ${subtle} hover:border-emerald-400/30`
                          }`
                        : `cursor-not-allowed ${border} opacity-60`
                    }`}
                  >
                    <input
                      type="radio"
                      name="sharingMode"
                      value="open_source"
                      checked={sharingMode === "open_source"}
                      disabled={!selectedRepo?.license}
                      onChange={() => setSharingMode("open_source")}
                      className="mt-1 accent-emerald-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-bold">
                        Open source
                        {sharingMode === "open_source" && <Check size={14} className="text-emerald-300" />}
                      </span>
                      <span className={`mt-2 block text-xs leading-5 ${muted}`}>
                        Allow reuse and modification under the repository&apos;s existing license.
                      </span>
                      <span className={`mt-2 block text-[10px] font-bold ${
                        selectedRepo?.license ? "text-emerald-300" : "text-amber-300"
                      }`}>
                        {selectedRepo?.license
                          ? `License: ${selectedRepo.license.name} (${selectedRepo.license.spdx_id})`
                          : "A recognized GitHub license is required"}
                      </span>
                    </span>
                    <GitBranch size={19} className="shrink-0 text-emerald-300" />
                  </label>
                </div>

                <div className={`mt-3 flex items-start gap-2 rounded-xl ${subtle} p-3`}>
                  <ShieldCheck size={15} className="mt-0.5 shrink-0 text-orange-300" />
                  <p className={`text-[11px] leading-5 ${muted}`}>
                    Your repository&apos;s actual GitHub license determines the permissions.
                    Selecting a sharing option does not change its license.
                  </p>
                </div>
              </div>

              {/* Collaboration */}
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Collaboration status
                </label>
                <select
                  value={collabStatus}
                  onChange={(e) => setCollabStatus(e.target.value)}
                  className={inputStyle}
                >
                  <option value="open">Open to collaborators</option>
                  <option value="closed">Not looking for collaborators</option>
                </select>
                <p className={`mt-2 flex items-center gap-2 text-xs ${muted}`}>
                  <Users size={13} />
                  Let other NIAT builders know if you&apos;re open to teaming up.
                </p>
              </div>

              {/* Error */}
              {error && (
                <div className="flex items-start gap-3 rounded-xl border border-red-400/25 bg-red-500/10 p-4 text-sm text-red-300">
                  <span className="font-black">!</span>
                  <p>{error}</p>
                </div>
              )}

              {/* Publish */}
              <div className={`border-t ${border} pt-6`}>
                <button
                  type="submit"
                  disabled={loading || !selectedRepo || loadingRepos}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-4 text-sm font-black text-white shadow-xl shadow-red-700/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${gradientButton}`}
                >
                  {loading ? (
                    <>
                      <RefreshCw size={17} className="animate-spin" />
                      Publishing your project...
                    </>
                  ) : (
                    <>
                      <Rocket size={18} />
                      Publish project
                      <ArrowUpRight size={17} />
                    </>
                  )}
                </button>

                <p className={`mt-3 text-center text-[11px] leading-5 ${muted}`}>
                  Only your selected public repository will be linked to this project.
                </p>
              </div>
            </div>
          </form>

          {/* Footer */}
          <div className={`mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs ${muted}`}>
            <span className="inline-flex items-center gap-2">
              <Sparkles size={13} className="text-red-300" />
              Made for NIAT builders
            </span>
            <span className="hidden sm:inline">·</span>
            <span>Ship it. Show it. Grow together.</span>
          </div>
        </div>
      </div>
    </main>
  );
}
