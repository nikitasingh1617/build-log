"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleDot, Code2, Megaphone, Search, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Avatar from "./Avatar";
import type { Conversation, Profile, Project } from "./types";
import type { Inbox } from "./useInbox";
import { nameOf } from "./util";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Read while rendering, before the dialog takes focus: this is the button that opened it.
  const [anchor] = useState(() => {
    if (typeof window === "undefined" || window.innerWidth < 760) return null;
    const button = document.activeElement?.closest?.(".ibx button");
    if (!button) return null;
    const box = button.getBoundingClientRect(), width = wide ? 560 : 420;
    const top = Math.min(box.bottom + 8, window.innerHeight - 440);
    return { position: "fixed" as const, top: Math.max(12, top), left: Math.max(12, Math.min(box.left - 40, window.innerWidth - width - 12)), width, maxHeight: `calc(100vh - ${Math.max(12, top) + 12}px)` };
  });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>("input, button")?.focus();
    return () => previous?.focus?.();
  }, []);
  return <div className="ibx-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={ref} style={anchor || undefined} className={`ibx-modal${wide ? " is-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.stopPropagation(); onClose(); }
        if (e.key !== "Tab") return;
        const items = [...ref.current!.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, a[href]")];
        const edge = e.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0])?.focus(); }
      }}>
      <header><h2>{title}</h2><button type="button" className="ibx-icon" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
      {children}
    </div>
  </div>;
}

type Option = { key: string; label: string; detail: string; avatar?: string | null; kind?: "group" | "project"; run: () => void };

/** Arrow keys to move, Enter to open. Used for Ctrl/Cmd+K and new messages. */
export function Switcher({ title, inbox, userId, peopleOnly, onClose, onChat, onPerson, onProject }: {
  title: string; inbox: Inbox; userId: string; peopleOnly?: boolean; onClose: () => void;
  onChat: (chat: Conversation) => void; onPerson: (p: Profile) => void; onProject: (p: Project) => void;
}) {
  const [term, setTerm] = useState("");
  const [index, setIndex] = useState(0);
  const q = term.trim().toLowerCase();
  const options = useMemo<Option[]>(() => {
    const has = (value: string) => value.toLowerCase().includes(q);
    const chats: Option[] = peopleOnly ? [] : inbox.conversations.map((c) => ({ c, d: inbox.describe(c) }))
      .filter(({ d }) => has(`${d.title} ${d.people.map((p) => `${p.full_name || ""} ${p.username}`).join(" ")}`)).slice(0, 8)
      .map(({ c, d }) => ({ key: c.id, label: d.title, detail: c.type === "direct" ? "Direct message" : c.type === "group" ? "Group" : "Project discussion", avatar: d.avatar, kind: c.type === "direct" ? undefined : c.type, run: () => onChat(c) }));
    const people: Option[] = inbox.profiles.filter((p) => p.id !== userId && has(`${p.full_name || ""} ${p.username}`)).slice(0, peopleOnly ? 30 : 6)
      .map((p) => ({ key: p.id, label: nameOf(p), detail: `@${p.username}`, avatar: p.avatar_url, run: () => onPerson(p) }));
    const projects: Option[] = peopleOnly || !q ? [] : inbox.projects.filter((p) => has(p.title)).slice(0, 5)
      .map((p) => ({ key: `p-${p.id}`, label: p.title, detail: "Project discussion", avatar: p.thumbnail_url, kind: "project" as const, run: () => onProject(p) }));
    return [...chats, ...people, ...projects];
  }, [inbox, onChat, onPerson, onProject, peopleOnly, q, userId]);
  const active = Math.min(index, Math.max(0, options.length - 1));
  useEffect(() => { document.getElementById(`ibx-option-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  return <Modal title={title} onClose={onClose}>
    <label className="ibx-search"><Search size={14} />
      <input autoFocus value={term} onChange={(e) => { setTerm(e.target.value); setIndex(0); }} placeholder={peopleOnly ? "Who do you want to message?" : "Search conversations, people, projects"} aria-label="Search"
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setIndex(Math.min(active + 1, options.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setIndex(Math.max(active - 1, 0)); }
          if (e.key === "Enter" && options[active]) { e.preventDefault(); onClose(); options[active].run(); }
        }} />
    </label>
    <div className="ibx-options" role="listbox">
      {options.map((o, i) => <button type="button" role="option" id={`ibx-option-${i}`} aria-selected={i === active} key={o.key} onMouseMove={() => setIndex(i)} onClick={() => { onClose(); o.run(); }}>
        <Avatar name={o.label} src={o.avatar} size={32} kind={o.kind} /><span><strong>{o.label}</strong><small>{o.detail}</small></span>
      </button>)}
      {!options.length && <p className="ibx-muted">Nothing matches that search.</p>}
    </div>
  </Modal>;
}

export function NewGroupDialog({ db, inbox, userId, onClose, onCreated }: { db: SupabaseClient; inbox: Inbox; userId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const people = inbox.profiles.filter((p) => p.id !== userId && `${p.full_name || ""} ${p.username}`.toLowerCase().includes(term.trim().toLowerCase()));
  async function create() {
    setBusy(true); setError("");
    const { data, error: failure } = await db.rpc("create_group", { p_name: name, p_members: picked });
    setBusy(false);
    if (failure) return setError(failure.message);
    onClose();
    onCreated(data as string);
  }
  return <Modal title="New group" onClose={onClose}>
    <form className="ibx-form" onSubmit={(e) => { e.preventDefault(); if (name.trim() && picked.length) void create(); }}>
      <input autoFocus placeholder="Group name" aria-label="Group name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <input placeholder="Find people" aria-label="Find people" value={term} onChange={(e) => setTerm(e.target.value)} />
      <div className="ibx-options">
        {people.map((p) => <label key={p.id}>
          <input type="checkbox" checked={picked.includes(p.id)} onChange={() => setPicked((list) => list.includes(p.id) ? list.filter((i) => i !== p.id) : [...list, p.id])} />
          <Avatar name={nameOf(p)} src={p.avatar_url} size={30} /><span><strong>{nameOf(p)}</strong><small>@{p.username}</small></span>
          {picked.includes(p.id) && <Check size={15} />}
        </label>)}
      </div>
      {error && <p className="ibx-error" role="alert">{error}</p>}
      <button type="submit" className="ibx-button is-primary" disabled={busy || !name.trim() || !picked.length}>{busy ? "Creating…" : `Create group${picked.length ? ` · ${picked.length + 1} members` : ""}`}</button>
    </form>
  </Modal>;
}

type Task = { id: string; title: string; status: string; project_id: string };
type Update = { id: string; summary: string; project_id: string; created_at: string };

/** Share a project, one of its updates or tasks, or add a task to your own project. */
export function ShareDialog({ db, userId, projects, onClose, onShare }: { db: SupabaseClient; userId: string; projects: Project[]; onClose: () => void; onShare: (content: string) => void }) {
  const [tab, setTab] = useState<"project" | "update" | "task">("project");
  const [term, setTerm] = useState("");
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [updates, setUpdates] = useState<Update[] | null>(null);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [beginner, setBeginner] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const own = projects.filter((p) => p.author_id === userId);
  const titleOf = (id: string) => projects.find((p) => p.id === id)?.title || "Project";
  const q = term.trim().toLowerCase();

  useEffect(() => {
    if (tab === "task" && !tasks) void db.from("help_tasks").select("id,title,status,project_id").order("created_at", { ascending: false }).limit(100).then(({ data, error: e }) => { setTasks((data || []) as Task[]); if (e) setError(e.message); });
    if (tab === "update" && !updates) void db.from("activity_events").select("id,summary,project_id,created_at").order("created_at", { ascending: false }).limit(100).then(({ data, error: e }) => { setUpdates((data || []) as Update[]); if (e) setError(e.message); });
  }, [db, tab, tasks, updates]);

  const send = (content: string) => { onShare(content); onClose(); };
  async function createTask() {
    setBusy(true); setError("");
    const { data, error: failure } = await db.from("help_tasks").insert({ project_id: target || own[0].id, title: title.trim(), beginner }).select("id,project_id").single();
    setBusy(false);
    if (failure) return setError(failure.message);
    send(`/project/${data.project_id}#task:${data.id}`);
  }

  const rows = tab === "project"
    ? [...own, ...projects.filter((p) => p.author_id !== userId)].filter((p) => p.title.toLowerCase().includes(q)).slice(0, 40)
      .map((p) => ({ key: p.id, label: p.title, detail: p.author_id === userId ? "Your project" : p.tagline || "Phoenix project", icon: <Code2 size={15} />, content: `/project/${p.id}` }))
    : tab === "task"
      ? (tasks || []).filter((t) => `${t.title} ${titleOf(t.project_id)}`.toLowerCase().includes(q))
        .map((t) => ({ key: t.id, label: t.title, detail: `${titleOf(t.project_id)} · ${t.status === "done" ? "Done" : "Open"}`, icon: <CircleDot size={15} />, content: `/project/${t.project_id}#task:${t.id}` }))
      : (updates || []).filter((u) => `${u.summary} ${titleOf(u.project_id)}`.toLowerCase().includes(q))
        .map((u) => ({ key: u.id, label: u.summary, detail: titleOf(u.project_id), icon: <Megaphone size={15} />, content: `/project/${u.project_id}#update:${u.id}` }));
  const loading = (tab === "task" && !tasks) || (tab === "update" && !updates);

  return <Modal title="Share from Phoenix" onClose={onClose} wide>
    <div className="ibx-filters" role="tablist">
      {(["project", "update", "task"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setError(""); }}>{t === "project" ? "Projects" : t === "update" ? "Updates" : "Tasks"}</button>)}
    </div>
    <label className="ibx-search"><Search size={14} /><input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder={`Find a ${tab}`} aria-label={`Find a ${tab}`} /></label>
    <div className="ibx-options">
      {rows.map((r) => <button type="button" key={r.key} onClick={() => send(r.content)}><i>{r.icon}</i><span><strong>{r.label}</strong><small>{r.detail}</small></span><em>Share</em></button>)}
      {loading && <p className="ibx-muted">Loading…</p>}
      {!loading && !rows.length && <p className="ibx-muted">{tab === "project" ? "No projects found." : tab === "task" ? "No tasks yet." : "No project updates yet."}</p>}
    </div>
    {tab === "task" && (own.length ? <form className="ibx-form is-inline" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void createTask(); }}>
      <strong>New task</strong>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="Task title" maxLength={120} />
      <select value={target || own[0].id} onChange={(e) => setTarget(e.target.value)} aria-label="Project">{own.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
      <label><input type="checkbox" checked={beginner} onChange={(e) => setBeginner(e.target.checked)} /> Beginner friendly</label>
      <button type="submit" className="ibx-button is-primary" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create and share"}</button>
    </form> : <p className="ibx-muted">Publish a project to create tasks for it.</p>)}
    {error && <p className="ibx-error" role="alert">{error}</p>}
  </Modal>;
}
