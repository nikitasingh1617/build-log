"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Award = { id: number; kind: string; points: number; created_at: string };
const labels: Record<string, string> = {
  publish: "Published a project",
  upvote: "Received an upvote",
  merge: "Contribution merged",
  review: "Merged a contribution",
};

export default function XpPanel({ userId, own }: { userId: string; own: boolean }) {
  const [awards, setAwards] = useState<Award[]>([]);

  useEffect(() => {
    let active = true;
    void createClient()
      .from("xp_events")
      .select("id, kind, points, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (active) setAwards((data || []) as Award[]);
      });
    return () => { active = false; };
  }, [userId, own]);

  return (
    <section className="pin-panel" style={{ marginTop: 16 }}>
      <b>{own ? "Your recent XP" : "Recent XP"}</b>
      {awards.length > 0 ? (
        <>
          <ul style={{ margin: "8px 0 16px" }}>
            {awards.map((award) => (
              <li key={award.id}>
                +{award.points} XP · {labels[award.kind] || award.kind} · {new Date(award.created_at).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p style={{ margin: "8px 0 16px" }}>No XP awards yet.</p>
      )}
      <details>
        <summary>How to earn XP</summary>
        <ul style={{ listStyle: "disc", paddingLeft: 20, marginTop: 8 }}>
          <li>Publish a project: 20 XP (up to 3 a day, once per repository)</li>
          <li>Get an upvote from someone else: 5 XP</li>
          <li>Have a contribution merged: 50 XP (up to 3 a day per project)</li>
          <li>Merge someone&apos;s contribution to your project: 10 XP (up to 3 a day per project)</li>
        </ul>
      </details>
    </section>
  );
}
