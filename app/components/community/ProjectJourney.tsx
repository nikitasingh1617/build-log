"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Entry = { id: string; kind: string; body: string; image_url: string | null; created_at: string; author: { username: string } | null };

export default function ProjectJourney({ projectId, ownerId }: { projectId: string; ownerId: string }) {
  const [supabase] = useState(createClient);
  const [uid, setUid] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [body, setBody] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setUid((await supabase.auth.getUser()).data.user?.id || null);
    const { data } = await supabase.from("posts").select("id, kind, body, image_url, created_at, author:profiles!posts_author_id_fkey(username)").eq("project_id", projectId).order("created_at").limit(100);
    setEntries((data as unknown as Entry[]) || []);
  }, [supabase, projectId]);
  useEffect(() => { void load(); }, [load]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const { error } = await supabase.from("posts").insert({ author_id: uid, project_id: projectId, kind: "review", body: body.trim() });
    setNote(error ? error.message : "Thanks. The owner has been told.");
    if (!error) { setBody(""); await load(); }
  }

  const canReview = uid && uid !== ownerId;
  if (!entries.length && !canReview) return null;
  return (
    <section className="pin-panel" style={{ marginBottom: 16 }}>
      <b>Project journey</b>
      {entries.map((e) => (
        <div key={e.id} style={{ margin: "10px 0" }}>
          <p><b>{new Date(e.created_at).toLocaleDateString()}</b> · {e.kind === "review" ? `Feedback from @${e.author?.username || "member"}` : e.kind}</p>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.body}</p>
          {e.image_url && <img src={e.image_url} alt="Screenshot" loading="lazy" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 8 }} />}
          <Link href={`/stream?post=${e.id}`}>Reply →</Link>
        </div>
      ))}
      {canReview && (
        <form className="pin-form" onSubmit={send}>
          <textarea aria-label="Feedback" placeholder="What works well? What would you improve?" rows={3} maxLength={1000} required value={body} onChange={(e) => setBody(e.target.value)} />
          <button className="pin-primary" disabled={!body.trim()}>Give feedback</button>
        </form>
      )}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
