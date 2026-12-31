"use client";
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useConfirm } from "@/app/components/ConfirmProvider";

type Person = { id: string; username: string; full_name: string | null };
export type ChatState = Record<string, { cleared_at: string | null; hidden: boolean; muted?: boolean }>;

export function useChatState(supabase: SupabaseClient, userId?: string, activeId?: string, version = 0) {
  const [state, setState] = useState<ChatState>({});
  useEffect(() => {
    if (!userId) return;
    supabase.from("conversation_reads").select("conversation_id, cleared_at, hidden, muted").eq("user_id", userId).then(({ data }) => {
      setState(Object.fromEntries((data || []).map((r) => [r.conversation_id, r])));
    });
  }, [supabase, userId, activeId, version]);
  return state;
}

export function ChatMenu({ supabase, chat, userId, people, onDone }: {
  supabase: SupabaseClient; chat: { id: string; type: string; name?: string | null }; userId: string; people: Person[];
  onDone: (close: boolean) => void;
}) {
  const { confirm } = useConfirm();
  const group = chat.type === "group";
  const [members, setMembers] = useState<{ user_id: string; role?: string }[]>([]);
  const [onlyAdmins, setOnlyAdmins] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [name, setName] = useState(chat.name || "");
  const [error, setError] = useState("");
  const other = members.find((m) => m.user_id !== userId)?.user_id;
  const admin = members.some((m) => m.user_id === userId && m.role === "admin");
  const label = (id: string) => { const p = people.find((x) => x.id === id); return p?.full_name || p?.username || "Member"; };

  const load = useCallback(async () => {
    const [m, c, b, readState] = await Promise.all([
      supabase.from("conversation_members").select("*").eq("conversation_id", chat.id),
      supabase.from("conversations").select("*").eq("id", chat.id).maybeSingle(),
      supabase.from("blocks").select("blocked_id").eq("blocker_id", userId),
      supabase.from("conversation_reads").select("muted").eq("user_id", userId).eq("conversation_id", chat.id).maybeSingle(),
    ]);
    const rows = (m.data || []) as { user_id: string; role?: string }[];
    const otherId = rows.find((member) => member.user_id !== userId)?.user_id;
    const callMuteState = otherId
      ? await supabase.from("phoenix_muted_callers").select("muted_user_id").eq("user_id", userId).eq("muted_user_id", otherId).maybeSingle()
      : { data: null, error: null };
    setMuted(Boolean(readState.data?.muted));
    setCallMuted(Boolean(callMuteState.data));
    setMembers(rows);
    setOnlyAdmins(Boolean(c.data?.only_admins));
    setBlocked((b.data || []).some((x) => rows.some((r) => r.user_id === x.blocked_id)));
  }, [supabase, chat.id, userId]);

  async function run(request: PromiseLike<{ error: { message: string } | null }>, close = false) {
    setError("");
    const { error } = await request;
    if (error) return setError(error.message);
    if (!close) await load();
    onDone(close);
  }
  const act = (action: string, target?: string, value?: string, close = false) =>
    run(supabase.rpc("group_action", { c: chat.id, action, target: target ?? null, value: value ?? null }), close);
  const forMe = async (hidden: boolean) => {
    const accepted = await confirm(hidden ? "Delete this chat from your list? Other members will keep their copies." : "Clear this chat's history for you?", { title: hidden ? "Delete conversation" : "Clear conversation", confirmLabel: hidden ? "Delete chat" : "Clear history", destructive: true });
    if (!accepted) return;
    const now = new Date().toISOString();
    void run(supabase.from("conversation_reads").upsert({ user_id: userId, conversation_id: chat.id, cleared_at: now, last_read_at: now, hidden }), hidden);
  };

  return (
    <details className="pin-menu" onToggle={(e) => { if (e.currentTarget.open) void load(); }}>
      <summary>Options</summary>
      <div>
        {error && <p role="alert">{error}</p>}
        {group && <>
          {admin && <>
            <span><input aria-label="Group name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /><button type="button" onClick={() => act("rename", undefined, name)}>Rename</button></span>
            <label><input type="checkbox" checked={onlyAdmins} onChange={() => act("only_admins", undefined, String(!onlyAdmins))} /> Only admins can send messages</label>
            <select aria-label="Add member" value="" onChange={(e) => act("add", e.target.value)}>
              <option value="">Add a memberâ€¦</option>
              {people.filter((p) => !members.some((m) => m.user_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.full_name || p.username}</option>)}
            </select>
          </>}
          <h3>{members.length} members</h3>
          {members.map((m) => (
            <span key={m.user_id}>
              <b>{m.user_id === userId ? "You" : label(m.user_id)}{m.role === "admin" && <small> Admin</small>}</b>
              {admin && m.user_id !== userId && <>
                <button type="button" onClick={() => act(m.role === "admin" ? "demote" : "promote", m.user_id)}>{m.role === "admin" ? "Dismiss admin" : "Make admin"}</button>
                <button type="button" onClick={() => void confirm(`Remove ${label(m.user_id)} from this group?`, { title: "Remove member", confirmLabel: "Remove", destructive: true }).then((ok) => { if (ok) void act("remove", m.user_id); })}>Remove</button>
              </>}
            </span>
          ))}
        </>}
        {chat.type === "direct" && other && (
          <button type="button" onClick={() => run(blocked
            ? supabase.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", other)
            : supabase.from("blocks").insert({ blocker_id: userId, blocked_id: other }))}>{blocked ? "Unblock" : "Block"} {label(other)}</button>
        )}
        {chat.type === "direct" && other && (
          <button type="button" onClick={async () => {
            const result = callMuted
              ? await supabase.from("phoenix_muted_callers").delete().eq("user_id", userId).eq("muted_user_id", other)
              : await supabase.from("phoenix_muted_callers").insert({ user_id: userId, muted_user_id: other });
            if (!result.error) setCallMuted((value) => !value);
          }}>{callMuted ? `Unmute calls from ${label(other)}` : `Mute calls from ${label(other)}`}</button>
        )}
        <button type="button" onClick={() => run(supabase.from("conversation_reads").upsert({ user_id: userId, conversation_id: chat.id, muted: !muted }, { onConflict: "user_id,conversation_id" }).select().single().then(({ error }) => {
          if (!error) setMuted((value) => !value);
          return { error };
        }))}>{muted ? "Unmute notifications" : "Mute notifications"}</button>
        <button type="button" onClick={() => forMe(false)}>Clear chat</button>
        {chat.type !== "project" && <button type="button" className="danger" onClick={() => forMe(true)}>Delete chat</button>}
        {group && <button type="button" className="danger" onClick={() => void confirm("You will stop receiving messages from this group unless someone adds you again.", { title: "Leave group", confirmLabel: "Leave group", destructive: true }).then((ok) => { if (ok) void act("leave", undefined, undefined, true); })}>Leave group</button>}
        {group && admin && <button type="button" className="danger" onClick={() => void confirm("This permanently deletes the group and its shared conversation for every member.", { title: "Delete group for everyone", confirmLabel: "Delete group", destructive: true }).then((ok) => { if (ok) void act("delete", undefined, undefined, true); })}>Delete group for everyone</button>}
      </div>
    </details>
  );
}
