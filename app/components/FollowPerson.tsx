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
  const [blocks, setBlocks] = useState<Person[] | null>(null); // my own block list
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const user = (await db.auth.getUser()).data.user;
    setUid(user?.id ?? null);
    if (user) {
      const { data: rows, error: off } = await db.from("user_blocks").select("person:profiles!user_blocks_blocked_id_fkey(id, username, full_name)");
      if (!off) setBlocks((rows as unknown as { person: Person }[]).map((r) => r.person));
    }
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

  async function setBlock(person: string, on: boolean) {
    if (on && !window.confirm("Block this person? You won’t see each other’s posts, and they can’t follow you, reply, message you or offer help.")) return;
    setBusy(true); setError("");
    const { error: failed } = on
      ? await db.from("user_blocks").insert({ blocker_id: uid, blocked_id: person })
      : await db.from("user_blocks").delete().eq("blocker_id", uid!).eq("blocked_id", person);
    if (failed) setError("That didn’t work. Please try again.");
    await load();
    setBusy(false);
  }

  if (!data) return null;
  const blocked = Boolean(blocks?.some((p) => p.id === id));
  return (
    <div className="mt-3 w-full text-sm">
      <div className="flex flex-wrap items-center gap-4">
        {uid !== id && !blocked && <button type="button" disabled={busy} aria-pressed={data.mine} onClick={() => void toggle()}
          className={`rounded-xl border px-5 py-2 font-bold disabled:opacity-50 ${data.mine ? "border-current" : "border-amber-500 bg-amber-500 text-black"}`}>{data.mine ? "Following" : "Follow"}</button>}
        {(["followers", "following"] as const).map((key) => <button key={key} type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}><b>{data[key].length}</b> {key}</button>)}
        {blocks && uid !== id && <button type="button" disabled={busy} onClick={() => void setBlock(id, !blocked)} className="opacity-70 underline">{blocked ? "Unblock" : "Block"}</button>}
      </div>
      {uid === id && blocks && blocks.length > 0 && <details className="mt-2"><summary>Blocked ({blocks.length})</summary>
        <ul className="mt-2 space-y-2">{blocks.map((p) => <li key={p.id}>@{p.username} <button type="button" disabled={busy} onClick={() => void setBlock(p.id, false)} className="ml-2 underline">Unblock</button></li>)}</ul>
      </details>}
      {error && <p role="alert" className="mt-2 text-red-400">{error}</p>}
      {open && <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
        {data[open].map((p) => <li key={p.id}><Link href={`/profile/${encodeURIComponent(p.username)}`} className="font-semibold hover:underline">{p.full_name || p.username}</Link> <span className="opacity-60">@{p.username}</span></li>)}
        {!data[open].length && <li className="opacity-60">Nobody yet.</li>}
      </ul>}
    </div>
  );
}
