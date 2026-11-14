import { ArrowUp, ArrowUpRight, Check, ExternalLink, Github, Users } from "lucide-react";
import { type Project } from "../page";

const languageColors: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Java: "#b07219",
  HTML: "#e34c26", CSS: "#8b5cf6", Rust: "#dea584", Go: "#00ADD8",
  C: "#8b949e", "C++": "#f34b7d", PHP: "#4F5D95", Ruby: "#cc342d", Swift: "#F05138",
};

interface ProjectCardProps {
  project: Project;
  index: number;
  voted: boolean;
  voting: boolean;
  onUpvote: () => void;
}

export default function ProjectCard({ project, index, voted, voting, onUpvote }: ProjectCardProps) {
  const isOpenSource = project.sharing_mode === "open_source";
  const accentGradient = [
    "from-violet-600/25 via-purple-500/10 to-transparent",
    "from-cyan-500/20 via-blue-500/10 to-transparent",
    "from-emerald-500/20 via-teal-500/10 to-transparent",
    "from-orange-500/20 via-rose-500/10 to-transparent",
  ][index % 4];

  return (
    <article
      className={`project-card group relative overflow-hidden rounded-[22px] border bg-[#111626] shadow-lg shadow-black/[0.06] transition duration-300 hover:-translate-y-1 hover:border-violet-400/40 hover:shadow-2xl hover:shadow-violet-950/20`}
      style={{ "--card-index": index } as React.CSSProperties}
    >
      {/* Project preview */}
      <div className={`relative h-48 overflow-hidden bg-gradient-to-br ${accentGradient}`}>
        <img
          src={project.thumbnail_url || generateArtwork(project)}
          alt={`${project.title} project artwork`}
          loading="lazy"
          decoding="async"
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = generateArtwork(project);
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
          {project.github_language || "PROJECT"}
        </div>
      </div>

      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <a
              href={`/project/${project.id}`}
              className="text-lg font-black tracking-tight transition group-hover:text-cyan-300"
            >
              {project.title}
              <ArrowUpRight className="ml-1 inline-block opacity-0 transition group-hover:opacity-100" size={15} />
            </a>
            <p className="mt-1 text-xs text-slate-400">
              by <span className="font-semibold">{project.maker}</span>
              <span className="mx-1.5">·</span>
              @{project.username}
            </p>
          </div>

          <button
            onClick={onUpvote}
            disabled={voting}
            aria-label={`Upvote ${project.title}`}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              voted
                ? "border-violet-400/40 bg-violet-500/15 text-violet-300"
                : `border-white/[0.09] text-slate-400 hover:border-violet-400/40 hover:text-violet-300`
            }`}
          >
            <ArrowUp size={14} />
            {voting ? "..." : project.votes}
          </button>
        </div>

        <p className="mt-3 line-clamp-2 min-h-10 text-sm leading-5 text-slate-400">
          {project.tagline || project.description || "A new project from the NIAT community."}
        </p>

        {project.tags && project.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {project.tags.slice(0, 4).map((tag, tagIndex) => {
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

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.09] pt-4">
          {project.github_language && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: languageColors[project.github_language] || "#8b949e",
                }}
              />
              {project.github_language}
            </span>
          )}

          {project.github_license_spdx_id && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <Check size={12} className="text-emerald-400" />
              {project.github_license_spdx_id}
            </span>
          )}

          {project.collab_status === "open" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
              <Users size={12} /> Open to collaborators
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <a
              href={`/project/${project.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300 transition hover:text-violet-200"
            >
              Project details <ArrowUpRight size={13} />
            </a>
            {project.github_repo_url && (
              <a
                href={project.github_repo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 transition hover:text-white"
              >
                <Github size={14} /> Code
              </a>
            )}
            {project.live_demo_url && (
              <a
                href={project.live_demo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-300 transition hover:text-cyan-200"
              >
                <ExternalLink size={13} /> Live demo
              </a>
            )}
          </div>
          <span className="text-[10px] text-slate-400">
            {new Date(project.created_at).toLocaleDateString()}
          </span>
        </div>
      </div>
    </article>
  );
}

// Helper to generate SVG artwork (same as before)
function generateArtwork(project: Pick<Project, "title" | "tagline" | "github_language" | "tags">): string {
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