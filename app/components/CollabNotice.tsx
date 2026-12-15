"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function CollabNotice() {
  const [item, setItem] = useState<{ total: number; project: string } | null>(null);
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      // Row security already limits these to requests on this person's own projects.
      const [a, b] = await Promise.all([
        supabase.from("collab_requests").select("project_id", { count: "exact" }).eq("status", "pending").neq("requester_id", user.id).limit(1),
        supabase.from("change_requests").select("project_id", { count: "exact" }).eq("status", "open").neq("author_id", user.id).limit(1),
      ]);
      const total = (a.count || 0) + (b.count || 0);
      const project = a.data?.[0]?.project_id || b.data?.[0]?.project_id;
      if (total && project) setItem({ total, project });
    });
  }, []);
  if (!item) return null;
  return <Link href={`/project/${item.project}`} className="pin-notice" role="status"><b>{item.total}</b> to review</Link>;
}
