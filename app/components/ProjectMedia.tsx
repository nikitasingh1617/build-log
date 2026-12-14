import DemoVideo from "./DemoVideo";

export default function ProjectMedia({ project }: { project: { id: string; author_id: string; video_url?: string | null; readme_url?: string | null } }) {
  if (!project.video_url && !project.readme_url) return null;
  return (
    <section className="pin-media">
      {project.video_url && <DemoVideo url={project.video_url} />}
      {project.readme_url && /^https:\/\//i.test(project.readme_url) && <a href={project.readme_url} target="_blank" rel="noreferrer">Read the README</a>}
    </section>
  );
}
