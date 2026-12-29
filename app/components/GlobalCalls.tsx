"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Camera, CameraOff, Mic, MicOff, Minimize2, MonitorUp, Phone, PhoneOff, Maximize2, Video, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type CallMode = "voice" | "video";
type CallPerson = { id: string; name: string; avatar?: string | null };
type CallInvite = {
  room: string;
  conversationId: string;
  conversationName: string;
  mode: CallMode;
  caller: CallPerson;
  participants: string[];
  participantDetails: CallPerson[];
};
type RemotePeer = { id: string; stream: MediaStream };
type GlobalCallsValue = {
  startCall: (conversationId: string, conversationName: string, participants: CallPerson[], mode: CallMode) => Promise<void>;
  busy: boolean;
};

const GlobalCallsContext = createContext<GlobalCallsValue>({ startCall: async () => {}, busy: false });
const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

// Short, recognizable two-tone cadence. Audio is unlocked by a user gesture
// and stopped whenever the call is answered, declined, cancelled, or timed out.
let callAudioContext: AudioContext | null = null;
function unlockCallAudio() {
  if (typeof window === "undefined") return;
  try {
    callAudioContext ??= new AudioContext();
    if (callAudioContext.state === "suspended") void callAudioContext.resume();
  } catch { /* The visual ringing state remains available if audio is blocked. */ }
}
function playCallTone(incomingTone: boolean) {
  try {
    unlockCallAudio();
    const context = callAudioContext;
    if (!context || context.state !== "running") return;
    const start = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(incomingTone ? 660 : 523.25, start);
    oscillator.frequency.exponentialRampToValueAtTime(incomingTone ? 784 : 659.25, start + 0.18);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.045, start + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.44);
  } catch { /* Audio is best-effort; visual ringing remains available. */ }
}

export function useGlobalCalls() {
  return useContext(GlobalCallsContext);
}

export function GlobalCallsProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [user, setUser] = useState<CallPerson | null>(null);
  const [incoming, setIncoming] = useState<CallInvite | null>(null);
  const [call, setCall] = useState<CallInvite | null>(null);
  const [joined, setJoined] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState("");
  const [dialing, setDialing] = useState(false);
  const ringTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringStartedAt = useRef<number | null>(null);
  const userChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const roomChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
  const callRef = useRef<CallInvite | null>(null);
  const userRef = useRef<CallPerson | null>(null);
  const incomingRef = useRef<CallInvite | null>(null);
  const remoteAudioRefs = useRef(new Map<string, HTMLAudioElement>());
  const iceServers = useRef<RTCIceServer[]>(ICE_SERVERS);

  useEffect(() => { callRef.current = call; }, [call]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { incomingRef.current = incoming; }, [incoming]);

  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      const authUser = data.user;
      if (!authUser || !alive) return;
      const { data: profile } = await supabase.from("profiles").select("username,full_name,avatar_url").eq("id", authUser.id).maybeSingle();
      if (!alive) return;
      setUser({ id: authUser.id, name: profile?.full_name || authUser.user_metadata?.full_name || authUser.user_metadata?.name || profile?.username || "Phoenix member", avatar: profile?.avatar_url || null });
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!session?.user) { setUser(null); return; }
      const { data: profile } = await supabase.from("profiles").select("username,full_name,avatar_url").eq("id", session.user.id).maybeSingle();
      if (alive) setUser({ id: session.user.id, name: profile?.full_name || session.user.user_metadata?.full_name || session.user.user_metadata?.name || profile?.username || "Phoenix member", avatar: profile?.avatar_url || null });
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [supabase]);

  const sendUserEvent = useCallback(async (targetId: string, event: string, payload: Record<string, unknown>) => {
    const senderId = userRef.current?.id;
    const roomId = typeof payload.room === "string" ? payload.room : null;
    if (!senderId || !roomId) throw new Error("Call event is missing an authenticated sender or room.");
    const { error } = await supabase.from("phoenix_call_invites").insert({
      call_id: roomId,
      recipient_user_id: targetId,
      sender_id: senderId,
      event_type: event,
      payload,
    });
    if (error) throw new Error(error.message);
  }, [supabase]);

  const stopRinging = useCallback(() => {
    if (ringTimer.current) clearInterval(ringTimer.current);
    ringTimer.current = null;
    ringStartedAt.current = null;
    setDialing(false);
  }, []);

  const startRinging = useCallback((incomingTone: boolean) => {
    stopRinging();
    ringStartedAt.current = Date.now();
    playCallTone(incomingTone);
    ringTimer.current = setInterval(() => playCallTone(incomingTone), incomingTone ? 4600 : 3600);
  }, [stopRinging]);

  useEffect(() => {
    const unlock = () => unlockCallAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const cleanupCall = useCallback(async () => {
    stopRinging();
    for (const peer of peers.current.values()) peer.close();
    peers.current.clear();
    pendingCandidates.current.clear();
    if (roomChannel.current) {
      await supabase.removeChannel(roomChannel.current);
      roomChannel.current = null;
    }
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    screenStream.current?.getTracks().forEach((track) => track.stop());
    screenStream.current = null;
    setRemotePeers([]);
    setJoined(false);
    setMuted(false);
    setCameraOff(false);
    setSharing(false);
    setSeconds(0);
    setCall(null);
    setIncoming(null);
    setMinimized(false);
    setCallError("");
  }, [stopRinging, supabase]);

  useEffect(() => { if (!user && callRef.current) void cleanupCall(); }, [cleanupCall, user]);

  const createPeer = useCallback((remoteId: string) => {
    const existing = peers.current.get(remoteId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServers.current });
    const outgoingTracks = [
      ...(localStream.current?.getAudioTracks() || []),
      ...(screenStream.current?.getVideoTracks() || localStream.current?.getVideoTracks() || []),
    ];
    const outgoingStream = new MediaStream(outgoingTracks);
    outgoingTracks.forEach((track) => pc.addTrack(track, outgoingStream));
    pc.onicecandidate = (event) => {
      if (event.candidate) void roomChannel.current?.send({ type: "broadcast", event: "ice", payload: { to: remoteId, from: userRef.current?.id, candidate: event.candidate.toJSON() } });
    };
    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      setRemotePeers((current) => [...current.filter((peer) => peer.id !== remoteId), { id: remoteId, stream }]);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed" || pc.connectionState === "disconnected") {
        setRemotePeers((current) => current.filter((peer) => peer.id !== remoteId));
      }
    };
    peers.current.set(remoteId, pc);
    return pc;
  }, []);

  const joinRoom = useCallback(async (invite: CallInvite) => {
    const currentUser = userRef.current;
    if (!currentUser) throw new Error("Sign in to make a call.");
    const { data: membership, error: membershipError } = await supabase
      .from("phoenix_call_members")
      .select("user_id, call_id")
      .eq("call_id", invite.room)
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (membershipError || !membership) throw new Error("You are not authorized to join this call.");
    const { data: activeCall, error: activeCallError } = await supabase
      .from("phoenix_calls")
      .select("id, conversation_id, expires_at, ended_at")
      .eq("id", invite.room)
      .eq("conversation_id", invite.conversationId)
      .is("ended_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (activeCallError || !activeCall) throw new Error("This call has expired or ended.");

    try {
      const iceResponse = await fetch("/api/calls/ice-config", { cache: "no-store" });
      if (iceResponse.ok) {
        const iceConfig = await iceResponse.json() as { iceServers?: RTCIceServer[] };
        if (Array.isArray(iceConfig.iceServers) && iceConfig.iceServers.length) iceServers.current = iceConfig.iceServers;
      }
    } catch { /* STUN fallback remains available if the ICE config endpoint is unreachable. */ }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: invite.mode === "video" ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false });
    localStream.current = stream;
    setCall(invite);
    setIncoming(null);
    setJoined(true);
    setMinimized(false);
    setCallError("");

    const channel = supabase.channel(`phoenix-call-room-${invite.room}`, { config: { private: true, broadcast: { self: false } } });
    roomChannel.current = channel;
    channel.on("broadcast", { event: "join" }, async ({ payload }) => {
      const remoteId = String(payload.userId || "");
      if (!remoteId || remoteId === currentUser.id) return;
      const pc = createPeer(remoteId);
      if (pc.signalingState !== "stable") return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await channel.send({ type: "broadcast", event: "offer", payload: { to: remoteId, from: currentUser.id, description: pc.localDescription } });
    });
    channel.on("broadcast", { event: "offer" }, async ({ payload }) => {
      if (payload.to !== currentUser.id) return;
      const remoteId = String(payload.from || "");
      if (!remoteId) return;
      const pc = createPeer(remoteId);
      await pc.setRemoteDescription(payload.description as RTCSessionDescriptionInit);
      const queued = pendingCandidates.current.get(remoteId) || [];
      for (const candidate of queued) await pc.addIceCandidate(candidate).catch(() => undefined);
      pendingCandidates.current.delete(remoteId);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await channel.send({ type: "broadcast", event: "answer", payload: { to: remoteId, from: currentUser.id, description: pc.localDescription } });
    });
    channel.on("broadcast", { event: "answer" }, async ({ payload }) => {
      if (payload.to !== currentUser.id) return;
      const pc = peers.current.get(String(payload.from || ""));
      if (!pc || pc.signalingState !== "have-local-offer") return;
      await pc.setRemoteDescription(payload.description as RTCSessionDescriptionInit);
      const queued = pendingCandidates.current.get(String(payload.from || "")) || [];
      for (const candidate of queued) await pc.addIceCandidate(candidate).catch(() => undefined);
      pendingCandidates.current.delete(String(payload.from || ""));
    });
    channel.on("broadcast", { event: "ice" }, async ({ payload }) => {
      if (payload.to !== currentUser.id) return;
      const remoteId = String(payload.from || "");
      const pc = peers.current.get(remoteId);
      const candidate = payload.candidate as RTCIceCandidateInit;
      if (pc?.remoteDescription) await pc.addIceCandidate(candidate).catch(() => undefined);
      else pendingCandidates.current.set(remoteId, [...(pendingCandidates.current.get(remoteId) || []), candidate]);
    });
    channel.on("broadcast", { event: "leave" }, ({ payload }) => {
      const remoteId = String(payload.userId || "");
      peers.current.get(remoteId)?.close();
      peers.current.delete(remoteId);
      setRemotePeers((current) => current.filter((peer) => peer.id !== remoteId));
    });
    channel.on("broadcast", { event: "end" }, () => { void cleanupCall(); });
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") resolve();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error("Could not connect to the call. Please try again."));
      });
    });
    await channel.send({ type: "broadcast", event: "join", payload: { userId: currentUser.id } });
  }, [cleanupCall, createPeer, supabase]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(`phoenix-call-inbox-${user.id}`, { config: { private: true } });
    channel.on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "phoenix_call_invites",
      filter: `recipient_user_id=eq.${user.id}`,
    }, ({ new: row }) => {
      const invite = row as { call_id: string; sender_id: string; event_type: string; payload: Record<string, unknown> };
      const payload = invite.payload || {};
      if (invite.event_type === "call-invite") {
        const incomingInvite = payload as unknown as CallInvite;
        if (incomingInvite.room !== invite.call_id || incomingInvite.caller?.id !== invite.sender_id ||
            !incomingInvite.participants?.includes(user.id) || !["voice", "video"].includes(incomingInvite.mode)) return;
        if (!callRef.current && !incomingRef.current) {
          setIncoming(incomingInvite);
          startRinging(true);
        } else void sendUserEvent(incomingInvite.caller.id, "call-busy", { room: incomingInvite.room }).catch(() => undefined);
      } else if (invite.event_type === "call-accepted") {
        if (callRef.current?.room === invite.call_id) stopRinging();
      } else if (invite.event_type === "call-cancel") {
        if (incomingRef.current?.room === invite.call_id) {
          stopRinging();
          setIncoming(null);
        }
      } else if (invite.event_type === "call-decline") {
        if (callRef.current?.room === invite.call_id) setCallError("A participant declined the call.");
      } else if (invite.event_type === "call-busy") {
        if (callRef.current?.room === invite.call_id) setCallError("A participant is already on another call.");
      }
    });
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [sendUserEvent, startRinging, stopRinging, supabase, user?.id]);

  const startCall = useCallback(async (conversationId: string, conversationName: string, participants: CallPerson[], mode: CallMode) => {
    if (!user || callRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Calls need a secure HTTPS connection and microphone permission.");
    const invite: CallInvite = {
      room: crypto.randomUUID(), conversationId, conversationName, mode,
      caller: user,
      participants: [...new Set(participants.map((person) => person.id).filter((id) => id !== user.id))],
      participantDetails: participants.filter((person) => person.id !== user.id),
    };
    if (!invite.participants.length) throw new Error("There is nobody else in this conversation to call.");
    setCall(invite);
    try {
      const { data: authorizedParticipants, error: createError } = await supabase.rpc("create_phoenix_call", {
        p_call_id: invite.room,
        p_conversation_id: conversationId,
      });
      if (createError) throw new Error(createError.message);
      const allowedIds = Array.isArray(authorizedParticipants) ? authorizedParticipants as string[] : [];
      invite.participants = allowedIds.filter((id) => id !== user.id);
      invite.participantDetails = participants.filter((person) => invite.participants.includes(person.id));
      if (!invite.participants.length) throw new Error("No other authorized conversation members are available.");
      setCall({ ...invite });
      await joinRoom(invite);
      await Promise.all(invite.participants.map((targetId) => sendUserEvent(targetId, "call-invite", invite as unknown as Record<string, unknown>)));
      setDialing(true);
      startRinging(false);
      // Stop ringing after 45 seconds if nobody answers and end the stale call.
      window.setTimeout(() => {
        if (callRef.current?.room === invite.room && ringStartedAt.current !== null &&
            Date.now() - ringStartedAt.current >= 44000) {
          setCallError("No answer. The call has ended.");
          void endCall("missed");
        }
      }, 45000);
    } catch (error) {
      await cleanupCall();
      throw error;
    }
  }, [cleanupCall, joinRoom, sendUserEvent, startRinging, user]);

  const acceptCall = async () => {
    if (!incoming) return;
    const acceptedInvite = incoming;
    stopRinging();
    try {
      await sendUserEvent(acceptedInvite.caller.id, "call-accepted", { room: acceptedInvite.room, userId: user?.id });
      await joinRoom(acceptedInvite);
    }
    catch (error) { setCallError(error instanceof Error ? error.message : "Could not join call."); }
  };

  const declineCall = async () => {
    if (!incoming) return;
    const declined = incoming;
    stopRinging();
    await sendUserEvent(declined.caller.id, "call-decline", { room: declined.room, userId: user?.id });
    await supabase.rpc("finish_phoenix_call", { p_call_id: declined.room, p_outcome: "declined", p_duration_seconds: 0 });
    setIncoming(null);
  };

  const endCall = async (outcome: "completed" | "missed" | "cancelled" = seconds > 0 ? "completed" : "cancelled") => {
    const active = callRef.current;
    if (active && user) {
      // Any participant ending the call ends the shared session for everyone.
      await roomChannel.current?.send({ type: "broadcast", event: "end", payload: { userId: user.id } });
      await Promise.all(active.participants.filter((id) => id !== user.id).map((id) =>
        sendUserEvent(id, "call-cancel", { room: active.room, endedBy: user.id })
      ).map((promise) => promise.catch(() => undefined)));
    }
    if (active) {
      await supabase.rpc("finish_phoenix_call", {
        p_call_id: active.room,
        p_outcome: outcome,
        p_duration_seconds: seconds,
      });
    }
    await cleanupCall();
  };

  useEffect(() => {
    if (!call || !joined || remotePeers.length === 0) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [call, joined, remotePeers.length]);

  const toggleMute = () => {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  };
  const toggleCamera = () => {
    const next = !cameraOff;
    localStream.current?.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
  };
  const stopScreenShare = async () => {
    const activeShare = screenStream.current;
    screenStream.current = null;
    const cameraTrack = localStream.current?.getVideoTracks()[0] || null;
    activeShare?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    peers.current.forEach((pc) => {
      const sender = pc.getSenders().find((item) => item.track?.kind === "video");
      if (sender) void sender.replaceTrack(cameraTrack);
      else if (cameraTrack && localStream.current) pc.addTrack(cameraTrack, localStream.current);
    });
    setSharing(false);
  };

  const toggleScreenShare = async () => {
    if (sharing) { await stopScreenShare(); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      screenStream.current = stream;
      peers.current.forEach((pc) => {
        const sender = pc.getSenders().find((item) => item.track?.kind === "video");
        if (sender) void sender.replaceTrack(track);
        else pc.addTrack(track, stream);
      });
      track.onended = () => { void stopScreenShare(); };
      setSharing(true);
    } catch { setCallError("Screen sharing was cancelled or is unavailable."); }
  };

  const value = useMemo(() => ({ startCall, busy: Boolean(call || incoming) }), [call, incoming, startCall]);
  const formatTime = (total: number) => `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;

  return <GlobalCallsContext.Provider value={value}>
    {children}
    {incoming && !call && <div className="phoenix-call-incoming" role="dialog" aria-modal="false" aria-label="Incoming call">
      <div className="phoenix-call-incoming-card">
        <div className="phoenix-call-avatar">{incoming.caller.avatar ? <img src={incoming.caller.avatar} alt="" /> : incoming.caller.name.slice(0, 1).toUpperCase()}</div>
        <span className="phoenix-call-eyebrow">INCOMING {incoming.mode.toUpperCase()} CALL · RINGING</span>
        <h2>{incoming.caller.name}</h2><p>{incoming.conversationName}</p>
        <div className="phoenix-call-incoming-actions">
          <button type="button" className="phoenix-call-decline" onClick={() => void declineCall()} aria-label="Decline call"><PhoneOff size={19}/></button>
          <button type="button" className="phoenix-call-accept" onClick={() => void acceptCall()} aria-label="Accept call"><Phone size={19}/></button>
        </div>
        {callError && <p className="phoenix-call-error">{callError}</p>}
      </div>
    </div>}
    {call && <section className={`phoenix-call-window${minimized ? " is-minimized" : ""}`} aria-label="Phoenix call">
      <header className="phoenix-call-window-head"><div><span className="phoenix-call-live-dot"/><strong>{call.conversationName}</strong><small>{dialing ? "Ringing…" : (call.mode === "video" ? "Video call" : "Voice call")} · {formatTime(seconds)}</small></div>
        <div className="phoenix-call-window-actions"><button type="button" onClick={() => setMinimized((value) => !value)} aria-label={minimized ? "Expand call" : "Minimize call"}>{minimized ? <Maximize2 size={16}/> : <Minimize2 size={16}/>}</button><button type="button" onClick={() => void endCall()} aria-label="Close call"><X size={16}/></button></div>
      </header>
      {!minimized && <>
        <div className={`phoenix-call-stage${call.mode === "video" ? " is-video" : ""}`}>
          {call.mode === "video" && <video className="phoenix-call-local-video" autoPlay muted playsInline ref={(element) => { if (element && localStream.current) element.srcObject = screenStream.current || localStream.current; }}/ >}
          {remotePeers.length ? remotePeers.map((peer) => { const person = peer.id === call.caller.id ? call.caller : call.participantDetails.find((item) => item.id === peer.id); return <div className="phoenix-call-remote" key={peer.id}>{call.mode === "video" ? <video autoPlay muted playsInline ref={(element) => { if (element) element.srcObject = peer.stream; }}/> : <div className="phoenix-call-audio-avatar">{person?.avatar ? <img src={person.avatar} alt=""/> : (person?.name || "B").slice(0,1).toUpperCase()}</div>}<audio autoPlay ref={(element) => { if (element) { element.srcObject = peer.stream; remoteAudioRefs.current.set(peer.id, element); } }}/><span>{person?.name || "Phoenix member"}</span></div>; }) : <div className="phoenix-call-waiting"><div className="phoenix-call-avatar">{call.caller.avatar ? <img src={call.caller.avatar} alt=""/> : call.caller.name.slice(0,1).toUpperCase()}</div><strong>{call.caller.name}</strong><span>Waiting for others to join…</span></div>}
        </div>
        {callError && <p className="phoenix-call-error">{callError}</p>}
        <div className="phoenix-call-controls">
          <button type="button" className={muted ? "is-off" : ""} onClick={toggleMute} aria-label={muted ? "Unmute microphone" : "Mute microphone"}>{muted ? <MicOff size={18}/> : <Mic size={18}/>}</button>
          {call.mode === "video" && <button type="button" className={cameraOff ? "is-off" : ""} onClick={toggleCamera} aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}>{cameraOff ? <CameraOff size={18}/> : <Camera size={18}/>}</button>}
          {call.mode === "video" && <button type="button" className={sharing ? "is-active" : ""} onClick={() => void toggleScreenShare()} aria-label={sharing ? "Stop sharing screen" : "Share screen"}><MonitorUp size={18}/></button>}
          <button type="button" className="phoenix-call-hangup" onClick={() => void endCall()} aria-label="End call"><PhoneOff size={19}/></button>
        </div>
      </>}
    </section>}
  </GlobalCallsContext.Provider>;
}
