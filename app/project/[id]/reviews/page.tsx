"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ReviewCenter from "@/app/components/ReviewCenter";

type Project = { id: string; author_id: string; title: string };

export default function ProjectReviewPage() {
  const params = useParams<{ id: string }>();
  const projectId = params?.id;
  const [project, setProject] = useState<Project | null>(null);
  const [owner, setOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    async function load() {
      const supabase = createClient();
      const [{ data: auth }, { data, error: queryError }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("projects").select("id, author_id, title").eq("id", projectId).maybeSingle(),
      ]);
      if (!alive) return;
      if (queryError || !data) setError("This project could not be found.");
      else if (!auth.user || auth.user.id !== data.author_id) setError("The Review Center is available only to this project's owner.");
      else { setProject(data as Project); setOwner(true); }
      setLoading(false);
    }
    if (projectId) void load();
    return () => { alive = false; };
  }, [projectId]);

  if (loading) return <main className="min-h-screen bg-[#0b0d12] p-8 text-slate-200">Loading Review Center…</main>;
  if (error || !owner || !project) return <main className="min-h-screen bg-[#0b0d12] p-8 text-slate-200"><div className="mx-auto max-w-2xl rounded-2xl border border-white/10 p-6"><h1 className="text-xl font-bold">Review Center unavailable</h1><p className="mt-2 text-slate-400">{error || "Owner access is required."}</p><Link className="mt-5 inline-block text-orange-300" href={`/project/${projectId}`}>Return to project</Link></div></main>;
  return <ReviewCenter projectId={project.id} projectTitle={project.title}/>;
}
