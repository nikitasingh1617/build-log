"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Avatar, KINDS, type Person } from "./shared";

type Props = { db: SupabaseClient; uid: string; me: Person; projects: { id: string; title: string }[]; onPosted: () => Promise<void>; onError: (message: string) => void; preset: { kind: string; project: string; nonce: number } | null };

export default function Composer({ db, uid, me, projects, onPosted, onError, preset }: Props) {
  const [kind, setKind] = useState("progress");
  const [project, setProject] = useState("");
  const [body, setBody] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  // One quiet line until it is used, then the post types and tools appear.
  const open = focused || Boolean(body || image);

  // "Post progress" and "I'm stuck" on the week card fill the composer in.
  useEffect(() => { if (!preset) return; setKind(preset.kind); setProject(preset.project); setFocused(true); text.current?.focus(); }, [preset]);

  useEffect(() => { const id = new URLSearchParams(window.location.search).get("project"); if (id) { setProject(id); setFocused(true); } }, []);
  useEffect(() => {
    if (!image) return setPreview("");
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function choose(next: File | null) {
    if (file.current) file.current.value = "";
    if (next && (!/^image\/(png|jpeg|webp|gif)$/.test(next.type) || next.size > 5 * 1024 * 1024)) return onError("Choose a PNG, JPG, WebP or GIF under 5 MB.");
    setImage(next);
  }

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    let path = "";
    if (image) {
      path = `${uid}/${crypto.randomUUID()}.${image.type.split("/")[1]}`;
      const { error } = await db.storage.from("project-images").upload(path, image, { contentType: image.type });
      if (error) { setBusy(false); return onError(`The screenshot could not be uploaded: ${error.message}`); }
    }
    const { error } = await db.from("posts").insert({ author_id: uid, project_id: project || null, kind, body: body.trim(), ...(path && { image_url: db.storage.from("project-images").getPublicUrl(path).data.publicUrl }) });
    if (error) {
      if (path) await db.storage.from("project-images").remove([path]);
      onError(error.message);
    } else {
      setBody(""); setImage(null);
      await onPosted();
    }
    setBusy(false);
  }

  return (
    <form className={`st-card st-composer${open ? " is-open" : ""}`} onSubmit={publish} onFocus={() => setFocused(true)}>
      {open && <div className="st-kinds" role="radiogroup" aria-label="Post type">
        {["progress", "shipped", "stuck", "feedback"].map((key) => <button key={key} type="button" role="radio" aria-checked={kind === key} className={`st-kind ${key}`} onClick={() => setKind(key)}>{KINDS[key].label}</button>)}
      </div>}
      <div className="st-row">
        <Avatar who={me} />
        <textarea ref={text} aria-label="Your post" rows={open ? 3 : 1} maxLength={1000} placeholder={open ? KINDS[kind].hint : "Share what you are building…"} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      {preview && <div className="st-preview"><img src={preview} alt="Your screenshot" /><button type="button" aria-label="Remove screenshot" onClick={() => setImage(null)}><X size={15} /></button></div>}
      {open && <div className="st-composer-foot">
        <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => choose(e.target.files?.[0] || null)} />
        <button type="button" className="st-ghost" onClick={() => file.current?.click()}><ImagePlus size={16} /> Screenshot</button>
        {projects.length > 0 && <select aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select>}
        <span className="st-count">{body.length > 800 ? `${1000 - body.length} left` : ""}</span>
        <button type="submit" className="st-primary" disabled={busy || !body.trim()}>{busy && <Loader2 size={15} className="st-spin" />} Post</button>
      </div>}
    </form>
  );
}
