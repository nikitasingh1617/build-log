"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { Attachment, Message } from "./types";

const PAGE = 60;
const FIELDS = "id, conversation_id, sender_id, content, created_at, reply_to, edited_at, attachments, reactions:message_reactions(user_id, emoji)";

// Signed links are reused so a reload never restarts a playing voice note or video.
const links = new Map<string, { url: string; expires: number }>();
async function sign(db: SupabaseClient, rows: Message[]) {
  const stale = [...new Set(rows.flatMap((m) => (m.attachments || []).map((a) => a.path)))]
    .filter((path) => !((links.get(path)?.expires ?? 0) > Date.now()));
  await Promise.all(stale.map(async (path) => {
    const { data } = await db.storage.from("chat-attachments").createSignedUrl(path, 3600);
    if (data?.signedUrl) links.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60_000 });
  }));
  for (const m of rows) {
    m.reactions ||= [];
    m.attachments = (m.attachments || []).map((a) => ({ ...a, url: links.get(a.path)?.url }));
  }
  return rows;
}

export type Pin = { message_id: string; pinned_by: string; message?: Message };
export type Thread = ReturnType<typeof useThread>;

export function useThread(db: SupabaseClient, userId: string | null, me: string, chatId: string | null, clearedAt: string | null) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [outbox, setOutbox] = useState<Message[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [reads, setReads] = useState<Record<string, string>>({});
  const [typing, setTyping] = useState<Record<string, string>>({});
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [live, setLive] = useState<"connecting" | "live" | "offline">("connecting");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const oldest = useRef<string | null>(null);
  const current = useRef(chatId);
  const run = useRef(0);
  const lastTyping = useRef(0);
  current.current = chatId;

  /** Reloads the loaded window of the open chat. `from` widens it further back. */
  const reload = useCallback(async (from?: string) => {
    if (!chatId) return;
    const ticket = ++run.current;
    let query = db.from("messages").select(FIELDS).eq("conversation_id", chatId).order("created_at", { ascending: false });
    if (clearedAt) query = query.gt("created_at", clearedAt);
    const since = from || oldest.current;
    query = since ? query.gte("created_at", since).limit(1000) : query.limit(PAGE);
    const [{ data, error: failure }, pinned] = await Promise.all([
      query,
      db.from("message_pins").select("message_id, pinned_by, created_at").eq("conversation_id", chatId).order("created_at", { ascending: false }),
    ]);
    if (ticket !== run.current || current.current !== chatId) return;
    if (failure) { setError(failure.message); setLoading(false); return; }
    const rows = await sign(db, ((data || []) as unknown as Message[]).reverse());
    const pinRows = (pinned.data || []) as Pin[];
    const missing = pinRows.map((p) => p.message_id).filter((id) => !rows.some((m) => m.id === id));
    let extra: Message[] = [];
    if (missing.length) extra = await sign(db, ((await db.from("messages").select(FIELDS).in("id", missing)).data || []) as unknown as Message[]);
    if (ticket !== run.current || current.current !== chatId) return;
    if (!since) setHasMore(rows.length === PAGE);
    if (from) {
      const { count } = await db.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", chatId).lt("created_at", from);
      setHasMore(!!count);
    }
    oldest.current = rows[0]?.created_at ?? since ?? null;
    setMessages(rows);
    setPins(pinRows.map((p) => ({ ...p, message: rows.find((m) => m.id === p.message_id) || extra.find((m) => m.id === p.message_id) })));
    setLoadedFor(chatId);
    setError("");
    setLoading(false);
  }, [chatId, clearedAt, db]);

  const loadReads = useCallback(async () => {
    if (!chatId) return;
    const { data } = await db.rpc("phoenix_read_state", { p_conversation_id: chatId });
    if (current.current !== chatId) return;
    setReads(Object.fromEntries(((data || []) as { user_id: string; last_read_at: string }[]).map((r) => [r.user_id, r.last_read_at])));
  }, [chatId, db]);

  useEffect(() => {
    oldest.current = null;
    setMessages([]); setPins([]); setReads({}); setTyping({}); setHasMore(false); setError(""); setLoadedFor(null);
    if (!chatId || !userId) return;
    setLoading(true);
    setLive("connecting");
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { if (active) void reload(); }, 120); };
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const stopTyping = (id: string) => setTyping((t) => { const next = { ...t }; delete next[id]; return next; });
    let room: RealtimeChannel | null = null;
    void db.realtime.setAuth().then(() => {
      if (!active) return;
      room = db.channel(`phoenix-chat-${chatId}`, { config: { private: true, broadcast: { self: false } } })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          if (payload.userId === userId) return;
          setTyping((t) => ({ ...t, [payload.userId]: payload.name }));
          clearTimeout(typingTimers.get(payload.userId));
          typingTimers.set(payload.userId, setTimeout(() => stopTyping(payload.userId), 3200));
        })
        .on("broadcast", { event: "read" }, ({ payload }) => setReads((r) => ({ ...r, [payload.userId]: payload.at })))
        // Deletions can't be filtered by chat in the change feed, so senders announce them.
        .on("broadcast", { event: "changed" }, () => soon())
        .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${chatId}` }, (change) => {
          const row = (change.new || {}) as { sender_id?: string };
          if (row.sender_id) { stopTyping(row.sender_id); }
          soon();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions" }, soon)
        .on("postgres_changes", { event: "*", schema: "public", table: "message_pins" }, soon)
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") { setLive("live"); soon(); void loadReads(); }
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("offline");
        });
      channel.current = room;
    });
    void reload();
    void loadReads();
    const offline = () => setLive("offline");
    const online = () => { db.realtime.connect(); setLive("connecting"); soon(); void loadReads(); };
    const wake = () => { if (document.visibilityState === "visible") { soon(); void loadReads(); } };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", wake);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      typingTimers.forEach(clearTimeout);
      channel.current = null;
      if (room) void db.removeChannel(room);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [chatId, userId, db, reload, loadReads]);

  const announce = useCallback((event: "changed" | "typing" | "read", payload: Record<string, unknown> = {}) => {
    // Typing and receipt signals are only worth sending while the channel is up.
    if (channel.current?.state === "joined") void channel.current.send({ type: "broadcast", event, payload });
  }, []);

  // ───────── read state: only while the person can actually see the chat ─────────
  const newestId = messages.length ? messages[messages.length - 1].id : null;
  useEffect(() => {
    if (!chatId || !userId || loadedFor !== chatId) return;
    let done = false;
    const mark = async () => {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      const at = new Date().toISOString();
      await db.from("conversation_reads").upsert({ user_id: userId, conversation_id: chatId, last_read_at: at, hidden: false }, { onConflict: "user_id,conversation_id" });
      await db.from("notifications").update({ read_at: at }).eq("recipient_id", userId).eq("href", `/messages?chat=${chatId}`).is("read_at", null);
      announce("read", { userId, at });
      window.dispatchEvent(new Event("pin-chat-read"));
    };
    void mark();
    document.addEventListener("visibilitychange", mark);
    window.addEventListener("focus", mark);
    return () => { document.removeEventListener("visibilitychange", mark); window.removeEventListener("focus", mark); };
  }, [announce, chatId, db, loadedFor, newestId, userId, live]);

  const notifyTyping = useCallback(() => {
    if (Date.now() - lastTyping.current < 1500) return;
    lastTyping.current = Date.now();
    announce("typing", { userId, name: me });
  }, [announce, me, userId]);

  const changed = useCallback(async () => { announce("changed"); await reload(); window.dispatchEvent(new Event("pin-chat-read")); }, [announce, reload]);

  // ───────── actions ─────────
  const deliver = useCallback(async (draft: Message) => {
    setOutbox((list) => [...list.filter((m) => m.id !== draft.id), { ...draft, pending: "sending", error: undefined }]);
    const { error: failure } = await db.from("messages").insert({
      conversation_id: draft.conversation_id, sender_id: draft.sender_id, content: draft.content, reply_to: draft.reply_to,
      attachments: draft.attachments.map(({ path, name, type, size }) => ({ path, name, type, size })),
    });
    if (failure) {
      setOutbox((list) => list.map((m) => (m.id === draft.id ? { ...m, pending: "failed", error: failure.message } : m)));
      return;
    }
    if (current.current === draft.conversation_id) await changed();
    setOutbox((list) => list.filter((m) => m.id !== draft.id));
    window.dispatchEvent(new Event("pin-chat-read"));
  }, [changed, db]);

  const send = useCallback((content: string, attachments: Attachment[] = [], replyTo: string | null = null) => {
    if (!chatId || !userId) return Promise.resolve();
    return deliver({
      id: `pending-${crypto.randomUUID()}`, conversation_id: chatId, sender_id: userId, content, reply_to: replyTo,
      edited_at: null, created_at: new Date().toISOString(), reactions: [], attachments, pending: "sending",
    });
  }, [chatId, deliver, userId]);

  const discard = useCallback((id: string) => setOutbox((list) => list.filter((m) => m.id !== id)), []);

  const edit = useCallback(async (id: string, content: string) => {
    const { data, error: failure } = await db.from("messages").update({ content }).eq("id", id).eq("sender_id", userId!).select("id");
    if (failure) throw new Error(failure.message);
    if (!data?.length) throw new Error("This message can no longer be edited.");
    await changed();
  }, [changed, db, userId]);

  const remove = useCallback(async (id: string) => {
    const { data, error: failure } = await db.from("messages").delete().eq("id", id).eq("sender_id", userId!).select("id");
    if (failure) throw new Error(failure.message);
    if (!data?.length) throw new Error("This message can no longer be deleted.");
    await changed();
  }, [changed, db, userId]);

  const locks = useRef(new Set<string>());
  const react = useCallback(async (messageId: string, emoji: string) => {
    const key = `${messageId}:${emoji}`;
    if (locks.current.has(key) || !userId) return;
    locks.current.add(key);
    try {
      const mine = () => db.from("message_reactions").select("message_id").eq("message_id", messageId).eq("user_id", userId).eq("emoji", emoji).maybeSingle();
      const { data: existing, error: readError } = await mine();
      if (readError) throw new Error(readError.message);
      const { error: failure } = existing
        ? await db.from("message_reactions").delete().eq("message_id", messageId).eq("user_id", userId).eq("emoji", emoji)
        : await db.from("message_reactions").upsert({ message_id: messageId, user_id: userId, emoji }, { onConflict: "message_id,user_id,emoji", ignoreDuplicates: true });
      if (failure && failure.code !== "23505") throw new Error(failure.message);
      await changed();
    } finally { locks.current.delete(key); }
  }, [changed, db, userId]);

  const togglePin = useCallback(async (messageId: string) => {
    if (!chatId || !userId) return;
    const pinned = pins.some((p) => p.message_id === messageId);
    if (!pinned && pins.length >= 3) throw new Error("This conversation already has 3 pinned messages. Unpin one before adding another.");
    const { error: failure } = pinned
      ? await db.from("message_pins").delete().eq("message_id", messageId).eq("conversation_id", chatId)
      : await db.from("message_pins").insert({ message_id: messageId, conversation_id: chatId, pinned_by: userId });
    if (failure && failure.code !== "23505") throw new Error(failure.message);
    await changed();
  }, [chatId, changed, db, pins, userId]);

  const loadEarlier = useCallback(async () => {
    if (!chatId || !oldest.current) return;
    let query = db.from("messages").select("created_at").eq("conversation_id", chatId).lt("created_at", oldest.current).order("created_at", { ascending: false }).limit(PAGE);
    if (clearedAt) query = query.gt("created_at", clearedAt);
    const { data } = await query;
    if (data?.length) await reload(data[data.length - 1].created_at as string);
    else setHasMore(false);
  }, [chatId, clearedAt, db, reload]);

  /** Makes sure an older message is loaded, so it can be scrolled to. */
  const reveal = useCallback(async (createdAt: string) => {
    if (oldest.current && createdAt < oldest.current) await reload(createdAt);
  }, [reload]);

  /** Whole-history search, not only what is on screen. */
  const search = useCallback(async (term: string) => {
    if (!chatId) return [] as Message[];
    let query = db.from("messages").select(FIELDS).eq("conversation_id", chatId)
      .ilike("content", `%${term.replace(/[\\%_]/g, "\\$&")}%`).order("created_at", { ascending: false }).limit(40);
    if (clearedAt) query = query.gt("created_at", clearedAt);
    const { data, error: failure } = await query;
    if (failure) throw new Error(failure.message);
    return (data || []) as unknown as Message[];
  }, [chatId, clearedAt, db]);

  const ready = loadedFor === chatId;
  return {
    messages: ready ? [...messages, ...outbox.filter((m) => m.conversation_id === chatId)] : [],
    pins: ready ? pins : [], reads, typing: Object.values(typing), hasMore, loading: loading || (!!chatId && !ready && !error), error, live,
    send, retry: deliver, discard, edit, remove, react, togglePin, loadEarlier, reveal, search, notifyTyping,
  };
}
