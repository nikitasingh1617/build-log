import type { SupabaseClient } from "@supabase/supabase-js";
import { shipWeek } from "../components/community/week";

export type Person = { id: string; username: string; full_name: string | null; avatar_url: string | null; bio: string | null; rep_points: number | null };
export type Project = {
  id: string; author_id: string; title: string; tagline: string | null; description: string | null;
  github_repo_url: string | null; live_demo_url: string | null; thumbnail_url: string | null; tags: string[] | null;
  collab_status: string | null; created_at: string; github_language: string | null; sharing_mode: string | null;
};
export type Task = { id: string; project_id: string; title: string; beginner: boolean; created_at: string };
export type Post = { id: string; author_id: string; project_id: string | null; kind: string; body: string; created_at: string; replies?: { author_id: string; created_at: string }[] };
export type Goal = { id: string; user_id: string; project_id: string | null; goal: string; shipped_at: string | null };
export type Vote = { project_id: string; user_id: string; created_at?: string | null };
export type Follow = { follower_id: string; following_id: string };

export type Data = {
  userId: string | null;
  projects: Project[]; people: Person[]; votes: Vote[];
  tasks: Task[]; posts: Post[]; goals: Goal[]; follows: Follow[];
  /** Projects the signed-in person follows. */
  saved: string[];
  /** Sections that could not be read, so they say so instead of looking empty. */
  failed: Set<string>;
};

type Result<T> = { data: T[] | null; error: { message: string } | null };

/** Supabase returns at most 1,000 rows a time, so long tables are read in pages. */
async function all<T>(page: (from: number, to: number) => PromiseLike<Result<T>>): Promise<Result<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error || !data) return { data: null, error };
    rows.push(...data);
    if (data.length < 1000) return { data: rows, error: null };
  }
}

export async function loadExplore(db: SupabaseClient): Promise<Data> {
  const user = db.auth.getUser();
  const [auth, projects, people, votes, tasks, posts, goals, follows, saved] = await Promise.all([
    user,
    all<Project>((a, b) => db.from("projects").select("id, author_id, title, tagline, description, github_repo_url, live_demo_url, thumbnail_url, tags, collab_status, created_at, github_language, sharing_mode").order("created_at", { ascending: false }).range(a, b)),
    all<Person>((a, b) => db.from("profiles").select("id, username, full_name, avatar_url, bio, rep_points").order("username").range(a, b)),
    all<Vote>((a, b) => db.from("project_upvotes").select("*").range(a, b)),
    db.from("help_tasks").select("id, project_id, title, beginner, created_at").eq("status", "open").is("helper_id", null).order("created_at", { ascending: false }).limit(200),
    db.from("posts").select("id, author_id, project_id, kind, body, created_at, replies:post_replies(author_id, created_at)").order("created_at", { ascending: false }).limit(500),
    db.from("ship_goals").select("id, user_id, project_id, goal, shipped_at").eq("week", shipWeek().start).order("created_at", { ascending: false }).limit(6),
    all<Follow>((a, b) => db.from("user_follows").select("follower_id, following_id").range(a, b)),
    user.then(async ({ data }): Promise<{ data: { project_id: string }[] | null; error: unknown }> => data.user ? await db.from("project_follows").select("project_id").eq("user_id", data.user.id) : { data: [], error: null }),
  ]);
  const essential = projects.error || people.error;
  if (essential) throw new Error(essential.message);
  const failed = new Set<string>();
  const rows = <T,>(name: string, result: { data: unknown; error: unknown }) => {
    if (result.error) failed.add(name);
    return (result.data || []) as T[];
  };
  // Explore is for finding other people: your own projects, posts and goals live on your dashboard.
  const me = auth.data.user?.id || null;
  return {
    userId: me,
    projects: (projects.data || []).filter((p) => p.author_id !== me), people: (people.data || []).filter((p) => p.id !== me),
    votes: rows<Vote>("votes", votes), tasks: rows<Task>("tasks", tasks), posts: rows<Post>("posts", posts).filter((p) => p.author_id !== me),
    goals: rows<Goal>("goals", goals).filter((g) => g.user_id !== me), follows: rows<Follow>("follows", follows), saved: rows<{ project_id: string }>("saved", saved).map((f) => f.project_id), failed,
  };
}
