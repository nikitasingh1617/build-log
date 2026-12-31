import type { Attachment, Profile } from "./types";

export const nameOf = (p?: Profile | null) => p?.full_name || p?.username || "Phoenix member";

export function attachmentKind(a: Pick<Attachment, "type" | "name">): "image" | "video" | "audio" | "file" {
  const type = (a.type || "").toLowerCase();
  const name = (a.name || "").toLowerCase();
  // Voice notes are webm too, so the declared type wins over the extension.
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp)$/.test(name)) return "image";
  if (type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/.test(name)) return "video";
  if (/\.(mp3|wav|ogg|m4a|aac|opus)$/.test(name)) return "audio";
  return "file";
}

export const SHARE = /^\/project\/([\w-]+)(?:#(update|task):([\w-]+))?$/;
export const VOICE = /^🎙️?\s*Voice message$/i;
export const PLACEHOLDER = /^📎\s*Attachment$/i;

/** One line for lists, replies and pins. */
export function preview(content: string | null | undefined, attachmentType?: string | null) {
  const text = (content || "").trim();
  const share = text.match(SHARE);
  if (share) return share[2] === "task" ? "Shared a task" : share[2] === "update" ? "Shared a project update" : "Shared a project";
  if (VOICE.test(text)) return "🎙 Voice message";
  if (!text || PLACEHOLDER.test(text)) {
    if (attachmentType?.startsWith("image/")) return "📷 Photo";
    if (attachmentType?.startsWith("video/")) return "🎬 Video";
    if (attachmentType?.startsWith("audio/")) return "🎙 Audio";
    return "📎 Attachment";
  }
  return text.replace(/\*\*|`/g, "").replace(/\s+/g, " ");
}

export function shortTime(iso?: string | null) {
  if (!iso) return "";
  const date = new Date(iso), now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (now.getTime() - date.getTime() < 6 * 86400000) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}
export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export function dayLabel(iso: string) {
  const date = new Date(iso), now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  now.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}
export const fileSize = (bytes: number) => bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
