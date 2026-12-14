"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import DemoVideo from "./DemoVideo";

export default function ProjectMedia({ project }: { project: { id: string; author_id: string; video_url?: string | null; readme_url?: string | null } }) {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setOwner(data.user?.id === project.author_id));
  }, [project.author_id]);
  if (!owner && !project.video_url && !project.readme_url) return null;
  return (
    <section className="pin-media">
      {owner && <Link className="pin-back" href={`/project/${project.id}/edit`}>Edit project</Link>}
      {project.video_url && <DemoVideo url={project.video_url} />}
      {project.readme_url && /^https:\/\//i.test(project.readme_url) && <a href={project.readme_url} target="_blank" rel="noreferrer">Read the README</a>}
    </section>
  );
}
