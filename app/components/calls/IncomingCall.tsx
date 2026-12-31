"use client";

import { useEffect, useRef, useState } from "react";
import { BellOff, Phone, PhoneOff, Video, VolumeX } from "lucide-react";
import { soundBlocked } from "@/lib/calls/sound";
import { Face } from "./CallParts";
import type { Ringing } from "./CallProvider";

export default function IncomingCall({ ringing, inCall, silent, muted, onAccept, onDecline, onMute }: {
  ringing: Ringing; inCall: boolean; silent: boolean; muted: boolean;
  onAccept: () => void; onDecline: () => void; onMute: () => void;
}) {
  const accept = useRef<HTMLButtonElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!inCall) accept.current?.focus({ preventScroll: true });
    const t = setInterval(() => setBlocked(!silent && soundBlocked()), 800);
    return () => clearInterval(t);
  }, [inCall, silent]);
  const kind = ringing.mode === "video" ? "video" : "voice";

  return <div className={`pcall-incoming${inCall ? " is-compact" : ""}`}>
    <section role="alertdialog" aria-labelledby="pcall-incoming-name" aria-describedby="pcall-incoming-kind"
      onKeyDown={(e) => { if (e.key === "Escape") onDecline(); }}>
      <div className="pcall-rings"><Face name={ringing.callerName} avatar={ringing.callerAvatar} size={inCall ? 46 : 92} /></div>
      <div className="pcall-incoming-text">
        <span className="pcall-eyebrow" id="pcall-incoming-kind">Incoming {kind} call</span>
        <h2 id="pcall-incoming-name">{ringing.callerName}</h2>
        {ringing.group && <p>{ringing.title}</p>}
        {inCall && <p>Answering ends your current call.</p>}
        {!inCall && silent && <p className="pcall-hint"><VolumeX size={12} /> Ringing silently</p>}
        {!inCall && blocked && <p className="pcall-hint">Click anywhere to turn on the ringtone</p>}
      </div>
      <div className="pcall-incoming-actions">
        <button type="button" className="decline" onClick={onDecline} aria-label="Decline call"><PhoneOff size={21} /><span>Decline</span></button>
        <button type="button" ref={accept} className="accept" onClick={onAccept} aria-label="Accept call">
          {ringing.mode === "video" ? <Video size={21} /> : <Phone size={21} />}<span>{inCall ? "End & answer" : "Accept"}</span>
        </button>
      </div>
      {!muted && !inCall && <button type="button" className="pcall-mute-caller" onClick={onMute}><BellOff size={13} /> Stop calls from {ringing.callerName.split(" ")[0]} ringing</button>}
    </section>
  </div>;
}
