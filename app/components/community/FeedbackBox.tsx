"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const STARTERS = [["What works", "What works well: "], ["What confused me", "What confused me: "], ["An idea", "One idea: "]];

export default function FeedbackBox({ projectId, userId, onSent }: { projectId: string; userId: string | null; onSent: () => void }) {
  const [db] = useState(createClient);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (window.location.hash === "#feedback") document.getElementById("feedback")?.scrollIntoView(); }, []);

  function start(text: string) {
    setSent(false);
    setBody((old) => (old.trim() ? `${old.trimEnd()}\n${text}` : text));
    input.current?.focus();
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error: failed } = await db.from("posts").insert({ author_id: userId, project_id: projectId, kind: "review", body: body.trim() });
    setBusy(false);
    if (failed) return setError(failed.message);
    setBody("");
    setSent(true);
    onSent();
  }

  return (
    <section id="feedback" className="cm-card">
      <h2>Give feedback</h2>
      {!userId ? (
        <p className="cm-muted"><a href={`/auth/login?next=/project/${projectId}`}>Sign in</a> to tell the builder what you think.</p>
      ) : (
        <form onSubmit={send}>
          <div className="cm-chips">{STARTERS.map(([label, text]) => <button key={label} type="button" onClick={() => start(text)}>{label}</button>)}</div>
          <textarea ref={input} aria-label="Feedback" rows={3} maxLength={1000} placeholder="Try it, then say one useful thing." value={body} onChange={(e) => setBody(e.target.value)} />
          {error && <p className="cm-error" role="alert">{error}</p>}
          <div className="cm-row">
            {sent && <span className="cm-ok" role="status"><Check size={14} /> Sent to the builder</span>}
            <button type="submit" className="cm-primary" disabled={busy || !body.trim()}>{busy && <Loader2 size={14} className="cm-spin" />} Send</button>
          </div>
        </form>
      )}
    </section>
  );
}
