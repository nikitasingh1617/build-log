"use client";
import Link from "next/link";
import { useState } from "react";
import { Bookmark, Check, Flag, Flame, Link2, MessageSquare, Trash2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ago, Avatar, KINDS, Name, type Person, type Post } from "./shared";

type Props = {
  db: SupabaseClient; post: Post; uid: string | null; me: Person; open: boolean; following: boolean;
  onFollow: (projectId: string) => void; onFollowPerson?: (personId: string) => void; followingAuthor?: boolean; onChange: () => Promise<void>; onError: (message: string) => void;
  saved?: boolean; onSave?: (postId: string) => void;
};

export default function PostCard({ db, post, uid, me, open, following, onFollow, onFollowPerson, followingAuthor, onChange, onError, saved, onSave }: Props) {
  const [expanded, setExpanded] = useState(open);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [copied, setCopied] = useState(false);
  const [reporting, setReporting] = useState<"" | "open" | "sent">("");
  const [reason, setReason] = useState("");
  const liked = post.reactions.some((r) => r.user_id === uid);
  const replies = [...post.replies].sort((a, b) => (a.id === post.solution_reply_id ? -1 : b.id === post.solution_reply_id ? 1 : a.created_at.localeCompare(b.created_at)));

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    const { error } = await action;
    if (error) onError(error.message);
    else await onChange();
    setBusy(false);
    setConfirm("");
    return !error;
  }

  async function report(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await db.from("post_reports").insert({ user_id: uid, post_id: post.id, reason: reason.trim() });
    setBusy(false);
    // A second report of the same post is already on file.
    if (error && error.code !== "23505") return onError(error.message);
    setReporting("sent");
  }

  async function removePost() {
    const image = post.image_url?.split("/project-images/")[1];
    const video = post.video_url?.split("/post-videos/")[1];
    if (!await run(db.from("posts").delete().eq("id", post.id))) return;
    if (image) await db.storage.from("project-images").remove([image]);
    if (video) await db.storage.from("post-videos").remove([video]);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/stream?post=${post.id}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { onError("Could not copy the link."); }
  }

  const remove = (id: string, action: () => void, label: string) => confirm === id
    ? <span className="st-confirm">Delete? <button type="button" className="danger" disabled={busy} onClick={action}>Yes</button><button type="button" onClick={() => setConfirm("")}>No</button></span>
    : <button type="button" className="st-icon" aria-label={label} onClick={() => setConfirm(id)}><Trash2 size={14} /></button>;

  return (
    <article className={`st-card st-post ${post.kind}`}>
      <header>
        <Avatar who={post.author} />
        <div className="st-who">
          <Name who={post.author} />
          <span>@{post.author?.username} · {ago(post.created_at)}</span>
        </div>
        {uid && uid !== post.author_id && onFollowPerson && <button type="button" className="st-person-follow" aria-pressed={Boolean(followingAuthor)} onClick={() => onFollowPerson(post.author_id)}>{followingAuthor ? "Following" : "+ Follow"}</button>}
        {post.solution_reply_id && <span className="st-badge solved"><Check size={12} /> Solved</span>}
        <span className={`st-badge ${post.kind}`}>{KINDS[post.kind]?.label}</span>
      </header>
      {post.project && (
        <div className="st-project">
          <Link href={`/project/${post.project_id}`}>{post.project.title} →</Link>
          {uid && uid !== post.author_id && <button type="button" aria-pressed={following} onClick={() => onFollow(post.project_id!)}>{following ? "Following" : "Follow"}</button>}
        </div>
      )}
      <p className="st-body">{post.body}</p>
      {post.image_url && <a href={post.image_url} target="_blank" rel="noreferrer"><img className="st-shot" src={post.image_url} alt="Screenshot" loading="lazy" /></a>}
      {post.video_url && <video className="st-video" src={post.video_url} controls playsInline preload="metadata" />}
      <footer>
        <button type="button" className="st-action fire" aria-pressed={liked} aria-label="React with fire" disabled={!uid || busy} onClick={() => void run(liked ? db.from("post_reactions").delete().eq("post_id", post.id).eq("user_id", uid!) : db.from("post_reactions").insert({ post_id: post.id, user_id: uid }))}><Flame size={16} /> {post.reactions.length}</button>
        <button type="button" className="st-action" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><MessageSquare size={16} /> {replies.length} {replies.length === 1 ? "reply" : "replies"}</button>
        <button type="button" className="st-action" onClick={() => void copyLink()}><Link2 size={16} /> {copied ? "Copied" : "Share"}</button>
        <span className="st-spacer" />
        {uid && onSave && <button type="button" className="st-icon st-save" aria-pressed={Boolean(saved)} aria-label={saved ? "Remove from saved" : "Save post"} title={saved ? "Saved" : "Save"} onClick={() => onSave(post.id)}><Bookmark size={14} /></button>}
        {uid && uid !== post.author_id && (reporting === "sent" ? <span className="st-muted">Reported</span> : <button type="button" className="st-icon" aria-label="Report post" title="Report" aria-expanded={reporting === "open"} onClick={() => setReporting(reporting ? "" : "open")}><Flag size={14} /></button>)}
        {uid === post.author_id && remove(post.id, () => void removePost(), "Delete post")}
      </footer>
      {reporting === "open" && (
        <form className="st-report" onSubmit={report}>
          <input autoFocus aria-label="Why are you reporting this post?" placeholder="What is wrong with this post?" maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" className="st-primary" disabled={busy || !reason.trim()}>Send report</button>
        </form>
      )}
      {expanded && (
        <div className="st-thread">
          {replies.map((r) => {
            const solution = post.solution_reply_id === r.id;
            return (
              <div key={r.id} className={`st-reply${solution ? " solution" : ""}`}>
                <Avatar who={r.author} small />
                <div>
                  <p className="st-reply-head"><Name who={r.author} /> <span>{ago(r.created_at)}</span>{solution && <em><Check size={12} /> Solution</em>}</p>
                  <p className="st-body">{r.body}</p>
                  {post.kind === "stuck" && !post.solution_reply_id && uid === post.author_id && r.author_id !== uid && <button type="button" className="st-solve" disabled={busy} onClick={() => void run(db.rpc("mark_solution", { p_reply: r.id }))}><Check size={13} /> This solved it</button>}
                </div>
                {uid === r.author_id && remove(r.id, () => void run(db.from("post_replies").delete().eq("id", r.id)), "Delete reply")}
              </div>
            );
          })}
          {uid ? (
            <form onSubmit={async (e) => { e.preventDefault(); if (reply.trim() && await run(db.from("post_replies").insert({ post_id: post.id, author_id: uid, body: reply.trim() }))) setReply(""); }}>
              <Avatar who={me} small />
              <input aria-label="Write a reply" placeholder="Write a reply…" maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
              <button type="submit" className="st-primary" disabled={busy || !reply.trim()}>Reply</button>
            </form>
          ) : <p className="st-muted"><a href="/auth/login?next=/stream">Sign in</a> to reply.</p>}
        </div>
      )}
    </article>
  );
}
