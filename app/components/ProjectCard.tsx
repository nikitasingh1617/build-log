import { generatedCover, projectCover } from "@/lib/project-cover";
import { safeUrl } from "@/lib/url";
import {
  ArrowUp, ArrowUpRight, Check, ExternalLink, Github, Users,
  Code2, BrainCircuit, ShoppingBag, BarChart3, Globe2, Smartphone,
  Gamepad2, Palette, Database, Cpu,
} from "lucide-react";
// Keep this card independent from the route module. Importing page-level types
// from a Next.js route can break when the route's exports change.
type Project = {
  id: string;
  title: string;
  tagline: string | null;
  description: string | null;
  github_repo_url: string | null;
  live_demo_url: string | null;
  thumbnail_url: string | null;
  tags: string[] | null;
  collab_status: string | null;
  github_language: string | null;
  sharing_mode: string | null;
  votes: number;
  maker: string;
  username: string;
};

const languageColors: Record<string, string> = {
  JavaScript: "#d6b84b", TypeScript: "#568bd0", Python: "#5c9bca",
  Java: "#c58a4a", HTML: "#d9785c", CSS: "#8b78c9", Rust: "#c18b67",
  Go: "#50a9b9", "C++": "#c56d88", PHP: "#8c88c8", Swift: "#d77b65",
};

function getArtwork(project: Project) {
  const text = `${project.title} ${(project.tags || []).join(" ")} ${project.github_language || ""}`.toLowerCase();
  if (/ai|ml|machine|model|neural|chatbot|llm/.test(text)) return { Icon: BrainCircuit, label: "AI / MACHINE LEARNING", tone: "red" };
  if (/shop|store|commerce|payment|market/.test(text)) return { Icon: ShoppingBag, label: "PRODUCT / COMMERCE", tone: "amber" };
  if (/data|analytics|dashboard|chart|finance/.test(text)) return { Icon: BarChart3, label: "DATA / ANALYTICS", tone: "blue" };
  if (/mobile|android|ios|app/.test(text)) return { Icon: Smartphone, label: "MOBILE APPLICATION", tone: "teal" };
  if (/game|gaming|unity|unreal/.test(text)) return { Icon: Gamepad2, label: "GAME DEVELOPMENT", tone: "rose" };
  if (/design|art|image|creative|ui|ux/.test(text)) return { Icon: Palette, label: "DESIGN / CREATIVE", tone: "pink" };
  if (/database|sql|backend|api|server/.test(text)) return { Icon: Database, label: "BACKEND / SYSTEMS", tone: "orange" };
  if (/iot|hardware|robot|embedded/.test(text)) return { Icon: Cpu, label: "HARDWARE / IOT", tone: "green" };
  if (/web|site|frontend|react|next/.test(text)) return { Icon: Globe2, label: "WEB DEVELOPMENT", tone: "blue" };
  return { Icon: Code2, label: "STUDENT PROJECT", tone: "red" };
}


interface ProjectCardProps {
  project: Project;
  index: number;
  voted: boolean;
  voting: boolean;
  onUpvote: () => void;
}

export default function ProjectCard({ project, index, voted, voting, onUpvote }: ProjectCardProps) {
  const isOpenSource = project.sharing_mode === "open_source";
  const artwork = getArtwork(project);
  // GitHub's primary language is also sometimes stored in tags (often lowercase).
  // Hide that duplicate and de-duplicate tags without regard to letter casing.
  const primaryLanguage = (project.github_language || "").trim().toLocaleLowerCase();
  const visibleTags = (project.tags || []).filter((tag, index, all) => {
    const normalized = tag.trim().toLocaleLowerCase();
    return normalized && normalized !== primaryLanguage && all.findIndex((item) => item.trim().toLocaleLowerCase() === normalized) === index;
  }).slice(0, 2);

  return (
    <article className={`bl-project-card tone-${artwork.tone}`}>
      <a href={`/project/${project.id}`} className="bl-project-thumb" aria-label={`View ${project.title}`}>
        <img
          src={projectCover(project)}
          alt={`${project.title} project preview`}
          loading="lazy"
          onError={(event) => { event.currentTarget.src = generatedCover(project.id); }}
        />
        <span className="bl-thumb-open"><ArrowUpRight size={15} /></span>
      </a>

      <div className="bl-project-info">
        <div className="bl-project-heading">
          <div className="bl-project-title-wrap">
            <a href={`/project/${project.id}`} className="bl-project-title">{project.title}</a>
            <span className="bl-project-author">by {project.maker || project.username}</span>
          </div>
          <button onClick={onUpvote} disabled={voting} aria-label={`Upvote ${project.title}`} className={`bl-project-vote ${voted ? "voted" : ""}`}>
            <ArrowUp size={13} /> {voting ? "…" : project.votes}
          </button>
        </div>

        <p className="bl-project-description">{project.tagline || project.description || "A new project from the NIAT community."}</p>

        <div className="bl-project-bottom">
          <div className="bl-project-tags">
            {visibleTags.map((tag) => <span key={tag}>{tag}</span>)}
            {project.github_language && <span className="bl-language-tag"><i style={{ background: languageColors[project.github_language] || "#8992a5" }} />{project.github_language}</span>}
          </div>
          <div className="bl-project-links">
            {isOpenSource && <span className="bl-license"><Check size={11} /> Open source</span>}
            {project.collab_status === "open" && <span className="bl-collab"><Users size={11} /> Collaborating</span>}
            {project.github_repo_url && <a href={safeUrl(project.github_repo_url)} target="_blank" rel="noopener noreferrer" aria-label="GitHub repository"><Github size={14} /></a>}
            {project.live_demo_url && <a href={safeUrl(project.live_demo_url)} target="_blank" rel="noopener noreferrer" aria-label="Live demo"><ExternalLink size={13} /></a>}
          </div>
        </div>
      </div>
    </article>
  );
}
