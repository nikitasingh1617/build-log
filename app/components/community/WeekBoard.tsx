import Link from "next/link";
import { Check, LifeBuoy } from "lucide-react";
import { Avatar, type Person } from "./shared";
import type { Goal } from "./WeekCard";

export type Row = Goal & { author: Person; project: { title: string } | null };

export default function WeekBoard({ rows, stuck }: { rows: Row[] | null; stuck: Record<string, string> }) {
  if (!rows) return <div className="cm-skeleton" aria-hidden />;
  if (!rows.length) return <p className="cm-empty">No goals yet this week. Set yours above and others will see it here.</p>;
  const ordered = [...rows].sort((a, b) => Number(Boolean(a.shipped_at)) - Number(Boolean(b.shipped_at)) || Number(Boolean(stuck[b.user_id])) - Number(Boolean(stuck[a.user_id])));
  return (
    <ul className="hub-grid">
      {ordered.map((r) => {
        const blocked = !r.shipped_at && stuck[r.user_id];
        return (
          <li key={r.id} className={`hub-card${r.shipped_at ? " shipped" : blocked ? " blocked" : ""}`}>
            <div className="hub-who">
              <Avatar who={r.author} small />
              <Link href={`/profile/${encodeURIComponent(r.author?.username || "")}`}>{r.author?.full_name || r.author?.username}</Link>
              <span className="hub-status">{r.shipped_at ? <><Check size={12} /> Shipped</> : blocked ? <><LifeBuoy size={12} /> Stuck</> : "Building"}</span>
            </div>
            <p>{r.goal}</p>
            <div className="hub-foot">
              {r.project ? <Link href={`/project/${r.project_id}`}>{r.project.title}</Link> : <span />}
              {r.post_id && <Link className="hub-cta" href={`/stream?post=${r.post_id}`}>Cheer and give feedback →</Link>}
              {blocked && <Link className="hub-cta" href={`/stream?post=${blocked}`}>Help out →</Link>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
