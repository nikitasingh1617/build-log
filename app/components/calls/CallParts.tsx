"use client";

import { useEffect, useRef, useState } from "react";
import { Phone, Video, X } from "lucide-react";
import type { CallSnapshot } from "@/lib/calls/engine";
import type { Ended } from "./CallProvider";

export const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return now;
}

export function Face({ name, avatar, size = 44 }: { name: string; avatar: string | null; size?: number }) {
  return <span className="pcall-face" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
    {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : (name || "?").slice(0, 1).toUpperCase()}
  </span>;
}

/** A video element bound to a stream. Always muted: sound plays through RemoteAudio. */
export function StreamVideo({ stream, className, mirror }: { stream: MediaStream; className?: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);
  return <video ref={ref} className={`${className || ""}${mirror ? " is-mirrored" : ""}`} autoPlay playsInline muted />;
}

function StreamAudio({ stream, muted, speakerId, onBlocked }: { stream: MediaStream; muted: boolean; speakerId: string; onBlocked: () => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    const play = () => el.play().then(() => window.removeEventListener("pointerdown", play));
    if (stream.getTracks().length) void play().catch(() => { onBlocked(); window.addEventListener("pointerdown", play); });
    return () => window.removeEventListener("pointerdown", play);
  }, [stream]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (el?.setSinkId && speakerId) void el.setSinkId(speakerId).catch(() => {});
  }, [speakerId]);
  return <audio ref={ref} autoPlay muted={muted} />;
}

/** Lives outside the call window so changing layout or minimising never interrupts sound. */
export function RemoteAudio({ snapshot, muted, onBlocked }: { snapshot: CallSnapshot; muted: boolean; onBlocked: () => void }) {
  const speakerId = snapshot.devices.speakerId;
  return <div hidden data-testid="call-audio">
    {snapshot.participants.map((p) => <div key={p.session}>
      <StreamAudio stream={p.audio} muted={muted} speakerId={speakerId} onBlocked={onBlocked} />
      <StreamAudio stream={p.displayAudio} muted={muted} speakerId={speakerId} onBlocked={onBlocked} />
    </div>)}
  </div>;
}

export function CallEnded({ ended, onClose, onRedial }: { ended: Ended; onClose: () => void; onRedial: () => void }) {
  useEffect(() => { const t = setTimeout(onClose, 9000); return () => clearTimeout(t); }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps
  return <aside className="pcall-ended" role="status">
    <div><strong>{ended.title}</strong><span>{ended.reason}{ended.seconds !== null ? ` · ${clock(ended.seconds)}` : ""}</span></div>
    <button type="button" onClick={onRedial}>{ended.mode === "video" ? <Video size={14} /> : <Phone size={14} />} Call again</button>
    <button type="button" className="pcall-x" onClick={onClose} aria-label="Dismiss"><X size={15} /></button>
  </aside>;
}
