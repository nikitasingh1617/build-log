"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import WeeklyWrap from "./WeeklyWrap";
import { createClient } from "@/lib/supabase/client";

type Person = { username: string } | null;
type Reply = { id: string; author_id: string; body: string; created_at: string; author: Person };
type Post = { id: string; author_id: string; project_id: string | null; kind: string; body: string; solution_reply_id: string | null; image_url?: string | null; created_at: string; author: Person; project: { title: string } | null; replies: Reply[]; reactions: { user_id: string }[] };
type Card = { id: string; project_id: string; summary: string; created_at: string };

const KINDS: Record<string, string> = { progress: "Progress", shipped: "Shipped", stuck: "Stuck", feedback: "Feedback wanted", review: "Feedback" };
const PROMPTS = ["What did you ship this week?", "What are you stuck on?", "What did you learn while building?", "Which project needs a second pair of eyes?"];
const SELECT = "*, author:profiles!posts_author_id_fkey(username), project:projects(title), replies:post_replies(id, author_id, body, created_at, author:profiles!post_replies_author_id_fkey(username)), reactions:post_reactions(user_id)";
const when = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const who = (person: Person) => person ? <Link href={`/profile/${encodeURIComponent(person.username)}`}><b>@{person.username}</b></Link> : <b>member</b>;

export default function StreamFeed({ preview = false }: { preview?: boolean }) {
  const [supabase] = useState(createClient);
  const [uid, setUid] = useState<string | null>(null);
  const [tab, setTab] = useState("latest");
  const [posts, setPosts] = useState<Post[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [mine, setMine] = useState<{ id: string; title: string }[]>([]);
  const [draft, setDraft] = useState({ kind: "progress", project: "", body: "" });
  const [reply, setReply] = useState<Record<string, string>>({});
  const [limit, setLimit] = useState(preview ? 3 : 20);
  const [note, setNote] = useState("Loading…");
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<File | null>(null);

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (image && image.size > 5 * 1024 * 1024) return window.alert("Choose an image under 5 MB.");
    setBusy(true);
    let path = "";
    if (image) {
      path = `${uid}/${crypto.randomUUID()}.${image.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png"}`;
      const { error } = await supabase.storage.from("project-images").upload(path, image, { contentType: image.type });
      if (error) { setBusy(false); return window.alert(error.message); }
    }
    const { error } = await supabase.from("posts").insert({ author_id: uid, project_id: draft.project || null, kind: draft.kind, body: draft.body.trim(), ...(path && { image_url: supabase.storage.from("project-images").getPublicUrl(path).data.publicUrl }) });
    if (error) {
      if (path) await supabase.storage.from("project-images").remove([path]);
      window.alert(error.message);
    } else { setDraft({ ...draft, body: "" }); setImage(null); form.reset(); await load(); }
    setBusy(false);
  }

  const load = useCallback(async () => {
    const user = (await supabase.auth.getUser()).data.user;
    setUid(user?.id || null);
    let query = supabase.from("posts").select(SELECT).order("created_at", { ascending: false }).limit(limit);
    const only = preview ? null : new URLSearchParams(window.location.search).get("post");
    if (only) query = query.eq("id", only);
    if (tab === "help") query = query.in("kind", ["stuck", "feedback"]).is("solution_reply_id", null);
    if (tab === "following") {
      const { data } = user ? await supabase.from("project_follows").select("project_id").eq("user_id", user.id) : { data: [] };
      query = query.in("project_id", (data || []).map((f) => f.project_id));
    }
    const { data, error } = await query;
    if (error) return setNote("Build Stream isn't available yet. Please try again later.");
    setPosts(data as unknown as Post[]);
    setNote(data.length ? "" : tab === "following" ? "Follow a project to see its posts here." : "Nothing here yet. Be the first to post.");
    if (preview) return;
    const events = await supabase.from("activity_events").select("id, project_id, summary, created_at").or("event_type.eq.project_created,event_type.ilike.%merged%").order("created_at", { ascending: false }).limit(5);
    setCards(events.data || []);
    if (user) {
      const own = await supabase.from("projects").select("id, title").eq("author_id", user.id);
      const joined = await supabase.from("collab_requests").select("project:projects(id, title)").eq("requester_id", user.id).eq("status", "approved");
      setMine([...(own.data || []), ...((joined.data || []) as unknown as { project: { id: string; title: string } }[]).map((j) => j.project).filter(Boolean)]);
    }
  }, [supabase, tab, limit, preview]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const project = new URLSearchParams(window.location.search).get("project");
    if (project) setDraft((d) => ({ ...d, project }));
  }, []);

  async function run(action: PromiseLike<{ error: { message: string } | null }>, done?: () => void) {
    setBusy(true);
    const { error } = await action;
    if (error) window.alert(error.message);
    else { done?.(); await load(); }
    setBusy(false);
  }

  return (
    <div>
      {!preview && (
        <>
          {uid ? (
            <form className="pin-panel pin-form" onSubmit={publish}>
              <b>This week: {PROMPTS[Math.floor(Date.now() / 604800000) % PROMPTS.length]}</b>
              <textarea aria-label="Your post" rows={3} maxLength={1000} required value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select aria-label="Type" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>{Object.entries(KINDS).filter(([k]) => k !== "review").map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
                <select aria-label="Project" value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })}><option value="">No project</option>{mine.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
                <label>Screenshot <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => setImage(e.target.files?.[0] || null)} /></label>
                <button className="pin-primary" disabled={busy || !draft.body.trim()}>Post</button>
              </div>
            </form>
          ) : <p className="pin-state"><a href="/auth/login?next=/stream">Sign in</a> to post and reply.</p>}
          <div style={{ display: "flex", gap: 8, margin: "16px 0" }}>
            {[["latest", "Latest"], ["following", "Following"], ["help", "Help needed"]].map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} className={tab === key ? "pin-primary" : undefined} onClick={() => setTab(key)}>{label}</button>)}
          </div>
        </>
      )}
      {!preview && tab === "latest" && <WeeklyWrap />}
      {note && <p className="pin-state" role="status">{note}</p>}
      {posts.map((post) => {
        const liked = post.reactions.some((r) => r.user_id === uid);
        return (
          <article key={post.id} className="pin-panel" style={{ marginBottom: 12 }}>
            <p>{who(post.author)} · {KINDS[post.kind]}{post.solution_reply_id ? " · Solved ✓" : ""} · {when(post.created_at)}{post.project && <> · <Link href={`/project/${post.project_id}`}>{post.project.title}</Link></>}</p>
            <p style={{ whiteSpace: "pre-wrap", margin: "8px 0", overflowWrap: "anywhere" }}>{post.body}</p>
            {post.image_url && <img src={post.image_url} alt="Screenshot" loading="lazy" style={{ maxWidth: "100%", maxHeight: 360, borderRadius: 8, display: "block", marginBottom: 8 }} />}
            {preview ? <Link href={`/stream?post=${post.id}`}>{post.replies.length} replies →</Link> : (
              <>
                <button type="button" disabled={!uid || busy} aria-pressed={liked} onClick={() => void run(liked ? supabase.from("post_reactions").delete().eq("post_id", post.id).eq("user_id", uid!) : supabase.from("post_reactions").insert({ post_id: post.id, user_id: uid }))}>🔥 {post.reactions.length}</button>
                {post.author_id === uid && <button type="button" onClick={() => { if (window.confirm("Delete this post?")) { const file = post.image_url?.split("/project-images/")[1]; void run(supabase.from("posts").delete().eq("id", post.id), () => { if (file) void supabase.storage.from("project-images").remove([file]); }); } }}>Delete</button>}
                {[...post.replies].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => (
                  <div key={r.id} style={{ borderLeft: "2px solid currentColor", paddingLeft: 10, marginTop: 8 }}>
                    <p>{who(r.author)} · {when(r.created_at)}{post.solution_reply_id === r.id && <b> · Solution ✓</b>}</p>
                    <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.body}</p>
                    {post.kind === "stuck" && !post.solution_reply_id && post.author_id === uid && r.author_id !== uid && <button type="button" onClick={() => void run(supabase.rpc("mark_solution", { p_reply: r.id }))}>This solved it</button>}
                    {r.author_id === uid && <button type="button" onClick={() => void run(supabase.from("post_replies").delete().eq("id", r.id))}>Delete</button>}
                  </div>
                ))}
                {uid && <form style={{ display: "flex", gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); void run(supabase.from("post_replies").insert({ post_id: post.id, author_id: uid, body: (reply[post.id] || "").trim() }), () => setReply({ ...reply, [post.id]: "" })); }}>
                  <input aria-label="Reply" placeholder="Reply…" maxLength={1000} required style={{ flex: 1, minWidth: 0 }} value={reply[post.id] || ""} onChange={(e) => setReply({ ...reply, [post.id]: e.target.value })} />
                  <button disabled={busy}>Send</button>
                </form>}
              </>
            )}
          </article>
        );
      })}
      {!preview && posts.length >= limit && <button type="button" onClick={() => setLimit(limit + 20)}>Load more</button>}
      {cards.length > 0 && tab === "latest" && <section className="pin-panel"><b>Around the community</b>{cards.map((c) => <p key={c.id}><Link href={`/project/${c.project_id}`}>{c.summary}</Link> · {when(c.created_at)}</p>)}</section>}
    </div>
  );
}
