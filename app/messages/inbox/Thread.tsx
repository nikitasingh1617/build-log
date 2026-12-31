"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, Info, MessagesSquare, Phone, Pin, Search, Upload, Video, X, WifiOff } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useConfirm } from "@/app/components/ConfirmProvider";
import { useGlobalCalls } from "@/app/components/GlobalCalls";
import Avatar from "./Avatar";
import Composer, { type ComposerHandle } from "./Composer";
import MessageItem, { type MediaItem, type MessageActions } from "./MessageItem";
import type { CardContext } from "./Cards";
import { ShareDialog } from "./Dialogs";
import type { Conversation, Member, Message, Profile, Project } from "./types";
import type { Thread as ThreadData } from "./useThread";
import { clockTime, dayLabel, nameOf, preview } from "./util";

export type Jump = { id: string; at: string } | null;

export default function Thread({ db, userId, chat, title, other, people, members, profiles, projects, thread, online, blocked, details, jump, onJumped, onJump, onBack, onDetails, onPreview, onMedia, onError, onUnblock }: {
  db: SupabaseClient; userId: string; chat: Conversation; title: string; other?: Profile; people: Profile[]; members: Member[];
  profiles: Profile[]; projects: Project[]; thread: ThreadData; online: ReadonlySet<string>; blocked: boolean; details: boolean;
  jump: Jump; onJumped: () => void; onJump: (id: string, at: string) => void; onBack: () => void; onDetails: () => void;
  onPreview: (projectId: string) => void; onMedia: (m: MediaItem) => void; onError: (message: string) => void; onUnblock: () => void;
}) {
  const { confirm } = useConfirm();
  const { startCall, joinCall, showCall, activeCalls, currentConversationId } = useGlobalCalls();
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [sharing, setSharing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Message[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [away, setAway] = useState(false);
  const [calling, setCalling] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const anchor = useRef<number | null>(null);
  const composer = useRef<ComposerHandle | null>(null);
  const { messages, pins, reads } = thread;
  const names = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const call = activeCalls.find((c) => c.conversationId === chat.id);
  const inThisCall = currentConversationId === chat.id;
  const admin = members.some((m) => m.user_id === userId && m.role === "admin");
  const locked = !!chat.only_admins && !admin;
  const ctx = useMemo<CardContext>(() => ({ db, userId, projects, onPreview }), [db, userId, projects, onPreview]);

  // Stay at the newest message unless the person has scrolled up to read.
  const toBottom = useCallback((smooth = false) => { const el = log.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" }); }, []);
  const last = messages[messages.length - 1];
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (anchor.current !== null) { el.scrollTop = el.scrollHeight - anchor.current; anchor.current = null; }
    else if (stick.current || (last?.pending && last.sender_id === userId)) toBottom();
  }, [messages.length, last?.id, last?.pending, userId, toBottom]);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    // Images and cards grow after they load.
    const observer = new ResizeObserver(() => { if (stick.current) toBottom(); });
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [toBottom]);
  const onScroll = () => {
    const el = log.current!;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    stick.current = gap < 120;
    setAway(gap > 420);
  };

  const flash = useCallback((id: string) => {
    const node = document.getElementById(`message-${id}`);
    if (!node) return false;
    stick.current = false;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.classList.remove("is-flash"); void node.offsetWidth; node.classList.add("is-flash");
    return true;
  }, []);
  useEffect(() => {
    if (!jump || thread.loading) return;
    if (flash(jump.id)) return onJumped();
    void thread.reveal(jump.at);
  }, [jump, messages.length, thread.loading, flash]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const q = term.trim();
    if (!searching || q.length < 2) { setResults(null); return; }
    let alive = true;
    const t = setTimeout(() => void thread.search(q).then((r) => { if (alive) setResults(r); }).catch((e) => onError(e.message)), 250);
    return () => { alive = false; clearTimeout(t); };
  }, [term, searching]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = useCallback((e: unknown) => onError(e instanceof Error ? e.message : "Something went wrong."), [onError]);
  const place = async (video: boolean) => {
    if (calling) return;
    setCalling(true);
    try { await startCall(chat.id, title, [], video ? "video" : "voice"); } catch (e) { fail(e); }
    setCalling(false);
  };

  // Latest values for the memoised message rows.
  const latest = useRef({ thread, place });
  latest.current = { thread, place };
  const actions = useMemo<MessageActions>(() => ({
    onReply: (m) => { setEditing(null); setReplyTo(m); },
    onEdit: (m) => { setReplyTo(null); setEditing(m); },
    onDelete: (m) => void confirm("Delete this message for everyone in this conversation?", { title: "Delete message", confirmLabel: "Delete message", destructive: true })
      .then((ok) => (ok ? latest.current.thread.remove(m.id) : undefined)).catch(fail),
    onPin: (m) => void latest.current.thread.togglePin(m.id).catch(fail),
    onReact: (m, emoji) => void latest.current.thread.react(m.id, emoji).catch(fail),
    onMedia,
    onJump: (id) => { if (!flash(id)) void db.from("messages").select("created_at").eq("id", id).maybeSingle().then(({ data }) => { if (data) onJump(id, data.created_at); else onError("That message was deleted."); }); },
    onRetry: (m) => void latest.current.thread.retry(m),
    onDiscard: (id) => latest.current.thread.discard(id),
    onCall: (video) => void latest.current.place(video),
  }), [confirm, db, fail, flash, onError, onJump, onMedia]);

  // Read receipts sit under the newest message each person has reached.
  const lastMine = [...messages].reverse().find((m) => m.sender_id === userId && !m.pending && !m.call_id);
  let receipt: React.ReactNode = null;
  if (lastMine && chat.type !== "project") {
    const seen = members.filter((m) => m.user_id !== userId && reads[m.user_id] && Date.parse(reads[m.user_id]) >= Date.parse(lastMine.created_at));
    receipt = <span className="ibx-receipt" data-testid="receipt">
      {!seen.length ? "Sent" : chat.type === "direct" ? `Seen ${clockTime(reads[seen[0].user_id])}`
        : <>Seen by {seen.slice(0, 5).map((m) => <Avatar key={m.user_id} name={nameOf(names.get(m.user_id))} src={names.get(m.user_id)?.avatar_url} size={16} />)}{seen.length > 5 && ` +${seen.length - 5}`}</>}
    </span>;
  }

  const onlineCount = members.filter((m) => m.user_id !== userId && online.has(m.user_id)).length;
  const subtitle = thread.typing.length
    ? <span className="ibx-typing">{thread.typing.length > 2 ? "Several people are" : `${thread.typing.join(" and ")} ${thread.typing.length > 1 ? "are" : "is"}`} typing<i /><i /><i /></span>
    : chat.type === "direct" ? <span className={other && online.has(other.id) ? "is-online" : ""}>{other && online.has(other.id) ? "Online" : "Offline"}</span>
    : chat.type === "group" ? <span>{members.length} members{onlineCount ? ` · ${onlineCount} online` : ""}</span>
    : <span>Project discussion</span>;

  return <section className="ibx-thread" aria-label={`Conversation with ${title}`}
    onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
    onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) composer.current?.addFiles(e.dataTransfer.files); }}>
    <header className="ibx-thread-head">
      <button type="button" className="ibx-icon ibx-back" onClick={onBack} aria-label="Back to conversations"><ArrowLeft size={18} /></button>
      <Avatar name={title} src={other?.avatar_url} size={36} kind={chat.type === "direct" ? undefined : chat.type} online={other ? online.has(other.id) : undefined} />
      <button type="button" className="ibx-thread-title" onClick={onDetails}><h2>{title}</h2><p role="status" aria-live="polite">{subtitle}</p></button>
      {chat.type !== "project" && <>
        <button type="button" className="ibx-icon" disabled={calling || blocked} onClick={() => void place(false)} aria-label="Start voice call" title="Voice call"><Phone size={17} /></button>
        <button type="button" className="ibx-icon" disabled={calling || blocked} onClick={() => void place(true)} aria-label="Start video call" title="Video call"><Video size={18} /></button>
      </>}
      <button type="button" className={`ibx-icon${searching ? " is-on" : ""}`} onClick={() => { setSearching((v) => !v); setTerm(""); }} aria-label="Search this conversation" aria-pressed={searching} title="Search"><Search size={16} /></button>
      <button type="button" className={`ibx-icon${details ? " is-on" : ""}`} onClick={onDetails} aria-label="Conversation details" aria-pressed={details} title="Details"><Info size={17} /></button>
    </header>

    {thread.live === "offline" && <div className="ibx-banner is-warn" role="status"><WifiOff size={14} /> Reconnecting… new messages will appear when you are back.</div>}
    {call && <div className="ibx-banner is-call" role="status"><span><i />{call.mode === "video" ? "Video" : "Voice"} call in progress · {call.joinedIds.length} in call</span>
      <button type="button" className="ibx-button is-primary" onClick={() => (inThisCall ? showCall() : void joinCall(call.callId).catch(fail))}>{inThisCall ? "Show call" : "Join call"}</button></div>}
    {searching && <div className="ibx-searchbar">
      <label className="ibx-search"><Search size={14} /><input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search messages in this conversation" aria-label="Search messages"
        onKeyDown={(e) => { if (e.key === "Escape") { setSearching(false); setTerm(""); } }} />
        <button type="button" onClick={() => { setSearching(false); setTerm(""); }} aria-label="Close search"><X size={14} /></button></label>
      {results && <div className="ibx-results">
        <small>{results.length ? `${results.length}${results.length === 40 ? "+" : ""} result${results.length === 1 ? "" : "s"}` : "No messages match that search."}</small>
        {results.map((m) => <button type="button" key={m.id} onClick={() => { setSearching(false); setTerm(""); onJump(m.id, m.created_at); }}>
          <b>{nameOf(names.get(m.sender_id))}</b><time>{dayLabel(m.created_at)}</time><span>{preview(m.content)}</span></button>)}
      </div>}
    </div>}
    {pins.length > 0 && !searching && <div className="ibx-pins" aria-label="Pinned messages"><Pin size={13} />
      {pins.map((p) => p.message && <button type="button" key={p.message_id} onClick={() => onJump(p.message_id, p.message!.created_at)}>{preview(p.message.content, p.message.attachments[0]?.type)}</button>)}
    </div>}

    <div className="ibx-log" ref={log} onScroll={onScroll}>
      <div className="ibx-log-inner">
        {thread.loading && Array.from({ length: 4 }, (_, i) => <div key={i} className="ibx-skeleton-row"><span /><div><b /><i /></div></div>)}
        {thread.error && <p className="ibx-error" role="alert">{thread.error}</p>}
        {!thread.loading && thread.hasMore && <button type="button" className="ibx-button ibx-earlier" onClick={() => { const el = log.current!; anchor.current = el.scrollHeight - el.scrollTop; void thread.loadEarlier(); }}>Load earlier messages</button>}
        {!thread.loading && !thread.hasMore && <div className="ibx-start">
          <Avatar name={title} src={other?.avatar_url} size={56} kind={chat.type === "direct" ? undefined : chat.type} />
          <h3>{title}</h3><p>{messages.length ? "This is the beginning of the conversation." : "No messages yet. Say hello! 👋"}</p>
        </div>}
        {messages.map((m, i) => {
          const before = messages[i - 1];
          const newDay = !before || new Date(before.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const grouped = !newDay && !before.call_id && !m.reply_to && before.sender_id === m.sender_id && Date.parse(m.created_at) - Date.parse(before.created_at) < 7 * 60000;
          const parent = m.reply_to ? byId.get(m.reply_to) : undefined;
          return <Fragment key={m.id}>
            {newDay && <div className="ibx-day"><span>{dayLabel(m.created_at)}</span></div>}
            <MessageItem message={m} sender={names.get(m.sender_id)} parent={parent} parentSender={parent ? names.get(parent.sender_id) : undefined} names={names}
              mine={m.sender_id === userId} grouped={grouped} pinned={pins.some((p) => p.message_id === m.id)} receipt={m.id === lastMine?.id ? receipt : undefined}
              userId={userId} ctx={ctx} actions={actions} />
          </Fragment>;
        })}
      </div>
    </div>
    {away && <button type="button" className="ibx-jump" onClick={() => toBottom(true)}><ArrowDown size={14} /> Latest</button>}

    {blocked ? <div className="ibx-locked">You blocked {title}. <button type="button" className="ibx-button" onClick={onUnblock}>Unblock</button></div>
      : locked ? <div className="ibx-locked">Only admins can send messages in this group.</div>
      : <Composer db={db} chatId={chat.id} userId={userId} title={title} direct={chat.type === "direct"} people={chat.type === "project" ? profiles : people}
          replyTo={replyTo} editing={editing} replyName={replyTo ? nameOf(names.get(replyTo.sender_id)) : ""} handle={composer}
          onCancel={() => { setReplyTo(null); setEditing(null); }}
          onSend={(content, files, reply) => { stick.current = true; void thread.send(content, files, reply); }}
          onSaveEdit={thread.edit} onTyping={thread.notifyTyping} onShare={() => setSharing(true)} onError={onError}
          onEditLast={() => { if (lastMine && !lastMine.content.startsWith("/project/")) actions.onEdit(lastMine); }} />}

    {dragging && !blocked && !locked && <div className="ibx-drop"><Upload size={26} /> Drop to attach to {title}</div>}
    {sharing && <ShareDialog db={db} userId={userId} projects={projects} onClose={() => setSharing(false)} onShare={(content) => { stick.current = true; void thread.send(content); }} />}
  </section>;
}

export function EmptyThread({ onNewChat }: { onNewChat: () => void }) {
  return <section className="ibx-thread ibx-empty">
    <span><MessagesSquare size={30} /></span>
    <h2>Good ideas start with a conversation.</h2>
    <p>Message a builder, gather a group, or talk inside a project. Calls and collaboration live right beside the chat.</p>
    <button type="button" className="ibx-button is-primary" onClick={onNewChat}>New message</button>
  </section>;
}
