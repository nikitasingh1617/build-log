"use client";

import { useEffect, useRef, useState } from "react";
import { Bold, Code, FileText, FolderPlus, Italic, Mic, Paperclip, Pause, Play, Send, Smile, Square, Trash2, X, AtSign, Loader2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { VoiceMessagePlayer } from "../extras";
import { describeMediaError } from "@/lib/calls/engine";
import type { Attachment, Message, Profile } from "./types";
import { fileSize, nameOf, preview } from "./util";

const EMOJI = ["😀", "😂", "🥹", "😍", "😎", "🤔", "🔥", "🚀", "🎉", "👏", "💡", "👀", "❤️", "🙏", "✨", "💯", "🙌", "👍", "👎", "😭", "🤝", "💻", "⚡", "🥳"];
const MAX_FILES = 5;
const EXT_TYPES: Record<string, string> = { md: "text/markdown", csv: "text/csv", txt: "text/plain", json: "application/json", zip: "application/zip", mov: "video/quicktime", m4a: "audio/mp4" };
// Unsent drafts survive switching between conversations.
const drafts = new Map<string, { text: string; files: Attachment[] }>();

export type ComposerHandle = { addFiles: (files: FileList | File[]) => void };

export default function Composer({ db, chatId, userId, title, direct, people, replyTo, editing, replyName, onCancel, onSend, onSaveEdit, onTyping, onShare, onError, onEditLast, handle }: {
  db: SupabaseClient; chatId: string; userId: string; title: string; direct: boolean; people: Profile[];
  replyTo: Message | null; editing: Message | null; replyName: string; onCancel: () => void;
  onSend: (content: string, files: Attachment[], replyTo: string | null) => void; onSaveEdit: (id: string, content: string) => Promise<void>;
  onTyping: () => void; onShare: () => void; onError: (message: string) => void; onEditLast: () => void;
  handle: React.MutableRefObject<ComposerHandle | null>;
}) {
  const [text, setText] = useState(() => drafts.get(chatId)?.text || "");
  const [files, setFiles] = useState<Attachment[]>(() => drafts.get(chatId)?.files || []);
  const [uploading, setUploading] = useState(0);
  const [emoji, setEmoji] = useState(false);
  const [mention, setMention] = useState<{ query: string; index: number } | null>(null);
  const [recording, setRecording] = useState<{ paused: boolean; seconds: number } | null>(null);
  const [voice, setVoice] = useState<{ blob: Blob; url: string } | null>(null);
  const [micError, setMicError] = useState("");
  const [saving, setSaving] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discarding = useRef(false);
  const count = useRef(files.length);
  count.current = files.length;

  useEffect(() => { if (!editing) drafts.set(chatId, { text, files }); }, [chatId, editing, files, text]);
  useEffect(() => () => {
    discarding.current = true;
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);
  useEffect(() => () => { if (voice) URL.revokeObjectURL(voice.url); }, [voice]);

  const before = useRef("");
  useEffect(() => {
    if (editing) { before.current = text; setText(editing.content); }
    else if (before.current !== "" || text) { setText(before.current || drafts.get(chatId)?.text || ""); before.current = ""; }
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (replyTo || editing) area.current?.focus(); }, [replyTo, editing]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);
  useEffect(() => {
    if (!recording || recording.paused) return;
    const t = setInterval(() => setRecording((r) => (r ? { ...r, seconds: r.seconds + 1 } : r)), 1000);
    return () => clearInterval(t);
  }, [recording?.paused, !!recording]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!emoji) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !picker.current?.contains(e.target as Node)) setEmoji(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [emoji]);

  async function upload(blob: Blob, name: string): Promise<Attachment | null> {
    if (blob.size > 15 * 1024 * 1024) { onError(`${name}: files must be 15 MB or smaller.`); return null; }
    const safe = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90);
    const path = `${chatId}/${userId}/${crypto.randomUUID()}-${safe}`;
    const type = blob.type.split(";")[0] || EXT_TYPES[name.split(".").pop()?.toLowerCase() || ""] || "application/octet-stream";
    const { error } = await db.storage.from("chat-attachments").upload(path, blob, { contentType: type, upsert: false });
    if (error) { onError(/mime type/i.test(error.message) ? `${name}: this file type can't be shared.` : error.message); return null; }
    return { path, name, type, size: blob.size };
  }

  async function addFiles(list: FileList | File[]) {
    const room = MAX_FILES - count.current;
    const picked = [...list];
    if (picked.length > room) onError(`A message can contain up to ${MAX_FILES} attachments.`);
    for (const file of picked.slice(0, Math.max(0, room))) {
      count.current += 1;
      setUploading((n) => n + 1);
      const uploaded = await upload(file, file.name || "pasted-image.png");
      setUploading((n) => n - 1);
      if (uploaded) setFiles((f) => [...f, uploaded].slice(0, MAX_FILES));
    }
  }
  handle.current = { addFiles: (list) => void addFiles(list) };

  async function record() {
    setMicError("");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return setMicError("Voice notes need a supported browser and a secure HTTPS connection.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const next = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      discarding.current = false;
      next.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      next.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (discarding.current) return;
        const blob = new Blob(chunks, { type: next.mimeType || "audio/webm" });
        if (!blob.size) return onError("The recording was empty. Please try again.");
        setVoice({ blob, url: URL.createObjectURL(blob) });
      };
      recorder.current = next;
      next.start(250);
      setRecording({ paused: false, seconds: 0 });
    } catch (cause) {
      setMicError(describeMediaError(cause, "Microphone"));
    }
  }
  function stopRecording(discard: boolean) {
    discarding.current = discard;
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    setRecording(null);
  }
  function togglePause() {
    const r = recorder.current;
    if (!r) return;
    if (r.state === "recording") { r.pause(); setRecording((x) => x && { ...x, paused: true }); }
    else if (r.state === "paused") { r.resume(); setRecording((x) => x && { ...x, paused: false }); }
  }

  const canSend = !saving && !uploading && !recording && (editing ? !!text.trim() : !!(text.trim() || files.length || voice));

  async function submit() {
    if (!canSend) return;
    if (editing) {
      setSaving(true);
      try { await onSaveEdit(editing.id, text.trim()); onCancel(); }
      catch (e) { onError(e instanceof Error ? e.message : "Could not save the edit."); }
      setSaving(false);
      return;
    }
    let attachments = files;
    let content = text.trim();
    if (voice) {
      if (attachments.length >= MAX_FILES) return onError("Remove one file before sending this voice note.");
      setSaving(true);
      const extension = voice.blob.type.includes("ogg") ? "ogg" : voice.blob.type.includes("mp4") ? "m4a" : "webm";
      const audio = new Blob([voice.blob], { type: voice.blob.type.split(";")[0] || "audio/webm" });
      const uploaded = await upload(audio, `voice-note-${Date.now()}.${extension}`);
      setSaving(false);
      if (!uploaded) return;
      attachments = [...attachments, uploaded];
      content ||= "🎙️ Voice message";
    }
    // The database requires text on every message; this label is never shown.
    content ||= "📎 Attachment";
    setText(""); setFiles([]); setVoice(null); setMention(null);
    drafts.delete(chatId);
    onSend(content, attachments, replyTo?.id ?? null);
    onCancel();
  }

  function wrap(marker: string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const chosen = text.slice(a, b) || "text";
    setText(text.slice(0, a) + marker + chosen + marker + text.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + marker.length, a + marker.length + chosen.length); });
  }
  function insert(value: string) {
    const el = area.current;
    const at = el?.selectionStart ?? text.length;
    setText(text.slice(0, at) + value + text.slice(el?.selectionEnd ?? at));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + value.length, at + value.length); });
  }

  const matches = mention ? people.filter((p) => p.id !== userId && `${p.username} ${p.full_name || ""}`.toLowerCase().includes(mention.query)).slice(0, 6) : [];
  function track(value: string, caret: number) {
    const found = value.slice(0, caret).match(/(?:^|\s)@([\w-]*)$/);
    setMention(found ? { query: found[1].toLowerCase(), index: 0 } : null);
  }
  function complete(person: Profile) {
    const el = area.current!;
    const head = text.slice(0, el.selectionStart).replace(/@[\w-]*$/, `@${person.username} `);
    setText(head + text.slice(el.selectionStart));
    setMention(null);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(head.length, head.length); });
  }

  const time = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return <form className="ibx-composer" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
    {(replyTo || editing) && <div className="ibx-context">
      <div><strong>{editing ? "Editing message" : `Replying to ${replyName}`}</strong><span>{preview((editing || replyTo)!.content, (editing || replyTo)!.attachments[0]?.type)}</span></div>
      <button type="button" className="ibx-icon" onClick={onCancel} aria-label="Cancel"><X size={15} /></button>
    </div>}
    {micError && <div className="ibx-context is-error" role="alert"><div><strong>Voice note</strong><span>{micError}</span></div>
      <button type="button" className="ibx-button" onClick={() => void record()}>Try again</button>
      <button type="button" className="ibx-icon" onClick={() => setMicError("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {(files.length > 0 || uploading > 0) && <div className="ibx-pending-files">
      {files.map((f) => <span key={f.path}><FileText size={13} />{f.name}<small>{fileSize(f.size)}</small>
        <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((list) => list.filter((x) => x.path !== f.path))}><X size={12} /></button></span>)}
      {uploading > 0 && <span><Loader2 size={13} className="ibx-spin" />Uploading {uploading}…</span>}
    </div>}
    {matches.length > 0 && <ul className="ibx-mentions" role="listbox" aria-label="Mention someone">
      {matches.map((p, i) => <li key={p.id}><button type="button" role="option" aria-selected={i === mention!.index} onMouseDown={(e) => { e.preventDefault(); complete(p); }}><b>{nameOf(p)}</b><small>@{p.username}</small></button></li>)}
    </ul>}

    {recording ? <div className="ibx-recording">
      <span className={recording.paused ? "is-paused" : ""} />
      <div aria-hidden="true">{Array.from({ length: 32 }, (_, i) => <i key={i} style={{ height: 6 + ((i * 17) % 21), animationDelay: `${i * 30}ms`, animationPlayState: recording.paused ? "paused" : "running" }} />)}</div>
      <strong role="timer">{time(recording.seconds)}</strong>
      <button type="button" className="ibx-icon" onClick={togglePause} aria-label={recording.paused ? "Resume recording" : "Pause recording"}>{recording.paused ? <Play size={15} /> : <Pause size={15} />}</button>
      <button type="button" className="ibx-icon" onClick={() => stopRecording(true)} aria-label="Discard recording"><Trash2 size={15} /></button>
      <button type="button" className="ibx-button is-primary" onClick={() => stopRecording(false)}><Square size={12} /> Done</button>
    </div> : <>
      {voice && <div className="ibx-voice-draft"><VoiceMessagePlayer src={voice.url} /><button type="button" className="ibx-icon" onClick={() => setVoice(null)} aria-label="Discard voice message"><Trash2 size={15} /></button></div>}
      <textarea ref={area} rows={1} value={text} maxLength={5000}
        aria-label="Write a message. Enter to send, Shift plus Enter for a new line."
        placeholder={editing ? "Edit your message…" : replyTo ? "Write a reply…" : `Message ${direct ? "@" : ""}${title}`}
        onChange={(e) => { setText(e.target.value); track(e.target.value, e.target.selectionStart); if (e.target.value) onTyping(); }}
        onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void addFiles(e.clipboardData.files); } }}
        onBlur={() => setMention(null)}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); return setMention({ ...mention!, index: (mention!.index + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length }); }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return complete(matches[mention!.index] || matches[0]); }
            if (e.key === "Escape") return setMention(null);
          }
          if (e.key === "Escape" && (replyTo || editing)) onCancel();
          if (e.key === "ArrowUp" && !text && !editing) { e.preventDefault(); onEditLast(); }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
        }} />
    </>}

    <div className="ibx-composer-bar">
      <label className="ibx-icon" title="Attach files">
        <Paperclip size={16} />
        <input type="file" multiple aria-label="Attach files" disabled={!!editing} onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
      </label>
      <button type="button" className="ibx-icon" onClick={() => void record()} disabled={!!recording || !!voice || !!editing} aria-label="Record voice message" title="Voice note"><Mic size={16} /></button>
      <button type="button" className="ibx-icon" onClick={onShare} disabled={!!editing} aria-label="Share a project, update or task" title="Share from Phoenix"><FolderPlus size={16} /></button>
      <div className="ibx-emoji" ref={picker}>
        <button type="button" className="ibx-icon" onClick={() => setEmoji((v) => !v)} aria-label="Insert emoji" aria-expanded={emoji} title="Emoji"><Smile size={16} /></button>
        {emoji && <div className="ibx-pop" role="dialog" aria-label="Choose an emoji">{EMOJI.map((x) => <button key={x} type="button" aria-label={`Insert ${x}`} onClick={() => { insert(x); setEmoji(false); }}>{x}</button>)}</div>}
      </div>
      <i className="ibx-sep" />
      <button type="button" className="ibx-icon ibx-wide" onClick={() => wrap("**")} aria-label="Bold" title="Bold"><Bold size={14} /></button>
      <button type="button" className="ibx-icon ibx-wide" onClick={() => wrap("*")} aria-label="Italic" title="Italic"><Italic size={14} /></button>
      <button type="button" className="ibx-icon ibx-wide" onClick={() => wrap("`")} aria-label="Inline code" title="Code"><Code size={14} /></button>
      <button type="button" className="ibx-icon ibx-wide" onClick={() => { insert("@"); setMention({ query: "", index: 0 }); }} aria-label="Mention someone" title="Mention"><AtSign size={14} /></button>
      <button type="submit" className="ibx-send" disabled={!canSend} aria-label={editing ? "Save edit" : "Send message"}>
        {saving ? <Loader2 size={15} className="ibx-spin" /> : <Send size={15} />}<span>{editing ? "Save" : "Send"}</span>
      </button>
    </div>
  </form>;
}
