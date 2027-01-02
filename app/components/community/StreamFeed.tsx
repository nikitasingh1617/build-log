"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import Composer from "./Composer";
import PostCard from "./PostCard";
import { SELECT, type Person, type Post } from "./shared";
import "./stream.css";

export type Preset = { kind: string; project: string; nonce: number };

export type Tab = "latest" | "following" | "saved";
type Props = { preset: Preset | null; onChange: () => Promise<void>; tab: Tab; kind: string; onKind: (kind: string) => void; rail: React.ReactNode; onPosted: () => void };
const FILTERS = [["", "All"], ["progress", "Progress"], ["shipped", "Shipped"], ["stuck", "Stuck"], ["feedback", "Feedback"]];

export default function StreamFeed({ preset, onChange, tab, kind, onKind, rail, onPosted }: Props) {
  const [db] = useState(createClient);
  const [uid, setUid] = useState<string | null>(null);
  const [me, setMe] = useState<Person>(null);
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  const [follows, setFollows] = useState<string[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [suggestedPeople, setSuggestedPeople] = useState<{ id: string; username: string; full_name: string | null; avatar_url: string | null }[]>([]);
  const [sort, setSort] = useState("new");
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [only, setOnly] = useState<string | null | undefined>(undefined);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [limit, setLimit] = useState(15);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);

  useEffect(() => { setOnly(new URLSearchParams(window.location.search).get("post")); }, []);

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
      void db.from("saved_posts").select("post_id").eq("user_id", user.id).then(({ data }) => setSaved((data || []).map((r) => r.post_id)));
      setMe(profile.data);
      setProjects([...(own.data || []), ...((joined.data || []) as unknown as { project: { id: string; title: string } | null }[]).flatMap((j) => j.project || [])]);
      setFollows((followed.data || []).map((f) => f.project_id));
      const [{ data: persons }, { data: builders }] = await Promise.all([
        db.from("user_follows").select("following_id").eq("follower_id", user.id),
        db.from("profiles").select("id, username, full_name, avatar_url").neq("id", user.id).order("created_at", { ascending: false }).limit(12),
      ]);
      const ids = (persons || []).map((f) => f.following_id);
      setPeople(ids);
      setSuggestedPeople((builders || []).filter((p) => !ids.includes(p.id)).slice(0, 5));
    })();
  }, [db]);

  const load = useCallback(async () => {
    if (only === undefined) return;
    const current = ++request.current;
    // "Top" ranks the latest 100 by reactions and replies.
    let query = db.from("posts").select(SELECT).order("created_at", { ascending: false }).limit(sort === "top" ? 100 : limit);
    if (only) query = query.eq("id", only);
    else {
      if (kind) query = query.eq("kind", kind);
      if (search) query = query.ilike("body", `%${search.replace(/[\\%_]/g, "\\$&")}%`);
      if (tab === "following") {
        const any = [follows.length && `project_id.in.(${follows.join(",")})`, people.length && `author_id.in.(${people.join(",")})`].filter(Boolean).join(",");
        query = any ? query.or(any) : query.in("project_id", []);
      }
      if (tab === "saved") query = query.in("id", saved);
    }
    const { data, error: loadError } = await query;
    if (current !== request.current) return;
    setFailed(Boolean(loadError));
    if (loadError) return;
    const rows = data as unknown as Post[];
    const weight = (p: Post) => p.reactions.length + p.replies.length;
    setPosts(sort === "top" ? [...rows].sort((a, b) => weight(b) - weight(a)).slice(0, limit) : rows);
  }, [db, only, tab, kind, sort, search, limit, follows, people, saved]);
  useEffect(() => { const timer = window.setTimeout(() => setSearch(term.trim()), 300); return () => window.clearTimeout(timer); }, [term]);
  useEffect(() => { setPosts(null); }, [tab, kind, sort, search]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(""), 6000);
    return () => window.clearTimeout(timer);
  }, [error]);

  async function togglePerson(personId: string) {
    if (!uid) return;
    const on = people.includes(personId);
    const { error: followError } = on
      ? await db.from("user_follows").delete().eq("follower_id", uid).eq("following_id", personId)
      : await db.from("user_follows").insert({ follower_id: uid, following_id: personId });
    if (followError) return setError(followError.message);
    setPeople((current) => on ? current.filter((id) => id !== personId) : [...current, personId]);
    setSuggestedPeople((current) => on ? current : current.filter((person) => person.id !== personId));
  }

  async function toggleSave(postId: string) {
    const on = saved.includes(postId);
    const { error: saveError } = on
      ? await db.from("saved_posts").delete().eq("post_id", postId).eq("user_id", uid!)
      : await db.from("saved_posts").insert({ post_id: postId, user_id: uid });
    if (saveError) return setError(saveError.message);
    setSaved(on ? saved.filter((id) => id !== postId) : [...saved, postId]);
  }

  async function toggleFollow(projectId: string) {
    const on = follows.includes(projectId);
    const { error: followError } = on
      ? await db.from("project_follows").delete().eq("project_id", projectId).eq("user_id", uid!)
      : await db.from("project_follows").insert({ project_id: projectId, user_id: uid });
    if (followError) return setError(followError.message);
    setFollows(on ? follows.filter((id) => id !== projectId) : [...follows, projectId]);
  }

  const empty: Record<string, string> = { latest: "No community posts yet. Start the stream with what you're building.", following: "Follow people or projects to see their updates here.", saved: "Nothing saved yet. Tap the bookmark on a post to keep it." };
  return (
    <div className="st-layout">
      <div className="st-main">
        {only ? <button type="button" className="st-ghost" onClick={() => { window.history.replaceState(null, "", "/stream"); setPosts(null); setOnly(null); }}>← All posts</button> : (
          <>
            {uid ? <Composer db={db} uid={uid} me={me} projects={projects} preset={preset} onPosted={async () => { onPosted(); await Promise.all([load(), onChange()]); }} onError={setError} />
              : <div className="st-card st-signin"><p>Sign in to share progress and help others.</p><a className="st-primary" href="/auth/login?next=/stream">Sign in</a></div>}
            <div className="st-toolbar">
              <div className="st-filters" role="group" aria-label="Filter by type">{FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => onKind(key)}>{label}</button>)}</div>
              <div className="st-tools">
                <label className="st-search"><Search size={14} /><input aria-label="Search posts" placeholder="Search posts" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
                <select aria-label="Sort posts" value={sort} onChange={(e) => setSort(e.target.value)}><option value="new">Newest</option><option value="top">Top</option></select>
              </div>
            </div>
          </>
        )}
        {failed && <div className="st-card st-empty"><p>The stream could not load.</p><button type="button" className="st-primary" onClick={() => void load()}>Try again</button></div>}
        {!failed && !posts && [1, 2, 3].map((n) => <div key={n} className="st-card st-skeleton" aria-hidden />)}
        {!failed && posts?.length === 0 && <div className="st-card st-empty"><p>{only ? "This post was deleted." : search || kind ? "No posts match these filters." : empty[tab]}</p></div>}
        {!failed && posts?.map((post) => <PostCard key={post.id} db={db} post={post} uid={uid} me={me} open={post.id === only} following={Boolean(post.project_id && follows.includes(post.project_id))} followingAuthor={people.includes(post.author_id)} onFollow={(id) => void toggleFollow(id)} onFollowPerson={(id) => void togglePerson(id)} onChange={async () => { await Promise.all([load(), onChange()]); }} onError={setError} saved={saved.includes(post.id)} onSave={(id) => void toggleSave(id)} />)}
        {!failed && !only && posts && posts.length >= limit && <button type="button" className="st-ghost st-more" onClick={() => setLimit(limit + 15)}>Load older posts</button>}
      </div>
      <aside className="st-rail">
        {rail}
        <section className="st-card st-rail-card">
          <div className="st-rail-kicker">Your network</div>
          <h3>Build your circle</h3>
          <p>Follow builders to keep their progress close.</p>
          {uid ? suggestedPeople.length ? <div className="st-people-list">{suggestedPeople.map((person) => <div className="st-person" key={person.id}>
            <a href={`/profile/${encodeURIComponent(person.username)}`} className="st-mini-avatar">{person.avatar_url ? <img src={person.avatar_url} alt="" /> : (person.username[0] || "?").toUpperCase()}</a>
            <div className="st-mini-who"><a href={`/profile/${encodeURIComponent(person.username)}`}>{person.full_name || person.username}</a><span>@{person.username}</span></div>
            <button type="button" onClick={() => void togglePerson(person.id)}>Follow</button>
          </div>)}</div> : <p className="st-rail-note">You’re following the builders we can suggest right now.</p> : <a className="st-rail-link" href="/auth/login?next=/stream">Sign in to follow builders →</a>}
          <div className="st-rail-stats"><span><b>{people.length}</b> people</span><span><b>{follows.length}</b> projects</span></div>
        </section>
      </aside>
      {error && <div className="st-toast" role="alert">{error}<button type="button" aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}
    </div>
  );
}
