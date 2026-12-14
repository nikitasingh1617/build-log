"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function OwnerBar({ id, authorId }: { id: string; authorId: string }) {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setOwner(data.user?.id === authorId));
  }, [authorId]);
  return owner ? <div className="pin-ownerbar"><Link className="pin-back" href={`/project/${id}/edit`}>Edit project</Link></div> : null;
}
