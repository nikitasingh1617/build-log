"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Copy, Download, FileText, MoreHorizontal, Pencil, Phone, Pin, PinOff, Reply, SmilePlus, Trash2, Video } from "lucide-react";
import { VoiceMessagePlayer } from "../extras";
import Avatar from "./Avatar";
import ShareCard, { type CardContext } from "./Cards";
import type { Attachment, Message, Profile } from "./types";
import { PLACEHOLDER, SHARE, VOICE, attachmentKind, clockTime, fileSize, nameOf, preview } from "./util";

export const REACTIONS = ["👍", "❤️", "😂", "🎉", "🔥", "👀", "🙏", "🚀"];

export function RichText({ content }: { content: string }) {
  const parts = content.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s<>"]+|@[A-Za-z0-9_-]+)/g);
  return <>{parts.map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    if (/^`[^`]+`$/.test(part)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (/^https?:\/\//.test(part)) return <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a>;
    if (/^@[A-Za-z0-9_-]+$/.test(part)) return <Link key={i} className="ibx-mention" href={`/profile/${encodeURIComponent(part.slice(1))}`}>{part}</Link>;
    return <span key={i}>{part}</span>;
  })}</>;
}

export type MediaItem = { url: string; type: "image" | "video"; name: string };

function Files({ items, onMedia }: { items: Attachment[]; onMedia: (m: MediaItem) => void }) {
  return <div className="ibx-files">{items.map((a) => {
    const kind = attachmentKind(a);
    if (!a.url) return <div key={a.path} className="ibx-file is-missing"><FileText size={16} /><span>{a.name}<small>Unavailable</small></span></div>;
    if (kind === "audio") return <VoiceMessagePlayer key={a.path} src={a.url} />;
    if (kind === "image") return <button key={a.path} type="button" className="ibx-image" onClick={() => onMedia({ url: a.url!, type: "image", name: a.name })} aria-label={`View image ${a.name}`}><img src={a.url} alt={a.name} loading="lazy" /></button>;
    if (kind === "video") return <figure key={a.path} className="ibx-video">
      <video src={a.url} controls playsInline preload="metadata" aria-label={a.name} />
      <figcaption><span>{a.name}</span><button type="button" onClick={() => onMedia({ url: a.url!, type: "video", name: a.name })}>Expand</button></figcaption>
    </figure>;
    return <a key={a.path} className="ibx-file" href={a.url} download={a.name} target="_blank" rel="noreferrer"><FileText size={18} /><span>{a.name}<small>{fileSize(a.size)}</small></span><Download size={15} /></a>;
  })}</div>;
}

export type MessageActions = {
  onReply: (m: Message) => void; onEdit: (m: Message) => void; onDelete: (m: Message) => void;
  onPin: (m: Message) => void; onReact: (m: Message, emoji: string) => void; onMedia: (m: MediaItem) => void;
  onJump: (id: string) => void; onRetry: (m: Message) => void; onDiscard: (id: string) => void;
  onCall: (video: boolean) => void;
};

function MessageItem({ message, sender, parent, parentSender, names, mine, grouped, pinned, receipt, userId, ctx, actions }: {
  message: Message; sender?: Profile; parent?: Message; parentSender?: Profile; names: Map<string, Profile>;
  mine: boolean; grouped: boolean; pinned: boolean; receipt?: React.ReactNode; userId: string; ctx: CardContext; actions: MessageActions;
}) {
  const [menu, setMenu] = useState<"actions" | "react" | null>(null);
  const [above, setAbove] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !bar.current?.contains(e.target as Node)) setMenu(null); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [menu]);
  const open = (which: "actions" | "react") => {
    const box = bar.current?.getBoundingClientRect();
    setAbove(!!box && box.top > window.innerHeight * 0.55);
    setMenu((m) => (m === which ? null : which));
  };

  if (message.call_id) {
    const video = message.content.startsWith("📹");
    return <div id={`message-${message.id}`} className="ibx-callrow">
      <span className={/Missed|declined|cancelled/.test(message.content) ? "is-missed" : ""}>{video ? <Video size={14} /> : <Phone size={14} />}</span>
      <p>{message.content.replace(/^(📹|📞)\s*/u, "")}<small>{mine ? "You called" : `${nameOf(sender).split(" ")[0]} called`} · {clockTime(message.created_at)}</small></p>
      <button type="button" onClick={() => actions.onCall(video)}>Call back</button>
    </div>;
  }

  const text = message.content.trim();
  const share = text.match(SHARE);
  const hideText = !text || VOICE.test(text) && message.attachments.length > 0 || PLACEHOLDER.test(text) && message.attachments.length > 0;
  const groups = new Map<string, string[]>();
  for (const r of message.reactions) groups.set(r.emoji, [...(groups.get(r.emoji) || []), r.user_id]);

  return <div id={`message-${message.id}`} data-testid="message" className={`ibx-msg${grouped ? " is-grouped" : ""}${mine ? " is-mine" : ""}${message.pending ? ` is-${message.pending}` : ""}${menu ? " has-menu" : ""}`}>
    <div className="ibx-msg-gutter">{grouped ? <time>{clockTime(message.created_at).replace(/\s?[ap]\.?m\.?/i, "")}</time> : <Avatar name={nameOf(sender)} src={sender?.avatar_url} size={36} />}</div>
    <div className="ibx-msg-main">
      {!grouped && <header><strong>{nameOf(sender)}</strong><time dateTime={message.created_at}>{clockTime(message.created_at)}</time>{pinned && <Pin size={11} aria-label="Pinned" />}</header>}
      {message.reply_to && <button type="button" className="ibx-quote" onClick={() => actions.onJump(message.reply_to!)}>
        <Reply size={12} />{parent ? <><b>{nameOf(parentSender).split(" ")[0]}</b><span>{preview(parent.content, parent.attachments[0]?.type)}</span></> : <span>Reply to an earlier message</span>}
      </button>}
      {share ? <ShareCard ctx={ctx} projectId={share[1]} kind={share[2]} itemId={share[3]} />
        : !hideText && <div className="ibx-text"><RichText content={message.content} />{message.edited_at && <small className="ibx-edited"> (edited)</small>}</div>}
      {message.attachments.length > 0 && <Files items={message.attachments} onMedia={actions.onMedia} />}
      {groups.size > 0 && <div className="ibx-reactions">
        {[...groups].map(([emoji, users]) => <button key={emoji} type="button" className={users.includes(userId) ? "is-mine" : ""} aria-pressed={users.includes(userId)}
          onClick={() => actions.onReact(message, emoji)} title={users.map((u) => u === userId ? "You" : nameOf(names.get(u))).join(", ")}>{emoji} <span>{users.length}</span></button>)}
      </div>}
      {message.pending === "sending" && <span className="ibx-status">Sending…</span>}
      {message.pending === "failed" && <span className="ibx-status is-failed" role="alert"><AlertCircle size={12} /> Not sent. {message.error}
        <button type="button" onClick={() => actions.onRetry(message)}>Retry</button><button type="button" onClick={() => actions.onDiscard(message.id)}>Discard</button></span>}
      {receipt}
    </div>
    {!message.pending && <div className="ibx-msg-tools" ref={bar}>
      <button type="button" onClick={() => open("react")} aria-label="Add reaction" title="React" aria-expanded={menu === "react"}><SmilePlus size={15} /></button>
      <button type="button" onClick={() => actions.onReply(message)} aria-label="Reply" title="Reply"><Reply size={15} /></button>
      <button type="button" onClick={() => open("actions")} aria-label="More message actions" aria-haspopup="menu" aria-expanded={menu === "actions"} title="More"><MoreHorizontal size={16} /></button>
      {menu === "react" && <div className={`ibx-pop ibx-react-pop${above ? " is-above" : ""}`} aria-label="Choose a reaction">
        {REACTIONS.map((e) => <button key={e} type="button" aria-label={`React ${e}`} onClick={() => { setMenu(null); actions.onReact(message, e); }}>{e}</button>)}
      </div>}
      {menu === "actions" && <div className={`ibx-pop${above ? " is-above" : ""}`} role="menu">
        <button type="button" role="menuitem" onClick={() => { setMenu(null); actions.onReply(message); }}><Reply size={14} /> Reply</button>
        <button type="button" role="menuitem" onClick={() => { setMenu(null); actions.onPin(message); }}>{pinned ? <><PinOff size={14} /> Unpin message</> : <><Pin size={14} /> Pin message</>}</button>
        {!!text && <button type="button" role="menuitem" onClick={() => { setMenu(null); void navigator.clipboard?.writeText(message.content); }}><Copy size={14} /> Copy text</button>}
        {mine && <>
          {!share && <button type="button" role="menuitem" onClick={() => { setMenu(null); actions.onEdit(message); }}><Pencil size={14} /> Edit message</button>}
          <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenu(null); actions.onDelete(message); }}><Trash2 size={14} /> Delete message</button>
        </>}
      </div>}
    </div>}
  </div>;
}

export default memo(MessageItem);
