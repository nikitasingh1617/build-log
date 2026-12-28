"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Person = { id: string; username: string; full_name: string | null };
type Edge = { follower: Person; following: Person };

export default function FollowPerson({ id, username }: { id: string; username: string }) {
  const [db] = useState(createClient);
  const [uid, setUid] = useState<string | null>(null);
  const [data, setData] = useState<{ followers: Person[]; following: Person[]; mine: boolean } | null>(null);
  const [open, setOpen] = useState<"followers" | "following" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const user = (await db.auth.getUser()).data.user;
    setUid(user?.id ?? null);
    const select = "follower:profiles!user_follows_follower_id_fkey(id, username, full_name), following:profiles!user_follows_following_id_fkey(id, username, full_name)";
    const [a, b] = await Promise.all([
      db.from("user_follows").select(select).eq("following_id", id).limit(500),
      db.from("user_follows").select(select).eq("follower_id", id).limit(500),
    ]);
    if (a.error || b.error) return; // hidden until the migration has run
    const followers = (a.data as unknown as Edge[]).map((e) => e.follower);
    setData({ followers, following: (b.data as unknown as Edge[]).map((e) => e.following), mine: followers.some((p) => p.id === user?.id) });
  }, [db, id]);
  useEffect(() => { setOpen(null); setData(null); void load(); }, [load]);

  async function toggle() {
    if (!uid) { window.location.href = `/auth/login?next=/profile/${encodeURIComponent(username)}`; return; }
    setBusy(true); setError("");
    const { error: failed } = data!.mine
      ? await db.from("user_follows").delete().eq("follower_id", uid).eq("following_id", id)
      : await db.from("user_follows").insert({ follower_id: uid, following_id: id });
    if (failed) setError("That didn’t work. Please try again.");
    await load();
    setBusy(false);
  }

  if (!data) return null;
  return (
    <div className="mt-3 w-full text-sm">
      <div className="flex flex-wrap items-center gap-4">
        {uid !== id && <button type="button" disabled={busy} aria-pressed={data.mine} onClick={() => void toggle()}
          className={`rounded-xl border px-5 py-2 font-bold disabled:opacity-50 ${data.mine ? "border-current" : "border-amber-500 bg-amber-500 text-black"}`}>{data.mine ? "Following" : "Follow"}</button>}
        {(["followers", "following"] as const).map((key) => <button key={key} type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}><b>{data[key].length}</b> {key}</button>)}
      </div>
      {error && <p role="alert" className="mt-2 text-red-400">{error}</p>}
      {open && <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
        {data[open].map((p) => <li key={p.id}><Link href={`/profile/${encodeURIComponent(p.username)}`} className="font-semibold hover:underline">{p.full_name || p.username}</Link> <span className="opacity-60">@{p.username}</span></li>)}
        {!data[open].length && <li className="opacity-60">Nobody yet.</li>}
      </ul>}
    </div>
  );
}
