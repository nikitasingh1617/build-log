// What "trending" means on Explore: real activity in the last 7 days, from people other than the owner.
export const WINDOW_DAYS = 7;
export const POINTS = { upvote: 5, update: 3, reply: 2 } as const;
/** Posting a lot cannot buy a ranking: at most this many updates count per project per week. */
export const UPDATE_CAP = 3;

type Vote = { project_id: string; user_id: string; created_at?: string | null };
type Post = { project_id: string | null; author_id: string; kind?: string; body?: string; created_at: string; replies?: { author_id: string; created_at: string }[] };
export type Heat = { score: number; upvotes: number; updates: number; replies: number };

export function heat(projects: { id: string; author_id: string; created_at?: string }[], votes: Vote[], posts: Post[], now = Date.now()) {
  const since = now - WINDOW_DAYS * 86400000;
  const recent = (date?: string | null) => !!date && Date.parse(date) > since;
  const owner = new Map(projects.map((p) => [p.id, p.author_id]));
  const out = new Map<string, Heat>(projects.map((p) => [p.id, { score: 0, upvotes: 0, updates: 0, replies: 0 }]));
  for (const v of votes) {
    const item = out.get(v.project_id);
    if (item && v.user_id !== owner.get(v.project_id) && recent(v.created_at)) item.upvotes++;
  }
  const born = new Map(projects.map((p) => [p.id, Date.parse(p.created_at || "")]));
  // Publishing a project posts "Launched …" by itself; that is not activity anyone earned.
  const launch = (p: Post) => p.kind === "shipped" && !!p.body?.startsWith("Launched ") && Math.abs(Date.parse(p.created_at) - born.get(p.project_id!)!) < 60000;
  const repliers = new Set<string>();
  for (const post of posts) {
    const item = post.project_id ? out.get(post.project_id) : undefined;
    if (!item) continue;
    if (recent(post.created_at) && !launch(post)) item.updates++;
    for (const r of post.replies || []) {
      // One reply counts per person per project, so a long back-and-forth is not inflated.
      const key = `${post.project_id}:${r.author_id}`;
      if (r.author_id !== owner.get(post.project_id!) && recent(r.created_at) && !repliers.has(key)) { repliers.add(key); item.replies++; }
    }
  }
  for (const item of out.values()) item.score = item.upvotes * POINTS.upvote + Math.min(item.updates, UPDATE_CAP) * POINTS.update + item.replies * POINTS.reply;
  return out;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export function why(item?: Heat) {
  if (!item?.score) return "";
  return [item.upvotes && plural(item.upvotes, "upvote", "upvotes"), item.updates && plural(item.updates, "update", "updates"), item.replies && plural(item.replies, "person replying", "people replying")].filter(Boolean).join(" · ");
}
