"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useConfirm } from "@/app/components/ConfirmProvider";

type Person = { id: string; username: string; full_name: string | null; avatar_url?: string | null };
type Edge = { follower: Person; following: Person };

export default function FollowPerson({ id, username }: { id: string; username: string }) {
  const { confirm } = useConfirm();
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
      const { data: rows, error: off } = await db.from("user_blocks").select("person:profiles!user_blocks_blocked_id_fkey(id, username, full_name, avatar_url)");
      if (!off) setBlocks((rows as unknown as { person: Person }[]).map((r) => r.person));
    }
    const select = "follower:profiles!user_follows_follower_id_fkey(id, username, full_name, avatar_url), following:profiles!user_follows_following_id_fkey(id, username, full_name, avatar_url)";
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
    if (on && !(await confirm("You won't see each other's posts, and they won't be able to follow you, reply, message you or offer help.", { title: "Block this person", confirmLabel: "Block account", destructive: true }))) return;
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
      <div className="flex flex-wrap items-center gap-2.5">
        {uid !== id && !blocked && <button type="button" disabled={busy} aria-pressed={data.mine} onClick={() => void toggle()}
          className={`rounded-xl border px-5 py-2 font-bold transition disabled:opacity-50 ${data.mine ? "border-[var(--dash-border)] bg-[var(--dash-panel-2)] text-[var(--dash-text)] hover:border-orange-400/50" : "border-orange-500 bg-orange-500 text-slate-950 hover:bg-orange-400"}`}>{busy ? "Please wait…" : data.mine ? "✓ Following" : "＋ Follow"}</button>}
        {(["followers", "following"] as const).map((key) => <button key={key} type="button" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}
          className={`rounded-xl border px-3.5 py-2 transition ${open === key ? "border-orange-400/40 bg-orange-500/10" : "border-[var(--dash-border)] bg-[var(--dash-panel)]"}`}>
          <b className="mr-1 tabular-nums">{data[key].length}</b><span className="capitalize opacity-75">{key}</span>
        </button>)}
        {blocks && uid !== id && <button type="button" disabled={busy} onClick={() => void setBlock(id, !blocked)} className="ml-1 rounded-lg px-2 py-2 text-xs opacity-60 hover:opacity-100">{blocked ? "Unblock" : "Block"}</button>}
      </div>
      {uid === id && blocks && blocks.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-xs opacity-70">Blocked accounts ({blocks.length})</summary>
        <ul className="mt-2 space-y-2">{blocks.map((p) => <li key={p.id} className="flex items-center justify-between rounded-lg border border-[var(--dash-border)] px-3 py-2"><span>@{p.username}</span><button type="button" disabled={busy} onClick={() => void setBlock(p.id, false)} className="text-xs text-orange-400">Unblock</button></li>)}</ul>
      </details>}
      {error && <p role="alert" className="mt-2 text-red-400">{error}</p>}
      {open && <div className="mt-3 overflow-hidden rounded-xl border border-[var(--dash-border)] bg-[var(--dash-panel)]">
        <div className="border-b border-[var(--dash-border)] px-3 py-2 text-[10px] font-bold uppercase tracking-wider opacity-60">{open}</div>
        <ul className="max-h-64 space-y-1 overflow-y-auto p-2">
          {data[open].map((p) => <li key={p.id}><Link href={`/profile/${encodeURIComponent(p.username)}`} className="flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-white/5">
            <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-orange-500 to-red-600 text-xs font-bold text-white">{p.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover"/> : (p.username[0] || "?").toUpperCase()}</span>
            <span className="min-w-0"><b className="block truncate text-xs">{p.full_name || p.username}</b><span className="block truncate text-[11px] opacity-55">@{p.username}</span></span>
          </Link></li>)}
          {!data[open].length && <li className="px-3 py-4 text-xs opacity-60">Nobody here yet. Be the first to connect.</li>}
        </ul>
      </div>}
    </div>
  );
}
