"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function OwnerBar({ id, authorId }: { id: string; authorId: string }) {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [uid, setUid] = useState<string>();
  const [following, setFollowing] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const db = createClient();
    void db.auth.getUser().then(async ({ data }) => {
      setOwner(data.user?.id === authorId);
      if (!data.user) return;
      setUid(data.user.id);
      const { data: row } = await db.from("project_follows").select("project_id").eq("project_id", id).eq("user_id", data.user.id).maybeSingle();
      setFollowing(Boolean(row));
    });
  }, [id, authorId]);
  async function follow() {
    const db = createClient();
    const { error } = following
      ? await db.from("project_follows").delete().eq("project_id", id).eq("user_id", uid!)
      : await db.from("project_follows").insert({ project_id: id, user_id: uid });
    setFailed(Boolean(error));
    if (!error) setFollowing(!following);
  }
  if (owner === null) return null;
  return (
    <div className="pin-ownerbar">
      {owner ? <Link className="pin-back" href={`/project/${id}/edit`}>Edit project</Link>
        : <>
        {uid && <button type="button" className="pin-back" aria-pressed={following} onClick={() => void follow()}>{failed ? "Try again" : following ? "Following" : "Follow"}</button>}
        <Link className="pin-back" href={`/messages?with=${authorId}`}>Message owner</Link>
      </>}
    </div>
  );
}
