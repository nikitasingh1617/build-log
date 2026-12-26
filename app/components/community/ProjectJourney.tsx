"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ago, Avatar, KINDS, Name, type Person } from "./shared";

type Entry = { id: string; kind: string; body: string; image_url: string | null; created_at: string; author: Person };

export default function ProjectJourney({ projectId, owner }: { projectId: string; owner: boolean }) {
  const [db] = useState(createClient);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    void db.from("posts").select("id, kind, body, image_url, created_at, author:profiles!posts_author_id_fkey(username, full_name, avatar_url)")
      .eq("project_id", projectId).order("created_at", { ascending: false }).limit(100)
      .then(({ data }) => setEntries((data as unknown as Entry[]) || []));
  }, [db, projectId]);

  const shown = all ? entries : entries?.slice(0, 5);
  return (
    <section className="cm-card">
      <div className="cm-head">
        <h2>Project journey</h2>
        {owner && <Link className="cm-link" href={`/stream?project=${projectId}`}>Post an update →</Link>}
      </div>
      {!entries && <div className="cm-skeleton" aria-hidden />}
      {entries?.length === 0 && <p className="cm-empty">{owner ? "Post your first update to start this project's story." : "No updates or feedback yet."}</p>}
      {Boolean(shown?.length) && (
        <ol className="cm-timeline">
          {shown!.map((e) => (
            <li key={e.id} className={e.kind}>
              <Avatar who={e.author} small />
              <div>
                <p className="cm-meta"><Name who={e.author} /><em>{KINDS[e.kind]?.label}</em><span>{ago(e.created_at)}</span></p>
                <p className="cm-body">{e.body}</p>
                {e.image_url && <img src={e.image_url} alt="Screenshot" loading="lazy" />}
                <Link className="cm-link" href={`/stream?post=${e.id}`}>Reply</Link>
              </div>
            </li>
          ))}
        </ol>
      )}
      {!all && (entries?.length || 0) > 5 && <button type="button" className="cm-more" onClick={() => setAll(true)}>Show all {entries!.length}</button>}
    </section>
  );
}
