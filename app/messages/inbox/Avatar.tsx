import { Hash, Users } from "lucide-react";

export default function Avatar({ name, src, size = 36, online, kind }: { name: string; src?: string | null; size?: number; online?: boolean; kind?: "group" | "project" }) {
  return <span className={`ibx-avatar${kind ? ` is-${kind}` : ""}`} style={{ width: size, height: size, fontSize: size * 0.4 }}>
    {src ? <img src={src} alt="" referrerPolicy="no-referrer" />
      : kind === "group" ? <Users size={size * 0.46} /> : kind === "project" ? <Hash size={size * 0.46} />
      : (name || "?").trim().slice(0, 1).toUpperCase()}
    {online !== undefined && <i className={online ? "is-online" : ""} aria-label={online ? "Online" : "Offline"} />}
  </span>;
}
