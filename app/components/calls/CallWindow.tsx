"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Columns2, Headphones, HeadphoneOff, Maximize2, MessageSquare, Mic, MicOff, Minimize2, Minus, MonitorUp, MonitorX,
  PhoneOff, PictureInPicture2, RefreshCw, Settings2, SwitchCamera, Video, VideoOff,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type { CallEngine, CallSelf, CallSnapshot, Participant } from "@/lib/calls/engine";
import { Face, StreamVideo, clock, useNow } from "./CallParts";

export type CallLayout = "pill" | "dock" | "half" | "full";

/** Pointer dragging for the floating dock and pill, kept inside the viewport. */
function useDrag(enabled: boolean) {
  const ref = useRef<HTMLElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const offset = useRef<{ x: number; y: number } | null>(null);
  const clamp = useCallback((x: number, y: number) => {
    const box = ref.current?.getBoundingClientRect();
    return {
      x: Math.max(8, Math.min(x, window.innerWidth - (box?.width ?? 0) - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - (box?.height ?? 0) - 8)),
    };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const fit = () => setPosition((p) => (p ? clamp(p.x, p.y) : p));
    const observer = new ResizeObserver(fit);
    if (ref.current) observer.observe(ref.current);
    window.addEventListener("resize", fit);
    return () => { observer.disconnect(); window.removeEventListener("resize", fit); };
  }, [clamp, enabled]);
  const handle = enabled ? {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("button, select, a")) return;
      const box = ref.current!.getBoundingClientRect();
      offset.current = { x: e.clientX - box.left, y: e.clientY - box.top };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => { if (offset.current) setPosition(clamp(e.clientX - offset.current.x, e.clientY - offset.current.y)); },
    onPointerUp: () => { offset.current = null; },
    onPointerCancel: () => { offset.current = null; },
  } : {};
  const style = enabled && position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined;
  return { ref, handle, style };
}

function Tile({ name, face, avatar, video, mirror, mic, speaking, status, onClick, label }: {
  name: string; face?: string; avatar: string | null; video: MediaStream | null; mirror?: boolean; mic: boolean;
  speaking: boolean; status?: string; onClick?: () => void; label: string;
}) {
  return <div className={`pcall-tile${speaking ? " is-speaking" : ""}`} onClick={onClick} data-tile={label}>
    {video ? <StreamVideo stream={video} mirror={mirror} /> : <Face name={face || name} avatar={avatar} size={64} />}
    {status && <span className="pcall-tile-status"><RefreshCw size={12} className="pcall-spin" /> {status}</span>}
    <span className="pcall-tile-name">{!mic && <MicOff size={11} aria-label="Muted" />}{name}</span>
  </div>;
}

export default function CallWindow({ snapshot, self, engine, layout, onLayout, deafened, onDeafen }: {
  snapshot: CallSnapshot; self: CallSelf; engine: CallEngine; layout: CallLayout;
  onLayout: (layout: CallLayout) => void; deafened: boolean; onDeafen: () => void;
}) {
  const router = useRouter();
  const now = useNow();
  const [settings, setSettings] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);
  const presentOrder = useRef<string[]>([]);
  const floating = layout === "dock" || layout === "pill";
  const drag = useDrag(floating);
  const { call, participants, status, devices } = snapshot;

  const seconds = call.answeredAt ? Math.max(0, Math.floor((now - call.answeredAt) / 1000)) : null;
  const statusText = status === "ringing" ? "Ringing…" : status === "connecting" ? "Connecting…"
    : status === "reconnecting" ? "Reconnecting…" : clock(seconds ?? 0);

  // Newest screen share takes the stage; anyone can switch to another one.
  const sharing = [...participants.filter((p) => p.screen).map((p) => p.session), ...(snapshot.screen ? ["self"] : [])];
  presentOrder.current = [...presentOrder.current.filter((s) => sharing.includes(s)), ...sharing.filter((s) => !presentOrder.current.includes(s))];
  const stageId = pinned && sharing.includes(pinned) ? pinned : presentOrder.current[presentOrder.current.length - 1] || null;
  const stagePerson = participants.find((p) => p.session === stageId);
  const stageStream = stageId === "self" ? snapshot.screenStream : stagePerson?.display ?? null;

  useEffect(() => {
    if (!settings) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setSettings(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [settings]);

  const openChat = () => {
    if (layout === "full") onLayout("dock");
    router.push(`/messages?chat=${call.conversationId}`);
  };

  const lead: Participant | undefined = participants.find((p) => p.speaking) || participants[0];
  const leadName = call.group ? call.title : lead?.name || call.title;

  if (layout === "pill") return <section ref={drag.ref} {...drag.handle} style={drag.style} className={`pcall-pill is-${status}`} aria-label="Ongoing call">
    <Face name={leadName} avatar={call.group ? null : lead?.avatar ?? null} size={34} />
    <button type="button" className="pcall-pill-main" onClick={() => onLayout("dock")} aria-label="Open call">
      <strong>{leadName}</strong>
      <span role="timer"><i />{statusText}{snapshot.screen ? " · Presenting" : ""}</span>
    </button>
    <button type="button" className={snapshot.mic ? "" : "is-off"} onClick={() => void engine.toggleMic()} aria-label={snapshot.mic ? "Mute microphone" : "Unmute microphone"}>{snapshot.mic ? <Mic size={15} /> : <MicOff size={15} />}</button>
    <button type="button" className="pcall-hangup" onClick={() => void engine.leave()} aria-label="Leave call"><PhoneOff size={15} /></button>
  </section>;

  const count = participants.length + 1 + (participants.length ? 0 : Math.min(1, snapshot.waitingFor.length));

  return <section ref={drag.ref} style={drag.style} className={`pcall-window is-${layout}${stageStream ? " has-stage" : ""}`} aria-label={`Call with ${call.title}`} data-status={status}>
    <header className="pcall-head" {...drag.handle}>
      <div className="pcall-title">
        <strong>{call.title}</strong>
        <span className={`is-${status}`}><i />{call.mode === "video" ? "Video" : "Voice"} · <em role="timer">{statusText}</em></span>
      </div>
      <div className="pcall-head-actions">
        <button type="button" onClick={openChat} aria-label="Open conversation" title="Open conversation"><MessageSquare size={15} /></button>
        <button type="button" onClick={() => onLayout("pill")} aria-label="Minimise call" title="Minimise"><Minus size={15} /></button>
        {layout !== "dock" && <button type="button" onClick={() => onLayout("dock")} aria-label="Compact window" title="Compact"><PictureInPicture2 size={15} /></button>}
        <button type="button" className={`pcall-half${layout === "half" ? " is-on" : ""}`} onClick={() => onLayout("half")} aria-label="Half screen" title="Half screen"><Columns2 size={15} /></button>
        <button type="button" onClick={() => onLayout(layout === "full" ? "dock" : "full")} aria-label={layout === "full" ? "Exit full screen" : "Full screen"} title="Full screen">{layout === "full" ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
      </div>
    </header>

    <div className="pcall-body">
      {stageStream && <div className="pcall-stage" data-testid="presentation-stage">
        <StreamVideo stream={stageStream} />
        <span>{stageId === "self" ? "You are presenting" : `${stagePerson?.name} is presenting`}</span>
      </div>}
      <div className="pcall-grid" data-count={Math.min(count, 9)}>
        <Tile label="self" name="You" face={self.name} avatar={self.avatar} video={snapshot.cam ? snapshot.cameraStream : null} mirror mic={snapshot.mic} speaking={snapshot.speaking}
          onClick={snapshot.screen ? () => setPinned("self") : undefined} />
        {participants.map((p) => <Tile key={p.session} label={p.id} name={p.name} avatar={p.avatar} video={p.cam ? p.video : null} mic={p.mic} speaking={p.speaking}
          status={p.link === "reconnecting" ? "Reconnecting" : p.link === "connecting" ? "Connecting" : undefined}
          onClick={p.screen ? () => setPinned(p.session) : undefined} />)}
        {!participants.length && snapshot.waitingFor.slice(0, 1).map((p) => <div key={p.id} className="pcall-tile is-waiting">
          <Face name={p.name} avatar={p.avatar} size={64} />
          <span className="pcall-tile-name">{p.name}{call.group && snapshot.waitingFor.length > 1 ? ` +${snapshot.waitingFor.length - 1}` : ""} · {status === "ringing" ? "ringing" : "not here"}</span>
        </div>)}
      </div>
    </div>

    <div className="pcall-messages" aria-live="polite">
      {snapshot.camProblem && <p><VideoOff size={13} /><span>{snapshot.camProblem} You are still in the call.</span><button type="button" onClick={() => void engine.toggleCamera()}>Retry video</button></p>}
      {snapshot.micProblem && <p><MicOff size={13} /><span>{snapshot.micProblem} You can listen.</span><button type="button" onClick={() => void engine.toggleMic()}>Retry</button></p>}
      {snapshot.notice && <p><span>{snapshot.notice}</span></p>}
    </div>

    {settings && <div className="pcall-settings" role="dialog" aria-label="Call devices">
      {([["Microphone", devices.mics, devices.micId, (id: string) => engine.selectMic(id)],
        ["Camera", devices.cameras, devices.cameraId, (id: string) => engine.selectCamera(id)],
        ["Speaker", devices.speakers, devices.speakerId, (id: string) => engine.selectSpeaker(id)]] as const).map(([label, list, value, choose]) =>
        <label key={label}><span>{label}</span>
          <select value={value} onChange={(e) => void choose(e.target.value)} disabled={!list.length}>
            {!list.length && <option value="">{label === "Speaker" ? "System default" : "None found"}</option>}
            {label === "Speaker" && !!list.length && !value && <option value="">System default</option>}
            {list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}
          </select>
        </label>)}
    </div>}

    <footer className="pcall-controls">
      <button type="button" className={snapshot.mic ? "" : "is-off"} onClick={() => void engine.toggleMic()} aria-label={snapshot.mic ? "Mute microphone" : "Unmute microphone"} title={snapshot.mic ? "Mute" : "Unmute"}>{snapshot.mic ? <Mic size={18} /> : <MicOff size={18} />}</button>
      <button type="button" className={snapshot.cam ? "" : "is-off"} onClick={() => void engine.toggleCamera()} aria-label={snapshot.cam ? "Turn camera off" : "Turn camera on"} title="Camera">{snapshot.cam ? <Video size={18} /> : <VideoOff size={18} />}</button>
      {snapshot.cam && <button type="button" className="pcall-flip" onClick={() => void engine.flipCamera()} aria-label="Switch camera" title="Switch camera"><SwitchCamera size={18} /></button>}
      <button type="button" className={snapshot.screen ? "is-active" : ""} onClick={() => void engine.toggleScreen()} aria-label={snapshot.screen ? "Stop sharing screen" : "Share screen"} title="Share screen">{snapshot.screen ? <MonitorX size={18} /> : <MonitorUp size={18} />}</button>
      <button type="button" className={deafened ? "is-off" : ""} onClick={onDeafen} aria-label={deafened ? "Turn call audio on" : "Turn call audio off"} title="Speaker">{deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}</button>
      <button type="button" className={settings ? "is-active" : ""} onClick={() => setSettings((v) => !v)} aria-label="Device settings" aria-expanded={settings} title="Devices"><Settings2 size={18} /></button>
      <button type="button" className="pcall-hangup" onClick={() => void engine.leave()} aria-label="Leave call" title="Leave"><PhoneOff size={19} /></button>
    </footer>
  </section>;
}
