"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Award, ChevronDown, CircleHelp, GitMerge, Rocket, ThumbsUp, Trophy } from "lucide-react";

type AwardRow = { id: number; kind: string; points: number; created_at: string };

const awardMeta: Record<string, { label: string; icon: typeof Rocket; tone: string }> = {
  publish: { label: "Project published", icon: Rocket, tone: "publish" },
  upvote: { label: "Received an upvote", icon: ThumbsUp, tone: "upvote" },
  merge: { label: "Contribution merged", icon: GitMerge, tone: "merge" },
  review: { label: "Merged a contribution", icon: Award, tone: "review" },
  solution: { label: "Solved someone\'s problem", icon: Award, tone: "review" },
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

export default function XpPanel({ userId, own }: { userId: string; own: boolean }) {
  const [awards, setAwards] = useState<AwardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void createClient()
      .from("xp_events")
      .select("id, kind, points, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (active) {
          setAwards((data || []) as AwardRow[]);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [userId]);

  const recentTotal = awards.reduce((sum, item) => sum + item.points, 0);

  return (
    <section className="pin-panel pin-xp-panel" aria-labelledby="xp-activity-title">
      <div className="pin-xp-heading">
        <div className="pin-xp-heading-copy">
          <span className="pin-xp-eyebrow"><Trophy size={14} /> BUILDER REWARDS</span>
          <h2 id="xp-activity-title">{own ? "Your XP activity" : "XP activity"}</h2>
          <p>A record of the points earned through building and contributing.</p>
        </div>
        <div className="pin-xp-recent-total">
          <strong>+{recentTotal.toLocaleString()}</strong>
          <span>XP in recent awards</span>
        </div>
      </div>

      <div className="pin-xp-table-wrap">
        <table className="pin-xp-table">
          <thead>
            <tr>
              <th scope="col">ACTIVITY</th>
              <th scope="col">DATE</th>
              <th scope="col" className="pin-xp-points-heading">XP EARNED</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={3} className="pin-xp-empty">Loading XP activity…</td></tr>
            ) : awards.length ? awards.map((item) => {
              const meta = awardMeta[item.kind] || { label: item.kind, icon: CircleHelp, tone: "other" };
              const Icon = meta.icon;
              return (
                <tr key={item.id}>
                  <td>
                    <span className="pin-xp-activity">
                      <span className={`pin-xp-icon is-${meta.tone}`}><Icon size={16} /></span>
                      <span className="pin-xp-activity-label">{meta.label}</span>
                    </span>
                  </td>
                  <td><time className="pin-xp-date" dateTime={item.created_at}>{formatDate(item.created_at)}</time></td>
                  <td className="pin-xp-points-cell"><span className="pin-xp-points">+{item.points} XP</span></td>
                </tr>
              );
            }) : (
              <tr><td colSpan={3} className="pin-xp-empty">No XP awards yet. Your achievements will appear here.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <details className="pin-xp-rules">
        <summary><span><CircleHelp size={16} /> How to earn XP</span><ChevronDown size={16} className="pin-xp-rules-chevron" /></summary>
        <div className="pin-xp-rules-grid">
          <div><span className="pin-xp-rule-value">+20 XP</span><p>Publish a project <small>Up to 3 per day, once per repository</small></p></div>
          <div><span className="pin-xp-rule-value">+5 XP</span><p>Receive an upvote <small>Self-upvotes don&apos;t count</small></p></div>
          <div><span className="pin-xp-rule-value">+50 XP</span><p>Get a contribution merged <small>Up to 3 per day per project</small></p></div>
          <div><span className="pin-xp-rule-value">+10 XP</span><p>Merge a contribution <small>Up to 3 per day per project</small></p></div>
        </div>
      </details>
    </section>
  );
}
