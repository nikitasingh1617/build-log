"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Composer from "./Composer";
import PostCard from "./PostCard";
import StreamRail from "./StreamRail";
import { ago, Avatar, KINDS, SELECT, type Person, type Post } from "./shared";
import "./stream.css";

const TABS = [["latest", "Latest"], ["following", "Following"], ["help", "Needs help"]];

export default function StreamFeed({ preview = false }: { preview?: boolean }) {
  const [db] = useState(createClient);
  const [uid, setUid] = useState<string | null>(null);
  const [me, setMe] = useState<Person>(null);
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  const [follows, setFollows] = useState<string[]>([]);
  const [tab, setTab] = useState("latest");
  const [only, setOnly] = useState<string | null | undefined>(undefined);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [limit, setLimit] = useState(preview ? 3 : 15);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => { setOnly(preview ? null : new URLSearchParams(window.location.search).get("post")); }, [preview]);

  useEffect(() => {
    void (async () => {
      const user = (await db.auth.getUser()).data.user;
      if (!user) return;
      setUid(user.id);
      const [profile, own, joined, followed] = await Promise.all([
        db.from("profiles").select("username, full_name, avatar_url").eq("id", user.id).maybeSingle(),
        db.from("projects").select("id, title").eq("author_id", user.id),
        db.from("collab_requests").select("project:projects(id, title)").eq("requester_id", user.id).eq("status", "approved"),
        db.from("project_follows").select("project_id").eq("user_id", user.id),
      ]);
      setMe(profile.data);
      setProjects([...(own.data || []), ...((joined.data || []) as unknown as { project: { id: string; title: string } | null }[]).flatMap((j) => j.project || [])]);
      setFollows((followed.data || []).map((f) => f.project_id));
    })();
  }, [db]);

  const load = useCallback(async () => {
    if (only === undefined) return;
    const current = ++request.current;
    let query = db.from("posts").select(SELECT).order("created_at", { ascending: false }).limit(limit);
    if (only) query = query.eq("id", only);
    else if (tab === "help") query = query.in("kind", ["stuck", "feedback"]).is("solution_reply_id", null);
    else if (tab === "following") query = query.in("project_id", follows);
    const { data, error: loadError } = await query;
    if (current !== request.current) return;
    setFailed(Boolean(loadError));
    if (!loadError) setPosts(data as unknown as Post[]);
  }, [db, only, tab, limit, follows]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(""), 6000);
    return () => window.clearTimeout(timer);
  }, [error]);

  async function toggleFollow(projectId: string) {
    const on = follows.includes(projectId);
    const { error: followError } = on
      ? await db.from("project_follows").delete().eq("project_id", projectId).eq("user_id", uid!)
      : await db.from("project_follows").insert({ project_id: projectId, user_id: uid });
    if (followError) return setError(followError.message);
    setFollows(on ? follows.filter((id) => id !== projectId) : [...follows, projectId]);
  }

  if (preview) {
    return (
      <div className="st-mini">
        {posts?.map((p) => <Link key={p.id} className="st-card" href={`/stream?post=${p.id}`}><Avatar who={p.author} small /><span><b>{p.author?.username}</b> · {KINDS[p.kind]?.label} · {ago(p.created_at)}<br />{p.body.length > 90 ? `${p.body.slice(0, 90).trimEnd()}…` : p.body}</span></Link>)}
        {posts?.length === 0 && <p className="st-muted">No posts yet.</p>}
      </div>
    );
  }

  const empty: Record<string, string> = { latest: "No posts yet. Start the stream with what you're building.", following: "Follow a project from any post to see its updates here.", help: "Nobody is stuck right now." };
  return (
    <div className="st-layout">
      <div className="st-main">
        {only ? <button type="button" className="st-ghost" onClick={() => { window.history.replaceState(null, "", "/stream"); setPosts(null); setOnly(null); }}>← All posts</button> : (
          <>
            {uid ? <Composer db={db} uid={uid} me={me} projects={projects} onPosted={async () => { setTab("latest"); await load(); }} onError={setError} />
              : <div className="st-card st-signin"><p>Sign in to share progress and help others.</p><a className="st-primary" href="/auth/login?next=/stream">Sign in</a></div>}
            <nav className="st-tabs" aria-label="Filter posts">{TABS.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => { if (tab !== key) { setPosts(null); setTab(key); } }}>{label}</button>)}</nav>
          </>
        )}
        {failed && <div className="st-card st-empty"><p>The stream could not load.</p><button type="button" className="st-primary" onClick={() => void load()}>Try again</button></div>}
        {!failed && !posts && [1, 2, 3].map((n) => <div key={n} className="st-card st-skeleton" aria-hidden />)}
        {!failed && posts?.length === 0 && <div className="st-card st-empty"><p>{only ? "This post was deleted." : empty[tab]}</p></div>}
        {!failed && posts?.map((post) => <PostCard key={post.id} db={db} post={post} uid={uid} me={me} open={post.id === only} following={Boolean(post.project_id && follows.includes(post.project_id))} onFollow={(id) => void toggleFollow(id)} onChange={load} onError={setError} />)}
        {!failed && !only && posts && posts.length >= limit && <button type="button" className="st-ghost st-more" onClick={() => setLimit(limit + 15)}>Load older posts</button>}
      </div>
      <StreamRail db={db} />
      {error && <div className="st-toast" role="alert">{error}<button type="button" aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}
    </div>
  );
}
