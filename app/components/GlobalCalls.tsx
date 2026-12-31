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
import { isQuietNow } from "@/lib/notification-rules";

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
  startedAt?: number;
};
type RemotePeer = { id: string; stream: MediaStream; screenStream?: MediaStream };
type GlobalCallsValue = {
  startCall: (conversationId: string, conversationName: string, participants: CallPerson[], mode: CallMode) => Promise<void>;
  busy: boolean;
};

const GlobalCallsContext = createContext<GlobalCallsValue>({ startCall: async () => {}, busy: false });
const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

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
  const [expanded, setExpanded] = useState(false);
  const [dockPosition, setDockPosition] = useState({ x: 0, y: 0 });
  const dragStart = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState("");
  const [ringSoundEnabled, setRingSoundEnabled] = useState(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMic, setSelectedMic] = useState("");
  const [selectedCamera, setSelectedCamera] = useState("");
  const [selectedSpeaker, setSelectedSpeaker] = useState("");
  const userChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const roomChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const peers = useRef(new Map<string, RTCPeerConnection>());
  const screenSenders = useRef(new Map<string, RTCRtpSender>());
  const cameraSenders = useRef(new Map<string, RTCRtpSender>());
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
  const callRef = useRef<CallInvite | null>(null);
  const userRef = useRef<CallPerson | null>(null);
  const incomingRef = useRef<CallInvite | null>(null);
  const remoteAudioRefs = useRef(new Map<string, HTMLAudioElement>());
  const ringContext = useRef<AudioContext | null>(null);
  const iceServers = useRef<RTCIceServer[]>(ICE_SERVERS);

  useEffect(() => { callRef.current = call; }, [call]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { incomingRef.current = incoming; }, [incoming]);

  // A soft repeating ring is tied to the incoming invite lifecycle and stops immediately on answer/decline.
  useEffect(() => {
    if (!incoming || !ringSoundEnabled) { if (ringContext.current) void ringContext.current.close().catch(() => undefined); ringContext.current = null; return; }
    let stopped = false;
    try {
      const context = new AudioContext(); ringContext.current = context;
      const ring = () => {
        if (stopped || context.state !== "running") return;
        [0, 0.22].forEach((delay) => {
          const oscillator = context.createOscillator(); const gain = context.createGain();
          const start = context.currentTime + delay; oscillator.type = "sine"; oscillator.frequency.value = delay ? 880 : 660;
          gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(0.085, start + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
          oscillator.connect(gain); gain.connect(context.destination); oscillator.start(start); oscillator.stop(start + 0.2);
        });
      };
      void context.resume().then(ring).catch(() => undefined);
      const timer = window.setInterval(ring, 1500);
      return () => { stopped = true; window.clearInterval(timer); void context.close().catch(() => undefined); if (ringContext.current === context) ringContext.current = null; };
    } catch { return; }
  }, [incoming, ringSoundEnabled]);

  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      const authUser = data.user;
      if (!authUser || !alive) return;
      const { data: profile } = await supabase.from("profiles").select("username,display_name,avatar_url").eq("id", authUser.id).maybeSingle();
      if (!alive) return;
      setUser({ id: authUser.id, name: profile?.display_name || profile?.username || "Phoenix member", avatar: profile?.avatar_url || null });
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!session?.user) { setUser(null); return; }
      const { data: profile } = await supabase.from("profiles").select("username,display_name,avatar_url").eq("id", session.user.id).maybeSingle();
      if (alive) setUser({ id: session.user.id, name: profile?.display_name || profile?.username || "Phoenix member", avatar: profile?.avatar_url || null });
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

  const cleanupCall = useCallback(async () => {
    for (const peer of peers.current.values()) peer.close();
    peers.current.clear();
    screenSenders.current.clear();
    cameraSenders.current.clear();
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
    setExpanded(false);
    setDockPosition({ x: 0, y: 0 });
    setCallError("");
    if (typeof window !== "undefined") window.sessionStorage.removeItem("phoenix-active-call");
  }, [supabase]);

  useEffect(() => { if (!user && callRef.current) void cleanupCall(); }, [cleanupCall, user]);

  const createPeer = useCallback((remoteId: string) => {
    const existing = peers.current.get(remoteId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServers.current });
    const audioTracks = localStream.current?.getAudioTracks() || [];
    const cameraTrack = localStream.current?.getVideoTracks()[0] || null;
    const audioStream = new MediaStream(audioTracks);
    audioTracks.forEach((track) => pc.addTrack(track, audioStream));
    // Pre-negotiate independent camera and screen senders. This avoids a
    // renegotiation race when a participant enables a camera or starts sharing.
    const cameraSender = pc.addTransceiver(cameraTrack || "video", { direction: "sendrecv" }).sender;
    if (cameraTrack) void cameraSender.replaceTrack(cameraTrack);
    cameraSenders.current.set(remoteId, cameraSender);
    const screenSender = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
    screenSenders.current.set(remoteId, screenSender);
    const activeScreenTrack = screenStream.current?.getVideoTracks()[0];
    if (activeScreenTrack) void screenSender.replaceTrack(activeScreenTrack);
    pc.onicecandidate = (event) => {
      if (event.candidate) void roomChannel.current?.send({ type: "broadcast", event: "ice", payload: { to: remoteId, from: userRef.current?.id, candidate: event.candidate.toJSON() } });
    };
    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      const isScreen = /screen|display/i.test(event.track.label);
      event.track.onended = () => setRemotePeers((current) => current.map((peer) => peer.id === remoteId ? { ...peer, screenStream: undefined } : peer));
      setRemotePeers((current) => {
        const previous = current.find((peer) => peer.id === remoteId);
        if (isScreen) {
          return [...current.filter((peer) => peer.id !== remoteId), {
            id: remoteId, stream: previous?.stream || new MediaStream(), screenStream: stream,
          }];
        }
        // Audio and camera are separate negotiated tracks. Merge them so the
        // remote audio element never loses its audio when the camera arrives.
        const merged = new MediaStream();
        [...(previous?.stream.getTracks() || []), ...stream.getTracks()].forEach((track) => {
          if (!merged.getTracks().some((existing) => existing.id === track.id)) merged.addTrack(track);
        });
        return [...current.filter((peer) => peer.id !== remoteId), {
          id: remoteId, stream: merged, screenStream: previous?.screenStream,
        }];
      });
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        setCallError("");
      } else if (pc.iceConnectionState === "disconnected") {
        setCallError("Connection interrupted. Reconnecting…");
        window.setTimeout(() => {
          if (pc.iceConnectionState === "disconnected" && pc.signalingState !== "closed") {
            try { pc.restartIce(); } catch { /* Browser may not support ICE restart. */ }
          }
        }, 1500);
      } else if (pc.iceConnectionState === "failed") {
        setCallError("Network connection failed. Trying to reconnect…");
        try { pc.restartIce(); } catch { /* The call can still be ended normally. */ }
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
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
    // Camera failure must never block a voice/video invite from being answered.
    // Acquire audio first, then attempt video as an optional enhancement.
    let stream: MediaStream;
    let cameraUnavailable = false;
    if (invite.mode === "video") {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } });
      } catch (videoError) {
        cameraUnavailable = true;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch (audioError) {
          throw new Error(audioError instanceof Error ? `Could not join the call: ${audioError.message}` : "Could not access a microphone. Check your device permissions and try again.");
        }
        console.info("[Phoenix Calls] Camera unavailable; joining with audio only", videoError);
      }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
    const { error: joinedStateError } = await supabase.rpc("mark_phoenix_call_joined", { p_call_id: invite.room });
    if (joinedStateError) { stream.getTracks().forEach((track) => track.stop()); throw new Error(joinedStateError.message); }
    localStream.current = stream;
    const activeInvite = { ...invite, startedAt: invite.startedAt || Date.now() };
    if (typeof window !== "undefined") window.sessionStorage.setItem("phoenix-active-call", JSON.stringify(activeInvite));
    setCameraOff(cameraUnavailable);
    setCall(activeInvite);
    setIncoming(null);
    setJoined(true);
    setMinimized(false);
    setCallError(cameraUnavailable ? "Camera unavailable. You joined with audio only; reconnect or check camera permissions to retry video." : "");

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
      screenSenders.current.delete(remoteId);
      cameraSenders.current.delete(remoteId);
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
          void (async () => {
            const { data: mutedCaller } = await supabase.from("phoenix_muted_callers")
              .select("muted_user_id").eq("user_id", user.id).eq("muted_user_id", invite.sender_id).maybeSingle();
            if (mutedCaller) {
              await sendUserEvent(incomingInvite.caller.id, "call-decline", { room: incomingInvite.room, userId: user.id }).catch(() => undefined);
              return;
            }
            const { data: callPrefs } = await supabase.from("notification_preferences")
              .select("in_app_enabled,desktop_enabled,call_in_app_enabled,call_desktop_enabled,sound_enabled,quiet_start,quiet_end")
              .eq("user_id", user.id).maybeSingle();
            const inAppAllowed = callPrefs?.in_app_enabled !== false && callPrefs?.call_in_app_enabled !== false;
            const quietNow = isQuietNow(callPrefs?.quiet_start || null, callPrefs?.quiet_end || null);
            setRingSoundEnabled(callPrefs?.sound_enabled !== false && !quietNow);
            const desktopAllowed = callPrefs?.desktop_enabled === true && callPrefs?.call_desktop_enabled !== false && !quietNow && "Notification" in window && Notification.permission === "granted";
            if (desktopAllowed && (document.hidden || !inAppAllowed) && "Notification" in window && Notification.permission === "granted") {
              // The room ID is the stable de-duplication key across app tabs.
              const noticeKey = `phoenix-call-notice-${incomingInvite.room}`;
              let firstTab = true;
              try { firstTab = !localStorage.getItem(noticeKey); if (firstTab) localStorage.setItem(noticeKey, String(Date.now())); } catch { /* Storage can be disabled. */ }
              if (firstTab) {
                try {
                  const notification = new Notification(`${incomingInvite.caller.name} is calling`, {
                    body: `${incomingInvite.mode === "video" ? "Video" : "Voice"} call · ${incomingInvite.conversationName}`,
                    icon: incomingInvite.caller.avatar || "/phoenix-mark.webp", tag: `phoenix-call-${incomingInvite.room}`, silent: true,
                  });
                  notification.onclick = () => { window.focus(); setIncoming(incomingInvite); notification.close(); };
                } catch (error) { console.warn("[Phoenix Calls] Desktop ringing notification failed", error); }
              }
            }
            if (inAppAllowed) setIncoming(incomingInvite);
            else if (!desktopAllowed) await sendUserEvent(incomingInvite.caller.id, "call-decline", { room: incomingInvite.room, userId: user.id }).catch(() => undefined);
          })();
        } else void sendUserEvent(incomingInvite.caller.id, "call-busy", { room: incomingInvite.room }).catch(() => undefined);
      } else if (invite.event_type === "call-cancel") {
        if (incomingRef.current?.room === invite.call_id) setIncoming(null);
      } else if (invite.event_type === "call-decline") {
        if (callRef.current?.room === invite.call_id) setCallError("A participant declined the call.");
      } else if (invite.event_type === "call-busy") {
        if (callRef.current?.room === invite.call_id) setCallError("A participant is already on another call.");
      }
    });
    channel.subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [sendUserEvent, supabase, user?.id]);

  // Resume a previously joined call after a refresh, but only after joinRoom revalidates
  // the user's database membership and the room's unexpired/active state.
  useEffect(() => {
    if (!user?.id || typeof window === "undefined") return;
    let saved: CallInvite | null = null;
    try { saved = JSON.parse(window.sessionStorage.getItem("phoenix-active-call") || "null") as CallInvite | null; }
    catch { window.sessionStorage.removeItem("phoenix-active-call"); }
    if (!saved?.room || !saved.conversationId || !(saved.caller?.id === user.id || saved.participants?.includes(user.id)) || !["voice", "video"].includes(saved.mode)) {
      window.sessionStorage.removeItem("phoenix-active-call"); return;
    }
    void joinRoom(saved).catch((error) => {
      console.warn("[Phoenix Calls] Saved call could not be resumed", error);
      window.sessionStorage.removeItem("phoenix-active-call");
      setCallError("The previous call has ended or could not reconnect. Start a new call when ready.");
    });
  }, [joinRoom, user?.id]);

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
      const { error: modeError } = await supabase.rpc("set_phoenix_call_mode", { p_call_id: invite.room, p_mode: mode });
      if (modeError) throw new Error(modeError.message);
      const allowedIds = Array.isArray(authorizedParticipants) ? authorizedParticipants as string[] : [];
      invite.participants = allowedIds.filter((id) => id !== user.id);
      invite.participantDetails = participants.filter((person) => invite.participants.includes(person.id));
      if (!invite.participants.length) throw new Error("No other authorized conversation members are available.");
      setCall({ ...invite });
      await joinRoom(invite);
      await Promise.all(invite.participants.map((targetId) => sendUserEvent(targetId, "call-invite", invite as unknown as Record<string, unknown>)));
    } catch (error) {
      await cleanupCall();
      throw error;
    }
  }, [cleanupCall, joinRoom, sendUserEvent, user]);

  const acceptCall = async () => {
    if (!incoming) return;
    try { await joinRoom(incoming); }
    catch (error) {
      await cleanupCall();
      setCallError(error instanceof Error ? error.message : "Could not join call.");
    }
  };

  const declineCall = async () => {
    if (!incoming) return;
    await sendUserEvent(incoming.caller.id, "call-decline", { room: incoming.room, userId: user?.id });
    setIncoming(null);
  };

  const endCall = async () => {
    const active = callRef.current;
    if (active && user) {
      try { await supabase.rpc("mark_phoenix_call_left", { p_call_id: active.room }); } catch { /* Leaving the room must still complete locally. */ }
      await roomChannel.current?.send({ type: "broadcast", event: "leave", payload: { userId: user.id } });
      if (user.id === active.caller.id) {
        await roomChannel.current?.send({ type: "broadcast", event: "end", payload: { userId: user.id } });
        await Promise.all(active.participants.map((id) => sendUserEvent(id, "call-cancel", { room: active.room })));
      }
    }
    if (active && user?.id === active.caller.id) {
      await supabase.from("phoenix_calls").update({ ended_at: new Date().toISOString() })
        .eq("id", active.room).is("ended_at", null);
    }
    await cleanupCall();
  };

  useEffect(() => {
    if (!call || !joined) return;
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - (callRef.current?.startedAt || Date.now())) / 1000))), 1000);
    return () => window.clearInterval(timer);
  }, [call, joined]);

  useEffect(() => {
    if (!call || !joined) return;
    const heartbeat = window.setInterval(() => {
      void supabase.rpc("mark_phoenix_call_joined", { p_call_id: call.room }).then(({ error }) => {
        if (error) setCallError("Call membership could not be refreshed. Reconnect if the call ends unexpectedly.");
      });
    }, 30000);
    return () => window.clearInterval(heartbeat);
  }, [call, joined, supabase]);

  useEffect(() => {
    if (!call || !joined || !navigator.mediaDevices?.enumerateDevices) return;
    let active = true;
    const refresh = async () => {
      try { const found = await navigator.mediaDevices.enumerateDevices(); if (active) setDevices(found); }
      catch { if (active) setCallError("Could not list media devices. Check browser permissions."); }
    };
    void refresh();
    navigator.mediaDevices.addEventListener?.("devicechange", refresh);
    return () => { active = false; navigator.mediaDevices.removeEventListener?.("devicechange", refresh); };
  }, [call, joined]);

  const toggleMute = () => {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  };
  const toggleCamera = async () => {
    const next = !cameraOff;
    if (!next && !(localStream.current?.getVideoTracks().length)) {
      try {
        const camera = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        const track = camera.getVideoTracks()[0];
        if (!track) throw new Error("No camera track was returned.");
        localStream.current?.addTrack(track);
        cameraSenders.current.forEach((sender) => { void sender.replaceTrack(track); });
        setCallError("");
      } catch (error) {
        setCallError(error instanceof Error ? `Camera could not start: ${error.message}` : "Camera could not start. Check permissions and try again.");
        return;
      }
    }
    localStream.current?.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
  };
  const switchMicrophone = async (deviceId: string) => {
    if (!deviceId || !localStream.current) return;
    try {
      const replacement = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } }, video: false });
      const nextTrack = replacement.getAudioTracks()[0];
      if (!nextTrack) throw new Error("The selected microphone did not provide an audio track.");
      const previous = localStream.current.getAudioTracks();
      peers.current.forEach((pc) => {
        const sender = pc.getSenders().find((item) => item.track?.kind === "audio");
        if (sender) void sender.replaceTrack(nextTrack);
        else pc.addTrack(nextTrack, localStream.current!);
      });
      previous.forEach((track) => { localStream.current?.removeTrack(track); track.stop(); });
      localStream.current.addTrack(nextTrack);
      setSelectedMic(deviceId); setCallError("");
    } catch (error) { setCallError(error instanceof Error ? `Microphone switch failed: ${error.message}` : "Could not switch microphone."); }
  };

  const switchCamera = async (deviceId: string) => {
    if (!deviceId || !localStream.current) return;
    try {
      const replacement = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const nextTrack = replacement.getVideoTracks()[0];
      if (!nextTrack) throw new Error("The selected camera did not provide a video track.");
      const previous = localStream.current.getVideoTracks();
      cameraSenders.current.forEach((sender) => { void sender.replaceTrack(nextTrack); });
      previous.forEach((track) => { localStream.current?.removeTrack(track); track.stop(); });
      localStream.current.addTrack(nextTrack);
      setSelectedCamera(deviceId); setCameraOff(false); setCallError("");
    } catch (error) { setCallError(error instanceof Error ? `Camera switch failed: ${error.message}` : "Could not switch camera."); }
  };

  const switchSpeaker = async (deviceId: string) => {
    setSelectedSpeaker(deviceId);
    for (const audio of remoteAudioRefs.current.values()) {
      const sinkAudio = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      if (sinkAudio.setSinkId) await sinkAudio.setSinkId(deviceId).catch(() => setCallError("This browser could not switch the audio output device."));
    }
  };

  const stopScreenShare = async () => {
    const activeShare = screenStream.current;
    screenStream.current = null;
    screenSenders.current.forEach((sender) => { void sender.replaceTrack(null).catch(() => undefined); });
    activeShare?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    setSharing(false);
  };

  const toggleScreenShare = async () => {
    if (sharing) { await stopScreenShare(); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      screenStream.current = stream;
      peers.current.forEach((_pc, remoteId) => {
        // Screen share is an independent, pre-negotiated sender; camera stays live.
        const sender = screenSenders.current.get(remoteId);
        if (sender) void sender.replaceTrack(track);
      });
      track.onended = () => { void stopScreenShare(); };
      setSharing(true);
    } catch { setCallError("Screen sharing was cancelled or is unavailable."); }
  };

  const value = useMemo(() => ({ startCall, busy: Boolean(call || incoming) }), [call, incoming, startCall]);
  const formatTime = (total: number) => `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;

  return <GlobalCallsContext.Provider value={value}>
    {children}
    {incoming && !call && <div className="phoenix-call-incoming" role="dialog" aria-modal="true" aria-label="Incoming call">
      <div className="phoenix-call-incoming-card">
        <div className="phoenix-call-avatar">{incoming.caller.avatar ? <img src={incoming.caller.avatar} alt="" /> : incoming.caller.name.slice(0, 1).toUpperCase()}</div>
        <span className="phoenix-call-eyebrow">INCOMING {incoming.mode.toUpperCase()} CALL</span>
        <h2>{incoming.caller.name}</h2><p>{incoming.conversationName}</p>
        <div className="phoenix-call-incoming-actions">
          <button type="button" className="phoenix-call-decline" onClick={() => void declineCall()} aria-label="Decline call"><PhoneOff size={19}/></button>
          <button type="button" className="phoenix-call-accept" onClick={() => void acceptCall()} aria-label="Accept call"><Phone size={19}/></button>
        </div>
        {callError && <p className="phoenix-call-error">{callError}</p>}
      </div>
    </div>}
    {call && <section className={`phoenix-call-window${minimized ? " is-minimized" : ""}${expanded ? " is-expanded" : ""}`} style={{ transform: `translate(${dockPosition.x}px, ${dockPosition.y}px)` }} aria-label="Phoenix call">
      <header className="phoenix-call-window-head" onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragStart.current = { pointerX: event.clientX, pointerY: event.clientY, x: dockPosition.x, y: dockPosition.y };
      }} onPointerMove={(event) => {
        if (!dragStart.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        setDockPosition({ x: dragStart.current.x + event.clientX - dragStart.current.pointerX, y: dragStart.current.y + event.clientY - dragStart.current.pointerY });
      }} onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        dragStart.current = null;
      }}><div><span className="phoenix-call-live-dot"/><strong>{call.conversationName}</strong><small>{call.mode === "video" ? "Video call" : "Voice call"} · {formatTime(seconds)}</small></div>
        <div className="phoenix-call-window-actions"><button type="button" onClick={() => { setMinimized(false); setExpanded((value) => !value); }} aria-label={expanded ? "Restore call size" : "Expand call"}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button><button type="button" onClick={() => setMinimized((value) => !value)} aria-label={minimized ? "Restore call dock" : "Minimize call"}>{minimized ? <Maximize2 size={16}/> : <Minimize2 size={16}/>}</button><button type="button" onClick={() => void endCall()} aria-label="Close call"><X size={16}/></button></div>
      </header>
      {!minimized && <>
        <div className={`phoenix-call-stage${call.mode === "video" ? " is-video" : ""}`}>
          {call.mode === "video" && <>
            {cameraOff || !localStream.current?.getVideoTracks().length
              ? <div className="phoenix-call-audio-avatar phoenix-call-local-avatar">{user?.avatar ? <img src={user.avatar} alt=""/> : (user?.name || "You").slice(0,1).toUpperCase()}<small>Camera off</small></div>
              : <video className="phoenix-call-local-video" autoPlay muted playsInline ref={(element) => { if (element && localStream.current) element.srcObject = new MediaStream(localStream.current.getVideoTracks()); }}/>} 
            {screenStream.current && <video className="phoenix-call-screen-stage" autoPlay muted playsInline ref={(element) => { if (element && screenStream.current) element.srcObject = screenStream.current; }}/ >}
          </>}
          {remotePeers.length ? remotePeers.map((peer) => { const person = peer.id === call.caller.id ? call.caller : call.participantDetails.find((item) => item.id === peer.id); return <div className="phoenix-call-remote" key={peer.id}>{call.mode === "video" ? <>
              {peer.stream.getVideoTracks().length
                ? <video autoPlay muted playsInline ref={(element) => { if (element) element.srcObject = new MediaStream(peer.stream.getVideoTracks()); }}/>
                : <div className="phoenix-call-audio-avatar">{person?.avatar ? <img src={person.avatar} alt=""/> : (person?.name || "P").slice(0,1).toUpperCase()}<small>Camera off</small></div>}
              {peer.screenStream && <video className="phoenix-call-screen-stage" autoPlay muted playsInline ref={(element) => { if (element && peer.screenStream) element.srcObject = peer.screenStream; }}/ >}
            </> : <div className="phoenix-call-audio-avatar">{person?.avatar ? <img src={person.avatar} alt=""/> : (person?.name || "B").slice(0,1).toUpperCase()}</div>}<audio autoPlay ref={(element) => { if (element) { element.srcObject = peer.stream; remoteAudioRefs.current.set(peer.id, element); const output = element as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }; if (selectedSpeaker && output.setSinkId) void output.setSinkId(selectedSpeaker).catch(() => undefined); } }}/><span>{person?.name || "Phoenix member"}</span></div>; }) : <div className="phoenix-call-waiting"><div className="phoenix-call-avatar">{call.caller.avatar ? <img src={call.caller.avatar} alt=""/> : call.caller.name.slice(0,1).toUpperCase()}</div><strong>{call.caller.name}</strong><span>Waiting for others to join…</span></div>}
        </div>
        {callError && <p className="phoenix-call-error">{callError}</p>}
        <div className="phoenix-call-controls">
          <button type="button" className={muted ? "is-off" : ""} onClick={toggleMute} aria-label={muted ? "Unmute microphone" : "Mute microphone"}>{muted ? <MicOff size={18}/> : <Mic size={18}/>}</button>
          {call.mode === "video" && <button type="button" className={cameraOff ? "is-off" : ""} onClick={() => void toggleCamera()} aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}>{cameraOff ? <CameraOff size={18}/> : <Camera size={18}/>}</button>}
          {call.mode === "video" && <button type="button" className={sharing ? "is-active" : ""} onClick={() => void toggleScreenShare()} aria-label={sharing ? "Stop sharing screen" : "Share screen"}><MonitorUp size={18}/></button>}
          <button type="button" className="phoenix-call-hangup" onClick={() => void endCall()} aria-label="End call"><PhoneOff size={19}/></button>
        </div>
        <div className="phoenix-call-devices" aria-label="Call devices">
          <label>Microphone<select aria-label="Microphone" value={selectedMic} onChange={(event) => void switchMicrophone(event.target.value)}><option value="">Default microphone</option>{devices.filter((device) => device.kind === "audioinput").map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || "Microphone"}</option>)}</select></label>
          {call.mode === "video" && <label>Camera<select aria-label="Camera" value={selectedCamera} onChange={(event) => void switchCamera(event.target.value)}><option value="">Default camera</option>{devices.filter((device) => device.kind === "videoinput").map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || "Camera"}</option>)}</select></label>}
          <label>Speaker<select aria-label="Speaker" value={selectedSpeaker} onChange={(event) => void switchSpeaker(event.target.value)}><option value="">Default speaker</option>{devices.filter((device) => device.kind === "audiooutput").map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || "Speaker"}</option>)}</select></label>
        </div>
      </>}
    </section>}
  </GlobalCallsContext.Provider>;
}
