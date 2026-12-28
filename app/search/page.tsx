"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Hit = { key: string; href: string; title: string; sub: string };
type Group = [string, Hit[]];

export default function SearchPage() {
  const [db] = useState(createClient);
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ term: string; groups: Group[]; failed: boolean } | null>(null);
  const term = text.replace(/[%_,()"\\*]/g, " ").trim();

  useEffect(() => {
    if (term.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      const like = `%${term}%`;
      const [people, projects, posts] = await Promise.all([
        db.from("profiles").select("id, username, full_name").or(`username.ilike."${like}",full_name.ilike."${like}"`).limit(5),
        db.from("projects").select("id, title, tagline").or(`title.ilike."${like}",tagline.ilike."${like}"`).limit(5),
        db.from("posts").select("id, body").ilike("body", like).order("created_at", { ascending: false }).limit(5),
      ]);
      if (!live) return;
      setResult({ term, failed: Boolean(people.error || projects.error || posts.error), groups: [
        ["People", (people.data || []).map((p) => ({ key: p.id, href: `/profile/${encodeURIComponent(p.username)}`, title: p.full_name || p.username, sub: `@${p.username}` }))],
        ["Projects", (projects.data || []).map((p) => ({ key: p.id, href: `/project/${p.id}`, title: p.title, sub: p.tagline || "" }))],
        ["Posts", (posts.data || []).map((p) => ({ key: p.id, href: `/stream?post=${p.id}`, title: p.body, sub: "" }))],
      ] });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [db, term]);

  const shown = result && result.term === term && term.length >= 2 ? result : null;
  return (
    <main className="min-h-screen px-4 py-8" style={{ background: "var(--dash-bg)", color: "var(--dash-text)" }}>
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-black">Search</h1>
        <input type="search" autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Search people, projects and posts" placeholder="People, projects, posts"
          className="mt-4 w-full rounded-xl border px-4 py-3 text-base" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)", color: "var(--dash-text)" }} />
        <p role="status" className="mt-3 text-sm" style={{ color: "var(--dash-muted)" }}>
          {term.length < 2 ? "Type at least 2 letters." : !shown ? "Searching…" : shown.failed ? "Some results couldn’t load. Try again." : shown.groups.every(([, hits]) => !hits.length) ? "Nothing found." : ""}
        </p>
        {shown?.groups.map(([label, hits]) => hits.length > 0 && (
          <section key={label} className="mt-4">
            <h2 className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--dash-muted)" }}>{label}</h2>
            {hits.map((hit) => (
              <Link key={hit.key} href={hit.href} className="mt-2 block rounded-xl border p-3" style={{ background: "var(--dash-panel)", borderColor: "var(--dash-border)" }}>
                <span className="line-clamp-2 break-words font-semibold">{hit.title}</span>
                {hit.sub && <span className="block truncate text-sm" style={{ color: "var(--dash-muted)" }}>{hit.sub}</span>}
              </Link>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
