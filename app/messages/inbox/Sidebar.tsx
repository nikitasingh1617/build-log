"use client";

import { useMemo, useState } from "react";
import { BellOff, MessageSquarePlus, Phone, Search, UsersRound } from "lucide-react";
import { Badge } from "../extras";
import type { ActiveCall } from "@/app/components/GlobalCalls";
import Avatar from "./Avatar";
import type { Conversation, Profile, Project } from "./types";
import type { Inbox } from "./useInbox";
import { preview, shortTime } from "./util";

type Filter = "all" | "direct" | "group" | "project";

export default function Sidebar({ inbox, userId, activeId, online, calls, onOpen, onPerson, onProject, onNewChat, onNewGroup, onSwitcher }: {
  inbox: Inbox; userId: string; activeId?: string; online: ReadonlySet<string>; calls: ActiveCall[];
  onOpen: (chat: Conversation) => void; onPerson: (person: Profile) => void; onProject: (project: Project) => void;
  onNewChat: () => void; onNewGroup: () => void; onSwitcher: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [term, setTerm] = useState("");
  const { conversations, summaries, states, describe, loading, profiles, projects } = inbox;
  const q = term.trim().toLowerCase();

  const rows = useMemo(() => conversations
    .map((chat) => ({ chat, info: describe(chat), summary: summaries[chat.id] }))
    .filter(({ chat, summary }) => {
      const state = states[chat.id];
      if (state?.hidden && !summary?.unread && chat.id !== activeId) return false;
      // Direct chats that were opened but never used stay out of the way.
      return chat.type !== "project" || !!summary?.last_at || chat.id === activeId;
    })
    .sort((a, b) => (b.summary?.last_at || b.chat.created_at).localeCompare(a.summary?.last_at || a.chat.created_at)),
  [activeId, conversations, describe, states, summaries]);

  const unreadFor = (type: Filter) => rows.filter((r) => type === "all" || r.chat.type === type)
    .reduce((n, r) => n + (states[r.chat.id]?.muted || r.chat.id === activeId ? 0 : r.summary?.unread || 0), 0);
  const shown = rows.filter((r) => (filter === "all" || r.chat.type === filter)
    && (!q || `${r.info.title} ${r.info.people.map((p) => `${p.full_name || ""} ${p.username}`).join(" ")}`.toLowerCase().includes(q)));

  const directWith = new Set(rows.filter((r) => r.chat.type === "direct").map((r) => r.info.other?.id));
  const newPeople = q && (filter === "all" || filter === "direct")
    ? profiles.filter((p) => p.id !== userId && !directWith.has(p.id) && `${p.full_name || ""} ${p.username}`.toLowerCase().includes(q)).slice(0, 6) : [];
  const listedProjects = new Set(shown.map((r) => r.chat.project_id));
  const moreProjects = (filter === "project" || q) ? projects.filter((p) => !listedProjects.has(p.id) && (!q || p.title.toLowerCase().includes(q))).slice(0, filter === "project" ? 50 : 5) : [];

  return <aside className="ibx-side" aria-label="Conversations">
    <header className="ibx-side-head">
      <h1>Inbox</h1>
      <button type="button" className="ibx-icon" onClick={onNewGroup} aria-label="New group" title="New group"><UsersRound size={17} /></button>
      <button type="button" className="ibx-icon" onClick={onNewChat} aria-label="New message" title="New message"><MessageSquarePlus size={17} /></button>
    </header>
    <label className="ibx-search">
      <Search size={14} />
      <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search people and chats" aria-label="Search people and chats"
        onKeyDown={(e) => { if (e.key === "Escape") setTerm(""); }} />
      <button type="button" onClick={onSwitcher} aria-label="Quick switcher" title="Quick switcher"><kbd>Ctrl K</kbd></button>
    </label>
    <div className="ibx-filters" role="tablist" aria-label="Filter conversations">
      {([["all", "All"], ["direct", "Direct"], ["group", "Groups"], ["project", "Projects"]] as const).map(([key, label]) =>
        <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>
          {label}{key !== "all" && unreadFor(key) > 0 && <i aria-label="unread" />}
        </button>)}
    </div>

    <div className="ibx-list">
      {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="ibx-skeleton-row"><span /><div><b /><i /></div></div>)}
      {!loading && shown.map(({ chat, info, summary }) => {
        const muted = states[chat.id]?.muted;
        const call = calls.find((c) => c.conversationId === chat.id);
        const unread = chat.id === activeId ? 0 : summary?.unread || 0;
        const cleared = states[chat.id]?.cleared_at;
        const last = summary?.last_at && (!cleared || summary.last_at > cleared) ? summary : null;
        const sender = last?.last_sender === userId ? "You: "
          : chat.type !== "direct" && last?.last_sender ? `${(inbox.byId.get(last.last_sender)?.full_name || inbox.byId.get(last.last_sender)?.username || "").split(" ")[0]}: ` : "";
        return <button type="button" key={chat.id} data-chat={chat.id} className={`ibx-row${chat.id === activeId ? " is-active" : ""}${unread ? " is-unread" : ""}`} onClick={() => onOpen(chat)}>
          <Avatar name={info.title} src={info.avatar} size={40} kind={chat.type === "direct" ? undefined : chat.type}
            online={chat.type === "direct" && info.other ? online.has(info.other.id) : undefined} />
          <span className="ibx-row-text">
            <span><strong>{info.title}</strong>{muted && <BellOff size={11} aria-label="Muted" />}<time>{shortTime(last?.last_at)}</time></span>
            <span>
              {call ? <em className="ibx-live"><Phone size={11} /> Call in progress</em>
                : <small>{last ? sender + preview(last.last_content, last.last_attachment_type) : "No messages yet"}</small>}
              <Badge n={unread} />
            </span>
          </span>
        </button>;
      })}

      {newPeople.length > 0 && <><h2>People</h2>{newPeople.map((p) =>
        <button type="button" key={p.id} className="ibx-row" onClick={() => { setTerm(""); onPerson(p); }}>
          <Avatar name={p.full_name || p.username} src={p.avatar_url} size={40} online={online.has(p.id)} />
          <span className="ibx-row-text"><span><strong>{p.full_name || p.username}</strong></span><span><small>@{p.username} · Start a chat</small></span></span>
        </button>)}</>}

      {moreProjects.length > 0 && <><h2>Project discussions</h2>{moreProjects.map((p) =>
        <button type="button" key={p.id} className="ibx-row" onClick={() => { setTerm(""); onProject(p); }}>
          <Avatar name={p.title} src={p.thumbnail_url} size={40} kind="project" />
          <span className="ibx-row-text"><span><strong>{p.title}</strong></span><span><small>Open discussion</small></span></span>
        </button>)}</>}

      {!loading && !shown.length && !newPeople.length && !moreProjects.length && <div className="ibx-list-empty">
        <p>{q ? "Nothing matches that search." : filter === "group" ? "No groups yet." : filter === "project" ? "No project discussions yet." : "No conversations yet."}</p>
        {!q && filter !== "project" && <button type="button" className="ibx-button" onClick={filter === "group" ? onNewGroup : onNewChat}>{filter === "group" ? "Create a group" : "Start a conversation"}</button>}
      </div>}
    </div>
  </aside>;
}
