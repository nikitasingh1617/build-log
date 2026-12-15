"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function OwnerBar({ id, authorId }: { id: string; authorId: string }) {
  const [owner, setOwner] = useState<boolean | null>(null);
  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setOwner(data.user?.id === authorId));
  }, [authorId]);
  if (owner === null) return null;
  return (
    <div className="pin-ownerbar">
      {owner ? <Link className="pin-back" href={`/project/${id}/edit`}>Edit project</Link>
        : <Link className="pin-back" href={`/messages?with=${authorId}`}>Message owner</Link>}
    </div>
  );
}
