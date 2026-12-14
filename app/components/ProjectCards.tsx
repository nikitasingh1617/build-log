"use client";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Card = { id: string; title: string; tagline?: string | null; description?: string | null; thumbnail_url?: string | null; github_repo_url?: string | null };

function Cover({ project }: { project: Card }) {
  const [failed, setFailed] = useState(false);
  // Without an uploaded cover, use GitHub's own preview card for the repository.
  const repo = project.github_repo_url?.match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
  const src = project.thumbnail_url || (repo ? `https://opengraph.githubassets.com/1/${repo}` : "");
  return src && !failed
    ? <img src={src} alt={`${project.title} cover`} loading="lazy" onError={() => setFailed(true)} />
    : <span aria-hidden="true">{project.title.slice(0, 1).toUpperCase()}</span>;
}

export default function ProjectCards({ projects, owner, onDeleted }: { projects: Card[]; owner: boolean; onDeleted: (id: string) => void }) {
  const [target, setTarget] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!target) return;
    setBusy(true);
    setError("");
    const { data, error } = await createClient().from("projects").delete().eq("id", target.id).select("id");
    setBusy(false);
    // A blocked delete returns no error and no rows, so check both.
    if (error || !data?.length) return setError(error?.message || "The project was not deleted. You may not have permission.");
    onDeleted(target.id);
    setTarget(null);
  }

  return (
    <>
      <div className="pin-cards">
        {projects.map((p) => (
          <article key={p.id}>
            <Link href={`/project/${p.id}`} className="pin-cover"><Cover project={p} /></Link>
            <div>
              <h3>{p.title}</h3>
              <p>{p.tagline || p.description}</p>
              <footer>
                <Link href={`/project/${p.id}`}>View</Link>
                {owner && <Link href={`/project/${p.id}/edit`}>Edit</Link>}
                {owner && <button type="button" className="danger" onClick={() => { setError(""); setTarget(p); }}>Delete</button>}
              </footer>
            </div>
          </article>
        ))}
      </div>
      {target && (
        <div className="pin-confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onKeyDown={(e) => { if (e.key === "Escape" && !busy) setTarget(null); }}>
          <div>
            <h3 id="confirm-title">Delete “{target.title}”?</h3>
            <p>This cannot be undone.</p>
            {error && <p role="alert" className="danger">{error}</p>}
            <footer>
              <button type="button" autoFocus disabled={busy} onClick={() => setTarget(null)}>Cancel</button>
              <button type="button" className="solid" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Confirm delete"}</button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
