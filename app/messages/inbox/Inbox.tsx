"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, Maximize2, Minimize2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useGlobalPresence } from "@/app/components/GlobalPresence";
import { useGlobalCalls } from "@/app/components/GlobalCalls";
import Sidebar from "./Sidebar";
import Thread, { EmptyThread, type Jump } from "./Thread";
import Details from "./Details";
import { NewGroupDialog, Switcher } from "./Dialogs";
import type { MediaItem } from "./MessageItem";
import type { Conversation, Profile, Project } from "./types";
import { useInbox } from "./useInbox";
import { useThread } from "./useThread";
import { nameOf } from "./util";
import "./inbox.css";

export default function Inbox() {
  const db = useMemo(() => createClient(), []);
  const router = useRouter();
  const params = useSearchParams();
  const { onlineUserIds } = useGlobalPresence();
  const { activeCalls, openIncoming } = useGlobalCalls();
  const [userId, setUserId] = useState<string | null>(null);
  const inbox = useInbox(db, userId);
  const { setError, refresh } = inbox;
  const [active, setActive] = useState<Conversation | null>(null);
  const [details, setDetails] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [dialog, setDialog] = useState<"switcher" | "new" | "group" | null>(null);
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [jump, setJump] = useState<Jump>(null);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [listWidth, setListWidth] = useState(308);
  const root = useRef<HTMLElement>(null);

  // Keep the open conversation in step with fresh rows (rename, admin-only, removal).
  const chat = active ? inbox.conversations.find((c) => c.id === active.id) || active : null;
  const info = chat ? inbox.describe(chat) : null;
  const state = chat ? inbox.states[chat.id] : undefined;
  const meName = userId ? nameOf(inbox.byId.get(userId)).split(" ")[0] : "";
  const thread = useThread(db, userId, meName, chat?.id ?? null, state?.cleared_at ?? null);
  const members = chat ? inbox.members[chat.id] || [] : [];
  const blocked = !!info?.other && blockedIds.has(info.other.id);

  const loadBlocks = useCallback(async () => {
    if (!userId) return;
    const { data } = await db.from("blocks").select("blocked_id").eq("blocker_id", userId);
    setBlockedIds(new Set((data || []).map((r: { blocked_id: string }) => r.blocked_id)));
  }, [db, userId]);

  useEffect(() => {
    void db.auth.getUser().then(({ data }) => {
      if (!data.user) router.replace("/auth/login?next=/messages");
      else setUserId(data.user.id);
    });
  }, [db, router]);
  useEffect(() => { void loadBlocks(); }, [loadBlocks]);

  const open = useCallback((next: Conversation | null) => {
    setActive(next);
    setPreviewId(null);
    setJump(null);
    if (window.innerWidth < 1200) setDetails(false);
  }, []);

  const openById = useCallback(async (id: string) => {
    const { data, error } = await db.from("conversations").select("*").eq("id", id).maybeSingle();
    if (error || !data) return setError("That conversation is not available.");
    await refresh();
    open(data as Conversation);
  }, [db, open, refresh, setError]);

  const starting = useRef(false);
  const startDirect = useCallback(async (other: Profile) => {
    if (!userId || other.id === userId || starting.current) return;
    starting.current = true;
    try {
      const directKey = [userId, other.id].sort().join(":");
      const find = () => db.from("conversations").select("*").eq("type", "direct").eq("direct_key", directKey).maybeSingle();
      let { data: conversation, error } = await find();
      if (error) throw error;
      if (!conversation) {
        const created = await db.from("conversations").insert({ type: "direct", project_id: null, direct_key: directKey, created_by: userId }).select("*").single();
        if (created.error) {
          conversation = (await find()).data;
          if (!conversation) throw created.error;
        } else conversation = created.data;
      }
      // Also repairs a chat whose members failed to save the first time.
      const { data: existing, error: readError } = await db.from("conversation_members").select("user_id").eq("conversation_id", conversation!.id);
      if (readError) throw readError;
      const missing = [userId, other.id].filter((id) => !existing?.some((m: { user_id: string }) => m.user_id === id));
      if (missing.length) {
        const { error: memberError } = await db.from("conversation_members").insert(missing.map((id) => ({ conversation_id: conversation!.id, user_id: id })));
        if (memberError) throw memberError;
      }
      await refresh();
      open(conversation as Conversation);
    } catch (e) {
      setError((e as { message?: string }).message || "Could not start the conversation.");
    } finally { starting.current = false; }
  }, [db, open, refresh, setError, userId]);

  const openProject = useCallback(async (project: Project) => {
    if (!userId) return;
    const find = () => db.from("conversations").select("*").eq("type", "project").eq("project_id", project.id).maybeSingle();
    let { data: conversation, error } = await find();
    if (error) return setError(error.message);
    if (!conversation) {
      const created = await db.from("conversations").insert({ type: "project", project_id: project.id, created_by: userId }).select("*").single();
      conversation = created.data ?? (await find()).data;
      if (!conversation) return setError(created.error?.message || "Could not open this project discussion.");
    }
    await refresh();
    open(conversation as Conversation);
  }, [db, open, refresh, setError, userId]);

  // Links from notifications and "Message" buttons, including while already on this page.
  const wantedChat = params.get("chat");
  const wantedPerson = params.get("with");
  const wantedCall = params.get("incomingCall");
  useEffect(() => {
    if (!userId || inbox.loading) return;
    if (wantedPerson) {
      const person = inbox.byId.get(wantedPerson);
      if (!person) return;
      window.history.replaceState(null, "", "/messages");
      void startDirect(person);
    } else if (wantedChat) {
      window.history.replaceState(null, "", "/messages");
      void openById(wantedChat);
    } else if (wantedCall) {
      window.history.replaceState(null, "", "/messages");
      void openIncoming(wantedCall);
    }
  }, [inbox.byId, inbox.loading, openById, openIncoming, startDirect, userId, wantedCall, wantedChat, wantedPerson]);

  // On wide screens, open straight to the chat with the newest message.
  const openedLatest = useRef(false);
  useEffect(() => {
    if (inbox.loading || openedLatest.current || !inbox.conversations.length) return;
    openedLatest.current = true;
    if (wantedChat || wantedPerson || !window.matchMedia("(min-width: 1024px)").matches) return;
    const latest = inbox.conversations.filter((c) => c.type !== "project" && !inbox.states[c.id]?.hidden && inbox.summaries[c.id]?.last_at)
      .sort((a, b) => inbox.summaries[b.id].last_at!.localeCompare(inbox.summaries[a.id].last_at!))[0];
    if (latest) setActive((current) => current || latest);
    if (window.matchMedia("(min-width: 1360px)").matches) setDetails(true);
  }, [inbox.loading, inbox.conversations, inbox.states, inbox.summaries, wantedChat, wantedPerson]);

  // Removed from a group (or it was deleted) while reading it.
  useEffect(() => {
    if (!active || active.type === "project" || inbox.loading) return;
    if (inbox.conversations.length && !inbox.conversations.some((c) => c.id === active.id)) setActive(null);
  }, [inbox.conversations]); // eslint-disable-line react-hooks/exhaustive-deps

  // The notification runtime stays quiet for the chat being read.
  useEffect(() => {
    const html = document.documentElement;
    if (chat?.id) html.dataset.activeChat = chat.id;
    return () => { delete html.dataset.activeChat; };
  }, [chat?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setDialog("switcher"); }
      if (e.key === "Escape") setMedia(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Fill whatever is left under the app's top bar.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const fit = () => node.style.setProperty("--ibx-top", `${Math.max(0, Math.round(node.getBoundingClientRect().top + window.scrollY))}px`);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  const showPreview = useCallback((id: string) => setPreviewId(id), []);
  const onJumped = useCallback(() => setJump(null), []);
  const onJump = useCallback((id: string, at: string) => { setJump({ id, at }); if (window.innerWidth < 1200) setDetails(false); }, []);
  const unblock = async () => {
    if (!info?.other || !userId) return;
    const { error } = await db.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", info.other.id);
    if (error) setError(error.message); else await loadBlocks();
  };

  const side = previewId ? "preview" : details && chat ? "details" : "";

  return <main ref={root} className={`ibx${chat ? " has-chat" : ""}${side ? ` has-${side}` : ""}${wide ? " is-wide-preview" : ""}`} style={{ "--ibx-list": `${listWidth}px` } as React.CSSProperties}>
    {inbox.error && <div role="alert" className="ibx-toast"><span>{inbox.error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss error"><X size={14} /></button></div>}
    {userId ? <Sidebar inbox={inbox} userId={userId} activeId={chat?.id} online={onlineUserIds} calls={activeCalls}
      onOpen={open} onPerson={(p) => void startDirect(p)} onProject={(p) => void openProject(p)}
      onNewChat={() => setDialog("new")} onNewGroup={() => setDialog("group")} onSwitcher={() => setDialog("switcher")} /> : <aside className="ibx-side" />}
    <div className="ibx-resizer" role="separator" aria-orientation="vertical" aria-label="Resize conversation list" aria-valuemin={240} aria-valuemax={420} aria-valuenow={listWidth} tabIndex={0}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setListWidth(Math.max(240, Math.min(420, Math.round(e.clientX - root.current!.getBoundingClientRect().left)))); }}
      onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setListWidth((w) => Math.max(240, Math.min(420, w + (e.key === "ArrowRight" ? 12 : -12)))); } }} />

    {chat && info && userId
      ? <Thread key={`thread-${chat.id}`} db={db} userId={userId} chat={chat} title={info.title} other={info.other} people={info.people} members={members}
          profiles={inbox.profiles} projects={inbox.projects} thread={thread} online={onlineUserIds} blocked={blocked} details={side === "details"}
          jump={jump} onJumped={onJumped} onJump={onJump} onBack={() => open(null)}
          onDetails={() => { setPreviewId(null); setDetails((v) => (previewId ? true : !v)); }}
          onPreview={showPreview} onMedia={setMedia} onError={setError} onUnblock={() => void unblock()} />
      : <EmptyThread onNewChat={() => setDialog("new")} />}

    {side === "details" && chat && info && userId && <Details key={`details-${chat.id}`} db={db} chat={chat} userId={userId} title={info.title} other={info.other} members={members}
      profiles={inbox.profiles} projects={inbox.projects} state={state} pins={thread.pins} blocked={blocked} online={onlineUserIds}
      version={thread.messages[thread.messages.length - 1]?.id || ""} onClose={() => setDetails(false)} onChanged={refresh}
      onLeft={() => setActive(null)} onJump={onJump} onPreview={showPreview} onMedia={setMedia} onError={setError} onBlockChange={loadBlocks} />}

    {side === "preview" && <aside className="ibx-preview" aria-label="Project preview">
      <header><strong>{inbox.projects.find((p) => p.id === previewId)?.title || "Project preview"}</strong>
        <a className="ibx-icon" href={`/project/${previewId}`} aria-label="Open full page" title="Open full page"><ArrowUpRight size={16} /></a>
        <button type="button" className="ibx-icon" onClick={() => setWide((v) => !v)} aria-label={wide ? "Restore split view" : "Expand preview"}>{wide ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
        <button type="button" className="ibx-icon" onClick={() => { setPreviewId(null); setWide(false); }} aria-label="Close preview"><X size={16} /></button>
      </header>
      <iframe src={`/project/${encodeURIComponent(previewId!)}`} title="Shared project preview" />
    </aside>}

    {dialog === "group" && userId && <NewGroupDialog db={db} inbox={inbox} userId={userId} onClose={() => setDialog(null)} onCreated={(id) => void openById(id)} />}
    {(dialog === "switcher" || dialog === "new") && userId && <Switcher title={dialog === "new" ? "New message" : "Jump to"} peopleOnly={dialog === "new"} inbox={inbox} userId={userId}
      onClose={() => setDialog(null)} onChat={open} onPerson={(p) => void startDirect(p)} onProject={(p) => void openProject(p)} />}

    {media && <div className="ibx-lightbox" role="dialog" aria-modal="true" aria-label={media.type === "image" ? "Image preview" : "Video preview"} onMouseDown={(e) => { if (e.target === e.currentTarget) setMedia(null); }}>
      <button type="button" autoFocus onClick={() => setMedia(null)} aria-label="Close media preview"><X size={20} /></button>
      {media.type === "image" ? <img src={media.url} alt={media.name} /> : <video src={media.url} controls autoPlay playsInline />}
      <a href={media.url} download={media.name} target="_blank" rel="noreferrer">{media.name}</a>
    </div>}
  </main>;
}
