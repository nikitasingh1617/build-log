import Link from "next/link";

export type Person = { username: string; full_name?: string | null; avatar_url?: string | null } | null;
export type Reply = { id: string; author_id: string; body: string; created_at: string; author: Person };
export type Post = {
  id: string; author_id: string; project_id: string | null; kind: string; body: string; solution_reply_id: string | null;
  image_url?: string | null; video_url?: string | null; created_at: string; author: Person; project: { title: string } | null;
  replies: Reply[]; reactions: { user_id: string }[];
};

export const KINDS: Record<string, { label: string; hint: string }> = {
  progress: { label: "Progress", hint: "What did you build today?" },
  shipped: { label: "Shipped", hint: "What just went live? Tell people what to try." },
  stuck: { label: "Stuck", hint: "What's blocking you? Include the error and what you tried." },
  feedback: { label: "Feedback wanted", hint: "What should people look at and judge?" },
  review: { label: "Feedback", hint: "" },
};

const person = "author:profiles!posts_author_id_fkey(username, full_name, avatar_url)";
export const SELECT = `*, ${person}, project:projects(title), replies:post_replies(id, author_id, body, created_at, author:profiles!post_replies_author_id_fkey(username, full_name, avatar_url)), reactions:post_reactions(user_id)`;

export function ago(value: string) {
  const s = Math.max(1, (Date.now() - new Date(value).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function Avatar({ who, small }: { who: Person; small?: boolean }) {
  const cls = `st-avatar${small ? " small" : ""}`;
  return who?.avatar_url ? <img className={cls} src={who.avatar_url} alt="" /> : <span className={cls} aria-hidden>{(who?.username || "?")[0].toUpperCase()}</span>;
}

export function Name({ who }: { who: Person }) {
  if (!who) return <b>Member</b>;
  return <Link className="st-name" href={`/profile/${encodeURIComponent(who.username)}`}><b>{who.full_name || who.username}</b></Link>;
}
