"use client";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

type Person = { id: string; username: string; full_name: string | null };
type Project = { id: string; title: string };
const SHARE = /^\/project\/([\w-]+)$/;

export function useUnread(supabase: SupabaseClient, userId?: string, activeId?: string, seen = 0) {
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`unread-${userId}-${Math.random()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => setTick((t) => t + 1))
      .subscribe();
    const refresh = () => { if (!activeId) setTick((t) => t + 1); };
    window.addEventListener("pin-chat-read", refresh);
    return () => { window.removeEventListener("pin-chat-read", refresh); void supabase.removeChannel(channel); };
  }, [supabase, userId, activeId]);
  useEffect(() => {
    if (!userId) return;
    (async () => {
      if (activeId) await supabase.from("conversation_reads").upsert({ user_id: userId, conversation_id: activeId, last_read_at: new Date().toISOString() });
      if (activeId) await supabase.from("conversation_reads").update({ hidden: false }).eq("user_id", userId).eq("conversation_id", activeId);
      if (activeId) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("recipient_id", userId).eq("href", `/messages?chat=${activeId}`).is("read_at", null);
      const { data } = await supabase.rpc("unread_counts");
      setUnread(Object.fromEntries(((data || []) as { conversation_id: string; total: number }[]).map((r) => [r.conversation_id, Number(r.total)])));
      if (activeId) window.dispatchEvent(new Event("pin-chat-read"));
    })();
  }, [supabase, userId, activeId, seen, tick]);
  return unread;
}


export function VoiceMessagePlayer({ src }: { src: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const bars = [9,14,19,12,23,17,11,26,16,21,10,15,24,13,18,27,12,20,15,25,11,17,22,13,19,10,24,16,21,12,18,26,14,20];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () => setCurrent(audio.currentTime || 0);
    let durationProbeStarted = false;
    const metadata = () => {
      const finiteDuration = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : audio.seekable.length && Number.isFinite(audio.seekable.end(audio.seekable.length - 1))
          ? audio.seekable.end(audio.seekable.length - 1)
          : 0;
      if (finiteDuration > 0) {
        setDuration(finiteDuration);
        return;
      }

      // MediaRecorder WebM files can report Infinity until the browser seeks
      // to the end and discovers the container's duration. Probe once, then
      // restore the playhead so the voice note still starts from the beginning.
      if (audio.duration === Infinity && !durationProbeStarted && audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
        durationProbeStarted = true;
        const previousTime = audio.currentTime || 0;
        const finishProbe = () => {
          const discovered = Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : audio.seekable.length
              ? audio.seekable.end(audio.seekable.length - 1)
              : 0;
          if (discovered > 0) setDuration(discovered);
          audio.removeEventListener("seeked", finishProbe);
          try { audio.currentTime = previousTime; } catch {}
        };
        audio.addEventListener("seeked", finishProbe, { once: true });
        try { audio.currentTime = 1e101; } catch { audio.removeEventListener("seeked", finishProbe); }
      }
    };
    const update = () => {
      setCurrent(audio.currentTime || 0);
      metadata();
    };
    const ended = () => { setPlaying(false); setCurrent(0); };
    const error = () => setFailed(true);
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("loadedmetadata", metadata);
    audio.addEventListener("durationchange", metadata);
    audio.addEventListener("loadeddata", metadata);
    audio.addEventListener("canplay", metadata);
    audio.addEventListener("progress", metadata);
    audio.addEventListener("seeked", metadata);
    audio.addEventListener("ended", ended);
    audio.addEventListener("error", error);
    // Metadata can be available before the effect subscribes (especially for
    // cached voice notes). Read the current element state as well as events.
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) metadata();
    else audio.load();
    if (audio.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) update();
    return () => {
      audio.removeEventListener("timeupdate", update);
      audio.removeEventListener("loadedmetadata", metadata);
      audio.removeEventListener("durationchange", metadata);
      audio.removeEventListener("loadeddata", metadata);
      audio.removeEventListener("canplay", metadata);
      audio.removeEventListener("progress", metadata);
      audio.removeEventListener("seeked", metadata);
      audio.removeEventListener("ended", ended);
      audio.removeEventListener("error", error);
    };
  }, [src]);

  const format = (seconds: number) => {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
  };
  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = playbackRate; }, [playbackRate]);
  const totalLabel = duration > 0 ? format(duration) : failed ? "Unavailable" : "--:--";
  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try { await audio.play(); setPlaying(true); } catch { setFailed(true); }
    } else { audio.pause(); setPlaying(false); }
  };
  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = (value / 100) * duration;
    setCurrent(audio.currentTime);
  };

  return (
    <div className="phoenix-voice-player" role="group" aria-label="Audio message">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button type="button" className="phoenix-voice-play" onClick={() => void toggle()} aria-label={playing ? "Pause voice message" : "Play voice message"} disabled={failed}>
        {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
      </button>
      <div className="phoenix-voice-track">
        <button type="button" className="phoenix-voice-wave" aria-label="Seek voice message" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); seek(((event.clientX - rect.left) / rect.width) * 100); }}>
          {bars.map((height, index) => <i key={index} style={{ height: `${height}px`, opacity: index / bars.length <= progress / 100 ? 1 : .42 }} />)}
        </button>
        <div className="phoenix-voice-meta"><span>{format(current)}</span><span>{totalLabel}</span></div>
      </div>
      <div className="phoenix-voice-side-controls">
        <button type="button" className="phoenix-voice-speed" aria-label={`Playback speed ${playbackRate} times. Change speed`} title="Change playback speed" onClick={() => setPlaybackRate((rate) => rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1)}>{playbackRate}x</button>
      </div>
    </div>
  );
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
  if (id) return <button type="button" className="pin-shared" onClick={() => onOpen(id)}><small>Shared project</small><strong>{projects.find((p) => p.id === id)?.title || "Open project"}</strong></button>;
  const parts = content.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s<>"]+|@[A-Za-z0-9_]+)/g);
  return <>{parts.map((part, index) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={index}>{part.slice(1, -1)}</em>;
    if (/^`[^`]+`$/.test(part)) return <code key={index} className="rounded bg-black/20 px-1.5 py-0.5 text-[.92em]">{part.slice(1, -1)}</code>;
    if (/^https?:\/\//.test(part)) return <a key={index} href={part} target="_blank" rel="noreferrer" className="text-orange-300 underline underline-offset-2">{part}</a>;
    if (/^@[A-Za-z0-9_]+$/.test(part)) return <Link key={index} href={`/profile/${encodeURIComponent(part.slice(1))}`} className="rounded bg-orange-500/10 px-1 text-orange-300">{part}</Link>;
    return <span key={index}>{part}</span>;
  })}</>;
}

export function ProjectPane({
  id,
  onClose,
  expanded,
  onToggleExpanded,
  projectPercent,
  onResize,
}: {
  id: string;
  onClose: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  projectPercent: number;
  onResize: (projectPercent: number) => void;
}) {
  const projectUrl = `/project/${encodeURIComponent(id)}`;
  return (
    <aside className={`pin-pane${expanded ? " is-expanded" : ""}`} aria-label="Shared project preview">
      {!expanded && <div
        className="pin-pane-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat and project panels"
        aria-valuemin={22}
        aria-valuemax={60}
        aria-valuenow={projectPercent}
        tabIndex={0}
        title="Drag to resize chat and project"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const grid = event.currentTarget.closest(".pin-chat-grid");
          const bounds = grid?.getBoundingClientRect();
          if (!bounds || !bounds.width) return;
          const projectPercent = ((bounds.right - event.clientX) / bounds.width) * 100;
          onResize(Math.max(22, Math.min(60, Math.round(projectPercent))));
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") { event.preventDefault(); onResize(Math.min(60, projectPercent + 2)); }
          if (event.key === "ArrowRight") { event.preventDefault(); onResize(Math.max(22, projectPercent - 2)); }
        }}
      />}
      <div className="pin-pane-toolbar">
        <span className="pin-pane-title">Project preview</span>
        <div className="pin-pane-actions">
          <a href={projectUrl} className="pin-pane-open">Open full page</a>
          <button type="button" onClick={onToggleExpanded} aria-label={expanded ? "Restore split view" : "Expand project"}>
            {expanded ? "Restore split" : "Expand"}
          </button>
          <button type="button" onClick={onClose} aria-label="Close project preview">Close</button>
        </div>
      </div>
      <iframe src={projectUrl} title="Shared project preview" />
    </aside>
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

type Face = Person & { avatar_url: string | null };

function Avatar({ url, name }: { url?: string | null; name: string }) {
  return <span className="pin-face">{url ? <img src={url} alt="" /> : name.slice(0, 1).toUpperCase()}</span>;
}

export function Suggestions({ people, onPick }: { people: Face[]; onPick: (person: Face) => void }) {
  return (
    <div className="pin-suggest" aria-label="Student suggestions">
      {people.length ? people.slice(0, 8).map((p) => (
        <button type="button" key={p.id} onClick={() => onPick(p)}>
          <Avatar url={p.avatar_url} name={p.full_name || p.username} />
          <span><strong>{p.full_name || p.username}</strong><small>@{p.username}</small></span>
        </button>
      )) : <p>No students match that name.</p>}
    </div>
  );
}

export function ChatList({ title, empty, rows, activeId, unread, onOpen, children }: {
  title: string; empty: string; rows: { id: string; name: string; url?: string | null }[];
  activeId?: string; unread: Record<string, number>; onOpen: (id: string) => void; children?: React.ReactNode;
}) {
  return (
    <section className="pin-list">
      <h2>{title}</h2>
      {children}
      {rows.map((row) => (
        <button type="button" key={row.id} className={row.id === activeId ? "selected" : ""} onClick={() => onOpen(row.id)}>
          <Avatar url={row.url} name={row.name} />
          <strong>{row.name}</strong>
          <Badge n={unread[row.id]} />
        </button>
      ))}
      {!rows.length && <p>{empty}</p>}
    </section>
  );
}
