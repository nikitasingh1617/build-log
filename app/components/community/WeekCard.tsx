"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ImagePlus, Loader2, LifeBuoy, PenLine } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shipWeek } from "./week";

export type Goal = { id: string; user_id: string; project_id: string | null; goal: string; post_id: string | null; shipped_at: string | null };
type Props = {
  db: SupabaseClient; uid: string | null; goal: Goal | null; projects: { id: string; title: string }[];
  last: { total: number; shipped: number } | null; onChange: () => Promise<void>; onPost: (kind: "progress" | "stuck") => void;
};
const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

export default function WeekCard({ db, uid, goal, projects, last, onChange, onPost }: Props) {
  const [text, setText] = useState("");
  const [project, setProject] = useState("");
  const [shipping, setShipping] = useState(false);
  const [story, setStory] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (projects[0]) setProject(projects[0].id); }, [projects]);
  const week = shipWeek();
  const today = 7 - week.daysLeft;

  async function finish(failed: { message: string } | null) {
    if (failed) setError(failed.message);
    else await onChange();
    setBusy(false);
    return !failed;
  }

  async function setGoal(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    const { error: failed } = await db.from("ship_goals").insert({ user_id: uid, project_id: project || null, goal: text.trim() });
    if (await finish(failed)) setText("");
  }

  async function changeGoal() {
    if (!goal) return;
    setBusy(true); setError("");
    const { error: failed } = await db.from("ship_goals").delete().eq("id", goal.id);
    if (await finish(failed)) setText(goal.goal);
  }

  async function ship(event: React.FormEvent) {
    event.preventDefault();
    if (!goal) return;
    setBusy(true); setError("");
    let path = "";
    if (image) {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(image.type) || image.size > 5 * 1024 * 1024) { setError("Choose a PNG, JPG, WebP or GIF under 5 MB."); return setBusy(false); }
      path = `${uid}/${crypto.randomUUID()}.${image.type.split("/")[1]}`;
      const { error: uploadError } = await db.storage.from("project-images").upload(path, image, { contentType: image.type });
      if (uploadError) { setError(`The screenshot could not be uploaded: ${uploadError.message}`); return setBusy(false); }
    }
    const { error: failed } = await db.rpc("ship_goal", { p_goal: goal.id, p_text: story.trim(), p_image: path ? db.storage.from("project-images").getPublicUrl(path).data.publicUrl : null });
    if (failed && path) await db.storage.from("project-images").remove([path]);
    if (await finish(failed)) setShipping(false);
  }

  return (
    <section className={`wk${goal?.shipped_at ? " done" : ""}`} aria-label="Your week">
      <div className="wk-top">
        <span className="wk-kicker">{goal?.shipped_at ? "Shipped this week" : goal ? "Your goal this week" : "Your week"}</span>
        <ol className="wk-days" aria-label={`${week.daysLeft} days left including today`}>
          {DAYS.map((d, i) => <li key={i} className={i < today ? "past" : i === today ? "today" : undefined}>{d}</li>)}
        </ol>
      </div>

      {!uid && (
        <>
          <h2>Pick one thing. Ship it by Sunday.</h2>
          <div className="wk-actions"><a className="wk-primary" href="/auth/login?next=/stream">Sign in to set your goal</a></div>
        </>
      )}

      {uid && !goal && (
        <form onSubmit={setGoal}>
          <h2>What will you ship by Sunday?</h2>
          <input aria-label="This week's goal" placeholder="e.g. Login page working on mobile" minLength={5} maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="wk-actions">
            {projects.length > 0 && <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}<option value="">No project</option></select>}
            <button type="submit" className="wk-primary" disabled={busy || text.trim().length < 5}>Commit to it</button>
          </div>
        </form>
      )}

      {goal && !goal.shipped_at && (
        <>
          <h2>{goal.goal}</h2>
          {!shipping ? (
            <div className="wk-actions">
              <button type="button" className="wk-link" disabled={busy} onClick={() => void changeGoal()}>Change goal</button>
              <button type="button" className="wk-ghost" onClick={() => onPost("progress")}><PenLine size={15} /> Post progress</button>
              <button type="button" className="wk-ghost" onClick={() => onPost("stuck")}><LifeBuoy size={15} /> I&apos;m stuck</button>
              <button type="button" className="wk-primary" onClick={() => { setStory(goal.goal); setShipping(true); }}><Check size={16} /> Mark shipped</button>
            </div>
          ) : (
            <form onSubmit={ship}>
              <textarea autoFocus aria-label="What shipped" rows={3} maxLength={1000} placeholder="What works now? Add a link to try it." value={story} onChange={(e) => setStory(e.target.value)} />
              <label className="wk-file"><ImagePlus size={15} /> {image ? image.name : "Add a screenshot"}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setImage(e.target.files?.[0] || null)} /></label>
              <div className="wk-actions">
                <button type="button" className="wk-ghost" onClick={() => setShipping(false)}>Cancel</button>
                <button type="submit" className="wk-primary" disabled={busy || !story.trim()}>{busy && <Loader2 size={15} className="cm-spin" />} Ship it</button>
              </div>
            </form>
          )}
        </>
      )}

      {goal?.shipped_at && (
        <>
          <h2><Check size={24} /> {goal.goal}</h2>
          {goal.post_id && <div className="wk-actions"><Link className="wk-ghost" href={`/stream?post=${goal.post_id}`}>See your post and replies</Link></div>}
        </>
      )}

      {error && <p className="cm-error" role="alert">{error}</p>}
      {last && <p className="wk-last">Last week the community shipped {last.shipped} of {last.total} goals.</p>}
    </section>
  );
}
