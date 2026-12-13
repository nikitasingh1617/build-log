"use client";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Person = { id: string; username: string; full_name: string | null };
type Project = { id: string; title: string };
const SHARE = /^\/project\/([\w-]+)$/;

export function useUnread(supabase: SupabaseClient, userId?: string, activeId?: string, seen = 0) {
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`unread-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => setTick((t) => t + 1))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [supabase, userId]);
  useEffect(() => {
    if (!userId) return;
    (async () => {
      if (activeId) await supabase.from("conversation_reads").upsert({ user_id: userId, conversation_id: activeId, last_read_at: new Date().toISOString() });
      const { data } = await supabase.rpc("unread_counts");
      setUnread(Object.fromEntries(((data || []) as { conversation_id: string; total: number }[]).map((r) => [r.conversation_id, Number(r.total)])));
    })();
  }, [supabase, userId, activeId, seen, tick]);
  return unread;
}

export function Badge({ n }: { n?: number }) {
  return n ? <span className="pin-badge" aria-label={`${n} unread`}>{n > 99 ? "99+" : n}</span> : null;
}

export function NewGroup({ supabase, people, onCreated }: { supabase: SupabaseClient; people: Person[]; onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("create_group", { p_name: name, p_members: picked });
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false); setName(""); setPicked([]);
    onCreated(data as string);
  }
  return (
    <div className="pin-group">
      <button type="button" className="pin-group-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Cancel" : "+ New group"}</button>
      {open && <>
        <input placeholder="Group name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="pin-group-people">{people.map((p) => (
          <label key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={() => setPicked(picked.includes(p.id) ? picked.filter((i) => i !== p.id) : [...picked, p.id])} /> {p.full_name || p.username}</label>
        ))}</div>
        <button type="button" className="pin-primary" disabled={busy || !name.trim() || !picked.length} onClick={create}>Create group</button>
        {error && <p role="alert">{error}</p>}
      </>}
    </div>
  );
}

export function ShareProject({ projects, disabled, onShare }: { projects: Project[]; disabled: boolean; onShare: (content: string) => void }) {
  return (
    <select className="pin-share" aria-label="Share a project" value="" disabled={disabled} onChange={(e) => onShare(`/project/${e.target.value}`)}>
      <option value="">Share a project…</option>
      {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
    </select>
  );
}

export function MessageBody({ content, projects, onOpen }: { content: string; projects: Project[]; onOpen: (id: string) => void }) {
  const id = content.match(SHARE)?.[1];
  if (!id) return <>{content}</>;
  return <button type="button" className="pin-shared" onClick={() => onOpen(id)}><small>Shared project</small><strong>{projects.find((p) => p.id === id)?.title || "Open project"}</strong></button>;
}

export function ProjectPane({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <div className="pin-pane">
      <div><a href={`/project/${id}`}>Open full page</a><button type="button" onClick={onClose}>Close</button></div>
      <iframe src={`/project/${id}`} title="Shared project" />
    </div>
  );
}

type Message = { id: string; conversation_id: string; sender_id: string; content: string; created_at: string };

export function ChatDetails({ messages, people, projects, onOpen }: { messages: Message[]; people: Person[]; projects: Project[]; onOpen: (id: string) => void }) {
  const [term, setTerm] = useState("");
  const nameOf = (id: string) => people.find((p) => p.id === id)?.username || "member";
  const shared = [...new Set(messages.flatMap((m) => m.content.match(SHARE)?.[1] ?? []))];
  const links = [...new Set(messages.flatMap((m) => m.content.match(/https?:\/\/[^\s<>"]+/g) ?? []))];
  const found = term.trim() ? messages.filter((m) => m.content.toLowerCase().includes(term.trim().toLowerCase())) : [];
  const members = [...new Set(messages.map((m) => m.sender_id))];

  function download() {
    const text = messages.map((m) => `[${new Date(m.created_at).toLocaleString()}] ${nameOf(m.sender_id)}: ${m.content}`).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "pin-chat.txt" });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="pin-details">
      <section>
        <h2>Search this chat</h2>
        <input type="search" placeholder="Find a message" aria-label="Find a message" value={term} onChange={(e) => setTerm(e.target.value)} />
        {term.trim() && (found.length ? <ul>{found.map((m) => <li key={m.id}><strong>{nameOf(m.sender_id)}</strong> {m.content}</li>)}</ul> : <p>No matching messages.</p>)}
      </section>
      <section>
        <h2>Shared projects</h2>
        {shared.length ? <ul>{shared.map((id) => <li key={id}><button type="button" onClick={() => onOpen(id)}>{projects.find((p) => p.id === id)?.title || "Project"}</button></li>)}</ul> : <p>Projects shared here will be listed.</p>}
      </section>
      <section>
        <h2>Links</h2>
        {links.length ? <ul>{links.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer">{l}</a></li>)}</ul> : <p>Links sent here will be listed.</p>}
      </section>
      <section>
        <h2>Activity</h2>
        <p>{messages.length} {messages.length === 1 ? "message" : "messages"}</p>
        {members.length > 0 && <ul>{members.map((id) => <li key={id}><a href={`/profile/${encodeURIComponent(nameOf(id))}`}>@{nameOf(id)}</a></li>)}</ul>}
        <button type="button" className="pin-primary" onClick={download} disabled={!messages.length}>Download chat</button>
      </section>
    </div>
  );
}
