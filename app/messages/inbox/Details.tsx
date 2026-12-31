"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Bell, BellOff, Ban, Download, Eraser, FileText, LogOut, Phone, PhoneOff, Pin, Trash2, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useConfirm } from "@/app/components/ConfirmProvider";
import { useGlobalCalls } from "@/app/components/GlobalCalls";
import Avatar from "./Avatar";
import type { Attachment, ChatState, Conversation, Member, Profile, Project } from "./types";
import type { Pin as PinRow } from "./useThread";
import type { MediaItem } from "./MessageItem";
import { SHARE, attachmentKind, fileSize, nameOf, preview } from "./util";

type Row = { id: string; sender_id: string; content: string; created_at: string; attachments: Attachment[] | null };

export default function Details({ db, chat, userId, title, other, members, profiles, projects, state, pins, blocked, online, version, onClose, onChanged, onLeft, onJump, onPreview, onMedia, onError, onBlockChange }: {
  db: SupabaseClient; chat: Conversation; userId: string; title: string; other?: Profile; members: Member[]; profiles: Profile[]; projects: Project[];
  state?: ChatState; pins: PinRow[]; blocked: boolean; online: ReadonlySet<string>; version: string;
  onClose: () => void; onChanged: () => Promise<void>; onLeft: () => void; onJump: (id: string, at: string) => void;
  onPreview: (projectId: string) => void; onMedia: (m: MediaItem) => void; onError: (message: string) => void; onBlockChange: () => Promise<void>;
}) {
  const { confirm } = useConfirm();
  const { mutedCallers, setCallMuted } = useGlobalCalls();
  const [rows, setRows] = useState<Row[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"media" | "files" | "links" | "projects">("media");
  const [name, setName] = useState(chat.name || "");
  const [busy, setBusy] = useState(false);
  const group = chat.type === "group";
  const admin = members.some((m) => m.user_id === userId && m.role === "admin");
  const person = (id: string) => profiles.find((p) => p.id === id);
  useEffect(() => setName(chat.name || ""), [chat.name]);

  const history = useCallback(async () => {
    let query = db.from("messages").select("id,sender_id,content,created_at,attachments").eq("conversation_id", chat.id).order("created_at", { ascending: false }).limit(1000);
    if (state?.cleared_at) query = query.gt("created_at", state.cleared_at);
    const { data } = await query;
    setRows((data || []) as Row[]);
  }, [chat.id, db, state?.cleared_at]);
  useEffect(() => { void history(); }, [history, version]);

  const media = rows.flatMap((m) => (m.attachments || []).filter((a) => ["image", "video"].includes(attachmentKind(a))));
  const files = rows.flatMap((m) => (m.attachments || []).filter((a) => ["file", "audio"].includes(attachmentKind(a))));
  const links = [...new Set(rows.flatMap((m) => m.content.match(/https?:\/\/[^\s<>"]+/g) ?? []))];
  const shared = [...new Set(rows.flatMap((m) => m.content.match(SHARE)?.[1] ?? []))];

  const wanted = (tab === "media" ? media.slice(0, 12) : files.slice(0, 20)).map((a) => a.path).join("|");
  useEffect(() => {
    void Promise.all(wanted.split("|").filter((p) => p && !thumbs[p]).map(async (path) => {
      const { data } = await db.storage.from("chat-attachments").createSignedUrl(path, 3600);
      return data?.signedUrl ? ([path, data.signedUrl] as const) : null;
    })).then((list) => {
      const found = list.filter(Boolean) as (readonly [string, string])[];
      if (found.length) setThumbs((t) => ({ ...t, ...Object.fromEntries(found) }));
    });
  }, [db, wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(request: PromiseLike<{ error: { message: string } | null }>, leave = false) {
    setBusy(true);
    const { error } = await request;
    setBusy(false);
    if (error) return onError(error.message);
    if (leave) onLeft();
    await onChanged();
  }
  const act = (action: string, target?: string, value?: string, leave = false) =>
    run(db.rpc("group_action", { c: chat.id, action, target: target ?? null, value: value ?? null }), leave);
  const ask = async (message: string, heading: string, label: string) => confirm(message, { title: heading, confirmLabel: label, destructive: true });

  const mute = () => run(db.from("conversation_reads").upsert({ user_id: userId, conversation_id: chat.id, muted: !state?.muted }, { onConflict: "user_id,conversation_id" }));
  async function forMe(hidden: boolean) {
    if (!await ask(hidden ? "Delete this chat from your list? Other members will keep their copies." : "Clear this chat's history for you?",
      hidden ? "Delete conversation" : "Clear conversation", hidden ? "Delete chat" : "Clear history")) return;
    const now = new Date().toISOString();
    await run(db.from("conversation_reads").upsert({ user_id: userId, conversation_id: chat.id, cleared_at: now, last_read_at: now, hidden }, { onConflict: "user_id,conversation_id" }), hidden);
  }
  async function block() {
    if (!other) return;
    if (!blocked && !await ask(`${nameOf(other)} will no longer be able to message or call you here.`, `Block ${nameOf(other)}?`, "Block")) return;
    await run(blocked ? db.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", other.id) : db.from("blocks").insert({ blocker_id: userId, blocked_id: other.id }));
    await onBlockChange();
  }
  function download() {
    const text = [...rows].reverse().map((m) => `[${new Date(m.created_at).toLocaleString()}] ${nameOf(person(m.sender_id))}: ${m.content}`).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    Object.assign(document.createElement("a"), { href: url, download: "phoenix-chat.txt" }).click();
    URL.revokeObjectURL(url);
  }
  const callMute = (id: string) => void setCallMuted(id, !mutedCallers.has(id)).catch((e) => onError(e.message));

  return <aside className="ibx-details" aria-label="Conversation details">
    <header><strong>Details</strong><button type="button" className="ibx-icon" onClick={onClose} aria-label="Close details"><X size={16} /></button></header>
    <div className="ibx-details-body">
      <div className="ibx-identity">
        <Avatar name={title} src={other?.avatar_url} size={72} kind={chat.type === "direct" ? undefined : chat.type} online={other ? online.has(other.id) : undefined} />
        <h3>{title}</h3>
        {other ? <p>@{other.username}</p> : <p>{group ? `${members.length} members` : "A public discussion connected to this Phoenix project."}</p>}
        {other?.bio && <p className="ibx-bio">{other.bio}</p>}
        <div className="ibx-identity-links">
          {other && <a href={`/profile/${encodeURIComponent(other.username)}`}>View profile <ArrowUpRight size={12} /></a>}
          {other?.github_username && <a href={`https://github.com/${encodeURIComponent(other.github_username)}`} target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={12} /></a>}
          {chat.project_id && <a href={`/project/${chat.project_id}`}>Open project <ArrowUpRight size={12} /></a>}
        </div>
      </div>

      <section className="ibx-actions">
        <button type="button" onClick={mute} disabled={busy} aria-pressed={!!state?.muted}>{state?.muted ? <Bell size={15} /> : <BellOff size={15} />}{state?.muted ? "Unmute notifications" : "Mute notifications"}</button>
        {other && <button type="button" onClick={() => callMute(other.id)} aria-pressed={mutedCallers.has(other.id)}>{mutedCallers.has(other.id) ? <Phone size={15} /> : <PhoneOff size={15} />}{mutedCallers.has(other.id) ? "Let their calls ring" : "Silence their calls"}</button>}
      </section>

      {pins.length > 0 && <section><h4><Pin size={12} /> Pinned · {pins.length}/3</h4>
        {pins.map((p) => p.message && <button type="button" className="ibx-pinrow" key={p.message_id} onClick={() => onJump(p.message_id, p.message!.created_at)}>
          <b>{nameOf(person(p.message.sender_id))}</b><span>{preview(p.message.content, p.message.attachments[0]?.type)}</span></button>)}
      </section>}

      {group && <section><h4>Members · {members.length}</h4>
        {admin && <>
          <form className="ibx-inline" onSubmit={(e) => { e.preventDefault(); void act("rename", undefined, name); }}>
            <input aria-label="Group name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="ibx-button" disabled={busy || !name.trim() || name === chat.name}>Rename</button>
          </form>
          <label className="ibx-check"><input type="checkbox" checked={!!chat.only_admins} onChange={() => void act("only_admins", undefined, String(!chat.only_admins))} /> Only admins can send messages</label>
          <select aria-label="Add member" value="" onChange={(e) => void act("add", e.target.value)}>
            <option value="">Add a member…</option>
            {profiles.filter((p) => !members.some((m) => m.user_id === p.id)).map((p) => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}
          </select>
        </>}
        {members.map((m) => {
          const p = person(m.user_id);
          const self = m.user_id === userId;
          return <div className="ibx-member" key={m.user_id}>
            <Avatar name={nameOf(p)} src={p?.avatar_url} size={30} online={self || online.has(m.user_id)} />
            <span><b>{self ? "You" : nameOf(p)}</b><small>{m.role === "admin" ? "Admin" : `@${p?.username || "member"}`}</small></span>
            {!self && <button type="button" className="ibx-icon" onClick={() => callMute(m.user_id)} aria-pressed={mutedCallers.has(m.user_id)}
              aria-label={mutedCallers.has(m.user_id) ? `Let ${nameOf(p)}'s calls ring` : `Silence ${nameOf(p)}'s calls`} title={mutedCallers.has(m.user_id) ? "Calls silenced" : "Silence calls"}>
              {mutedCallers.has(m.user_id) ? <PhoneOff size={14} /> : <Phone size={14} />}</button>}
            {admin && !self && <details className="ibx-manage"><summary aria-label={`Manage ${nameOf(p)}`}>•••</summary><div>
              <button type="button" onClick={() => void act(m.role === "admin" ? "demote" : "promote", m.user_id)}>{m.role === "admin" ? "Dismiss admin" : "Make admin"}</button>
              <button type="button" className="is-danger" onClick={() => void ask(`Remove ${nameOf(p)} from this group?`, "Remove member", "Remove").then((ok) => { if (ok) void act("remove", m.user_id); })}>Remove</button>
            </div></details>}
          </div>;
        })}
      </section>}

      <section>
        <div className="ibx-filters" role="tablist" aria-label="Shared in this conversation">
          {(["media", "files", "links", "projects"] as const).map((t) => <button type="button" role="tab" aria-selected={tab === t} key={t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
        </div>
        {tab === "media" && (media.length ? <div className="ibx-media-grid">{media.slice(0, 12).map((a) => {
          const url = thumbs[a.path];
          const kind = attachmentKind(a) as "image" | "video";
          return <button type="button" key={a.path} disabled={!url} onClick={() => onMedia({ url, type: kind, name: a.name })} aria-label={`Open ${a.name}`}>
            {url && (kind === "image" ? <img src={url} alt="" loading="lazy" /> : <video src={url} muted preload="metadata" />)}</button>;
        })}</div> : <p className="ibx-muted">Photos and videos shared here appear in this grid.</p>)}
        {tab === "files" && (files.length ? files.slice(0, 20).map((a) => <a className="ibx-file" key={a.path} href={thumbs[a.path]} download={a.name} target="_blank" rel="noreferrer"><FileText size={16} /><span>{a.name}<small>{fileSize(a.size)}</small></span></a>) : <p className="ibx-muted">No files yet.</p>)}
        {tab === "links" && (links.length ? links.slice(0, 30).map((l) => <a className="ibx-link" key={l} href={l} target="_blank" rel="noreferrer">{l}</a>) : <p className="ibx-muted">Links sent here will be listed.</p>)}
        {tab === "projects" && (shared.length ? shared.map((id) => <button type="button" className="ibx-pinrow" key={id} onClick={() => onPreview(id)}><b>{projects.find((p) => p.id === id)?.title || "Project"}</b><span>Preview beside the chat</span></button>) : <p className="ibx-muted">Projects shared here will be listed.</p>)}
      </section>

      <section className="ibx-actions">
        <button type="button" onClick={download} disabled={!rows.length}><Download size={15} />Download chat</button>
        <button type="button" onClick={() => void forMe(false)}><Eraser size={15} />Clear chat</button>
        {other && <button type="button" className="is-danger" onClick={() => void block()}><Ban size={15} />{blocked ? "Unblock" : "Block"} {nameOf(other)}</button>}
        {chat.type !== "project" && <button type="button" className="is-danger" onClick={() => void forMe(true)}><Trash2 size={15} />Delete chat</button>}
        {group && <button type="button" className="is-danger" onClick={() => void ask("You will stop receiving messages from this group unless someone adds you again.", "Leave group", "Leave group").then((ok) => { if (ok) void act("leave", undefined, undefined, true); })}><LogOut size={15} />Leave group</button>}
        {group && admin && <button type="button" className="is-danger" onClick={() => void ask("This permanently deletes the group and its shared conversation for every member.", "Delete group for everyone", "Delete group").then((ok) => { if (ok) void act("delete", undefined, undefined, true); })}><Trash2 size={15} />Delete group for everyone</button>}
      </section>
    </div>
  </aside>;
}
