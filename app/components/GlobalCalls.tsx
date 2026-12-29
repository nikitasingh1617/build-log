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
import { Camera, CameraOff, Mic, MicOff, Minimize2, MonitorUp, Phone, PhoneOff, Maximize2, Video, X, Volume2, VolumeX, RefreshCw } from "lucide-react";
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
type RemotePeer = { id: string; stream: MediaStream; screenStream?: MediaStream };
type GlobalCallsValue = {
  startCall: (conversationId: string, conversationName: string, participants: CallPerson[], mode: CallMode) => Promise<void>;
  busy: boolean;
};

const GlobalCallsContext = createContext<GlobalCallsValue>({ startCall: async () => {}, busy: false });
const ACTIVE_CALL_STORAGE_KEY = "phoenix:active-call:v1";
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
    // Soft telephone-style dual tone. Two short bursts, followed by a longer pause.
    const now = context.currentTime;
    const bursts = incomingTone ? [0, 0.58, 1.16] : [0];
    bursts.forEach((offset) => {
      [440, 480].forEach((frequency) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(incomingTone ? 0.12 : 0.025, now + offset + 0.04);
        gain.gain.setValueAtTime(incomingTone ? 0.12 : 0.025, now + offset + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.40);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.start(now + offset); oscillator.stop(now + offset + 0.42);
      });
    });
  } catch { /* Audio is best-effort; notification and visual ring remain available. */ }
}
function CallAvatar({ person, large = false }: { person?: CallPerson | null; large?: boolean }) {
  return <div className={large ? "phoenix-call-avatar phoenix-call-avatar-large" : "phoenix-call-avatar"}>
    {person?.avatar ? <img src={person.avatar} alt="" /> : (person?.name || "P").slice(0, 1).toUpperCase()}
  </div>;
}
function CallMediaTile({ stream, person, local = false, videoEnabled = true, speakerMuted = false }: {
  stream: MediaStream; person?: CallPerson | null; local?: boolean; videoEnabled?: boolean; speakerMuted?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    const playVideo = () => { if (video) void video.play().catch(() => undefined); };
    if (video) {
      if (video.srcObject !== stream) video.srcObject = stream;
      video.addEventListener("loadedmetadata", playVideo);
      video.addEventListener("canplay", playVideo);
      playVideo();
    }
    const audio = audioRef.current;
    if (audio && audio.srcObject !== stream) audio.srcObject = stream;
    if (audio) audio.muted = local || speakerMuted;
    if (audio && !local) void audio.play().catch(() => undefined);
    return () => {
      video?.removeEventListener("loadedmetadata", playVideo);
      video?.removeEventListener("canplay", playVideo);
    };
  }, [stream, local, speakerMuted]);
  const hasVideo = videoEnabled && stream.getVideoTracks().some((track) => track.readyState === "live" && track.enabled);
  return <div className={`phoenix-call-media-tile${local ? " is-local" : ""}${hasVideo ? " has-video" : " is-avatar"}`}>
    {hasVideo ? <video ref={videoRef} autoPlay muted playsInline /> : <CallAvatar person={person} large />}
    {!local && <audio ref={audioRef} autoPlay playsInline />}
    <span className="phoenix-call-media-name">{person?.name || "Phoenix member"}{local ? " · You" : ""}</span>
  </div>;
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
  const [expanded, setExpanded] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const [sharing, setSharing] = useState(false);
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [cameraStates, setCameraStates] = useState<Record<string, boolean>>({});
  const [seconds, setSeconds] = useState(0);
  const [restoringCall, setRestoringCall] = useState(false);
  const restoreAttempted = useRef(false);
  const callStartedAt = useRef<number | null>(null);
  const [callError, setCallError] = useState("");
  const [dialing, setDialing] = useState(false);
  const ringTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringStartedAt = useRef<number | null>(null);
  const userChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const roomChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const screenSenders = useRef(new Map<RTCPeerConnection, RTCRtpSender>());
  const screenStreamIds = useRef(new Set<string>());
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
    ringTimer.current = setInterval(() => playCallTone(incomingTone), incomingTone ? 3600 : 4200);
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
    screenSenders.current.clear();
    screenStreamIds.current.clear();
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
    setCameraStates({});
    setJoined(false);
    setMuted(false);
    setSpeakerMuted(false);
    setCameraOff(false);
    setCameraFacing("user");
    setSharing(false);
    setSeconds(0);
    callStartedAt.current = null;
    if (typeof window !== "undefined") window.localStorage.removeItem(ACTIVE_CALL_STORAGE_KEY);
    setCall(null);
    setIncoming(null);
    setMinimized(false);
    setExpanded(false);
    setCallError("");
  }, [stopRinging, supabase]);

  useEffect(() => { if (!user && callRef.current) void cleanupCall(); }, [cleanupCall, user]);

  const createPeer = useCallback((remoteId: string) => {
    const existing = peers.current.get(remoteId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServers.current });
    // Keep microphone, camera, and screen share as separate media streams.
    // Sending both video tracks independently lets the remote side render the
    // presentation and participant camera at the same time.
    const microphoneTracks = localStream.current?.getAudioTracks() || [];
    const cameraTracks = localStream.current?.getVideoTracks() || [];
    const screenTracks = screenStream.current?.getVideoTracks() || [];
    if (microphoneTracks.length) pc.addTrack(microphoneTracks[0], localStream.current!);
    if (cameraTracks.length) pc.addTrack(cameraTracks[0], localStream.current!);
    if (screenTracks.length) screenSenders.current.set(pc, pc.addTrack(screenTracks[0], screenStream.current!));
    pc.onicecandidate = (event) => {
      if (event.candidate) void roomChannel.current?.send({ type: "broadcast", event: "ice", payload: { to: remoteId, from: userRef.current?.id, candidate: event.candidate.toJSON() } });
    };
    pc.ontrack = (event) => {
      // Screen-share tracks are signalled with their MediaStream ID before/alongside
      // renegotiation. Classify before creating the peer entry: the first track to
      // arrive may be the presentation, not the participant camera.
      const stream = event.streams[0] || new MediaStream([event.track]);
      const isScreen = event.track.kind === "video" && (
        screenStreamIds.current.has(stream.id) ||
        event.track.getSettings().displaySurface !== undefined
      );
      event.track.addEventListener("ended", () => {
        setRemotePeers((current) => current.map((peer) => peer.id === remoteId && peer.screenStream?.id === stream.id
          ? { ...peer, screenStream: undefined } : peer));
      }, { once: true });
      setRemotePeers((current) => {
        const existing = current.find((peer) => peer.id === remoteId);
        if (!existing) {
          return [...current, isScreen
            ? { id: remoteId, stream: new MediaStream(), screenStream: stream }
            : { id: remoteId, stream }];
        }
        if (isScreen) return current.map((peer) => peer.id === remoteId ? { ...peer, screenStream: stream } : peer);
        // Keep the participant camera stream stable when the screen track arrives.
        return current.map((peer) => peer.id === remoteId ? { ...peer, stream } : peer);
      });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed" || pc.connectionState === "disconnected") {
        setRemotePeers((current) => current.filter((peer) => peer.id !== remoteId));
      }
    };
    peers.current.set(remoteId, pc);
    return pc;
  }, []);

  const joinRoom = useCallback(async (invite: CallInvite, reconnecting = false) => {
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
    // Audio is the only required device. A camera is an optional enhancement:
    // browsers/devices that cannot open video must still be able to join the call.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    let videoAvailable = invite.mode !== "video";
    if (invite.mode === "video") {
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "user" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } },
        });
        videoOnly.getVideoTracks().forEach((track) => stream.addTrack(track));
        videoAvailable = videoOnly.getVideoTracks().length > 0;
      } catch {
        // Keep the audio stream and join with the camera off. The user can retry later.
        videoAvailable = false;
      }
    }
    localStream.current = stream;
    setCameraOff(invite.mode === "video" && !videoAvailable);
    setCall(invite);
    callStartedAt.current = callStartedAt.current || Date.now();
    window.localStorage.setItem(ACTIVE_CALL_STORAGE_KEY, JSON.stringify({ invite, startedAt: callStartedAt.current }));
    setIncoming(null);
    setJoined(true);
    setMinimized(false);
    setCallError(videoAvailable || invite.mode !== "video" ? "" : "Camera unavailable. You joined with your camera off.");

    const channel = supabase.channel(`phoenix-call-room-${invite.room}`, { config: { private: true, broadcast: { self: false } } });
    roomChannel.current = channel;
    channel.on("broadcast", { event: "join" }, async ({ payload }) => {
      const remoteId = String(payload.userId || "");
      if (!remoteId || remoteId === currentUser.id) return;
      if (payload.screenStreamId) screenStreamIds.current.add(String(payload.screenStreamId));
      if (payload.reconnect === true) {
        const stalePeer = peers.current.get(remoteId);
        stalePeer?.close();
        peers.current.delete(remoteId);
        if (stalePeer) screenSenders.current.delete(stalePeer);
      }
      const pc = createPeer(remoteId);
      if (pc.signalingState !== "stable") return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await channel.send({ type: "broadcast", event: "offer", payload: { to: remoteId, from: currentUser.id, description: pc.localDescription, screenStreamId: screenStream.current?.id || null } });
    });
    channel.on("broadcast", { event: "offer" }, async ({ payload }) => {
      if (payload.to !== currentUser.id) return;
      const remoteId = String(payload.from || "");
      if (!remoteId) return;
      if (payload.screenStreamId) screenStreamIds.current.add(String(payload.screenStreamId));
      const pc = createPeer(remoteId);
      await pc.setRemoteDescription(payload.description as RTCSessionDescriptionInit);
      const queued = pendingCandidates.current.get(remoteId) || [];
      for (const candidate of queued) await pc.addIceCandidate(candidate).catch(() => undefined);
      pendingCandidates.current.delete(remoteId);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await channel.send({ type: "broadcast", event: "answer", payload: { to: remoteId, from: currentUser.id, description: pc.localDescription, screenStreamId: screenStream.current?.id || null } });
    });
    channel.on("broadcast", { event: "answer" }, async ({ payload }) => {
      if (payload.to !== currentUser.id) return;
      const pc = peers.current.get(String(payload.from || ""));
      if (payload.screenStreamId) screenStreamIds.current.add(String(payload.screenStreamId));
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
    channel.on("broadcast", { event: "camera-state" }, ({ payload }) => {
      const remoteId = String(payload.userId || "");
      if (remoteId && remoteId !== currentUser.id) setCameraStates((current) => ({ ...current, [remoteId]: Boolean(payload.enabled) }));
    });
    channel.on("broadcast", { event: "screen-share-state" }, ({ payload }) => {
      const remoteId = String(payload.userId || "");
      if (remoteId && remoteId !== currentUser.id) {
        const streamId = String(payload.streamId || "");
        if (payload.enabled && streamId) {
          screenStreamIds.current.add(streamId);
          setRemotePeers((current) => current.map((peer) => peer.id === remoteId && peer.stream.id === streamId
            ? { ...peer, stream: new MediaStream(), screenStream: peer.stream } : peer));
        } else {
          if (streamId) screenStreamIds.current.delete(streamId);
          setRemotePeers((current) => current.map((peer) => peer.id === remoteId ? { ...peer, screenStream: undefined } : peer));
        }
      }
    });
    channel.on("broadcast", { event: "leave" }, ({ payload }) => {
      const remoteId = String(payload.userId || "");
      const closingPeer = peers.current.get(remoteId);
      if (closingPeer) screenSenders.current.delete(closingPeer);
      closingPeer?.close();
      peers.current.delete(remoteId);
      setRemotePeers((current) => current.filter((peer) => peer.id !== remoteId));
    });
    channel.on("broadcast", { event: "end" }, ({ payload }) => {
      const endedBy = String(payload?.userId || "");
      void cleanupCall();
    });
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") resolve();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error("Could not connect to the call. Please try again."));
      });
    });
    await channel.send({ type: "broadcast", event: "join", payload: { userId: currentUser.id, reconnect: reconnecting, screenStreamId: screenStream.current?.id || null } });
    await channel.send({ type: "broadcast", event: "camera-state", payload: { userId: currentUser.id, enabled: invite.mode === "video" && videoAvailable } });
  }, [cleanupCall, createPeer, supabase]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase.channel(`phoenix-call-inbox-${user.id}`, { config: { private: true } });
    channel.on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "phoenix_call_invites",
      filter: `recipient_user_id=eq.${user.id}`,
    }, async ({ new: row }) => {
      const invite = row as { call_id: string; sender_id: string; event_type: string; payload: Record<string, unknown> };
      const payload = invite.payload || {};
      if (invite.event_type === "call-invite") {
        const incomingInvite = payload as unknown as CallInvite;
        if (incomingInvite.room !== invite.call_id || incomingInvite.caller?.id !== invite.sender_id ||
            !incomingInvite.participants?.includes(user.id) || !["voice", "video"].includes(incomingInvite.mode)) return;
        if (!callRef.current && !incomingRef.current) {
          const [{ data: mutedCaller }, { data: callPrefs }] = await Promise.all([
            supabase.from("phoenix_muted_callers").select("muted_user_id").eq("user_id", user.id).eq("muted_user_id", invite.sender_id).maybeSingle(),
            supabase.from("notification_preferences").select("enabled_categories").eq("user_id", user.id).maybeSingle(),
          ]);
          if (mutedCaller || callPrefs?.enabled_categories?.calls === false) {
            await sendUserEvent(incomingInvite.caller.id, "call-decline", { room: incomingInvite.room, userId: user.id }).catch(() => undefined);
            return;
          }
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

  useEffect(() => {
    if (!user?.id || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const callId = params.get("incomingCall");
    if (!callId) return;
    let cancelled = false;
    void (async () => {
      const { data: row } = await supabase.from("phoenix_call_invites")
        .select("call_id,sender_id,payload,event_type")
        .eq("call_id", callId).eq("recipient_user_id", user.id)
        .eq("event_type", "call-invite").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (cancelled || !row || row.sender_id !== (row.payload as any)?.caller?.id) return;
      const recovered = row.payload as unknown as CallInvite;
      if (recovered.room !== callId || !recovered.participants?.includes(user.id)) return;
      const { data: muted } = await supabase.from("phoenix_muted_callers").select("muted_user_id")
        .eq("user_id", user.id).eq("muted_user_id", row.sender_id).maybeSingle();
      if (cancelled || muted) return;
      setIncoming(recovered);
      startRinging(true);
      params.delete("incomingCall");
      const query = params.toString();
      window.history.replaceState({}, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
    })();
    return () => { cancelled = true; };
  }, [startRinging, supabase, user?.id]);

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
    callStartedAt.current = Date.now();
    window.localStorage.setItem(ACTIVE_CALL_STORAGE_KEY, JSON.stringify({ invite, startedAt: callStartedAt.current }));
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
    if (!call || !joined) return;
    if (!callStartedAt.current) callStartedAt.current = Date.now();
    const update = () => setSeconds(Math.max(0, Math.floor((Date.now() - (callStartedAt.current || Date.now())) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [call, joined]);

  // A browser refresh destroys WebRTC objects, but not the server-side call room.
  // Persist only the room invite + start timestamp, validate the room again on
  // restore, then acquire fresh devices and negotiate a new peer connection.
  useEffect(() => {
    if (!user?.id || restoreAttempted.current || typeof window === "undefined") return;
    restoreAttempted.current = true;
    const raw = window.localStorage.getItem(ACTIVE_CALL_STORAGE_KEY);
    if (!raw) return;
    let saved: { invite?: CallInvite; startedAt?: number };
    try { saved = JSON.parse(raw) as { invite?: CallInvite; startedAt?: number }; }
    catch { window.localStorage.removeItem(ACTIVE_CALL_STORAGE_KEY); return; }
    const invite = saved.invite;
    if (!invite?.room || !invite.conversationId || !invite.participants?.includes(user.id) && invite.caller?.id !== user.id) {
      window.localStorage.removeItem(ACTIVE_CALL_STORAGE_KEY); return;
    }
    setRestoringCall(true);
    callStartedAt.current = Number.isFinite(saved.startedAt) ? saved.startedAt! : Date.now();
    setCall(invite);
    setMinimized(true);
    void joinRoom(invite, true).then(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - (callStartedAt.current || Date.now())) / 1000)));
      setMinimized(true);
      setCallError("Call restored after refresh. Reconnecting your media…");
    }).catch(async (error) => {
      await cleanupCall();
      window.localStorage.removeItem(ACTIVE_CALL_STORAGE_KEY);
      setCallError(error instanceof Error ? error.message : "This call could not be restored.");
    }).finally(() => setRestoringCall(false));
  }, [cleanupCall, joinRoom, user?.id]);

  const toggleMute = () => {
    const next = !muted;
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
  };
  const toggleCamera = async () => {
    if (!localStream.current || call?.mode !== "video") return;
    if (!cameraOff) {
      localStream.current.getVideoTracks().forEach((track) => { track.enabled = false; });
      setCameraOff(true);
      void roomChannel.current?.send({ type: "broadcast", event: "camera-state", payload: { userId: userRef.current?.id, enabled: false } });
      return;
    }
    try {
      const existing = localStream.current.getVideoTracks().find((track) => track.readyState === "live");
      if (existing) {
        existing.enabled = true;
      } else {
        const videoOnly = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: cameraFacing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } },
        });
        const nextTrack = videoOnly.getVideoTracks()[0];
        localStream.current.addTrack(nextTrack);
        peers.current.forEach((pc) => {
          const sender = pc.getSenders().find((item) => item.track?.kind === "video" && item.track !== screenStream.current?.getVideoTracks()[0]);
          if (sender) void sender.replaceTrack(nextTrack);
          else {
            pc.addTrack(nextTrack, localStream.current!);
            if (pc.signalingState === "stable") {
              void pc.createOffer().then(async (offer) => {
                await pc.setLocalDescription(offer);
                const remoteId = [...peers.current.entries()].find(([, peer]) => peer === pc)?.[0];
                if (remoteId) await roomChannel.current?.send({ type: "broadcast", event: "offer", payload: { to: remoteId, from: userRef.current?.id, description: pc.localDescription, screenStreamId: screenStream.current?.id || null } });
              }).catch(() => undefined);
            }
          }
        });
      }
      setCameraOff(false);
      setCallError("");
      void roomChannel.current?.send({ type: "broadcast", event: "camera-state", payload: { userId: userRef.current?.id, enabled: true } });
    } catch {
      setCallError("Camera is still unavailable. You can continue the call with audio.");
    }
  };
  const flipCamera = async () => {
    if (!localStream.current || call?.mode !== "video") return;
    try {
      const nextFacing = cameraFacing === "user" ? "environment" : "user";
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      const nextTrack = nextStream.getVideoTracks()[0];
      const previous = localStream.current.getVideoTracks()[0];
      if (previous) localStream.current.removeTrack(previous);
      localStream.current.addTrack(nextTrack);
      peers.current.forEach((pc) => {
        const sender = pc.getSenders().find((item) => item.track?.kind === "video" && item.track !== screenStream.current?.getVideoTracks()[0]);
        if (sender) void sender.replaceTrack(nextTrack);
        else {
          pc.addTrack(nextTrack, localStream.current!);
          if (pc.signalingState === "stable") {
            void pc.createOffer().then(async (offer) => {
              await pc.setLocalDescription(offer);
              const remoteId = [...peers.current.entries()].find(([, peer]) => peer === pc)?.[0];
              if (remoteId) await roomChannel.current?.send({ type: "broadcast", event: "offer", payload: { to: remoteId, from: userRef.current?.id, description: pc.localDescription, screenStreamId: screenStream.current?.id || null } });
            }).catch(() => undefined);
          }
        }
      });
      previous?.stop();
      setCameraFacing(nextFacing);
      setCameraOff(false);
      void roomChannel.current?.send({ type: "broadcast", event: "camera-state", payload: { userId: userRef.current?.id, enabled: true } });
    } catch {
      setCallError("That camera is unavailable. You can keep talking with your camera off.");
    }
  };

  const renegotiatePeer = async (pc: RTCPeerConnection, remoteId: string) => {
    if (pc.signalingState !== "stable") return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await roomChannel.current?.send({
        type: "broadcast", event: "offer",
        payload: { to: remoteId, from: userRef.current?.id, description: pc.localDescription, screenStreamId: screenStream.current?.id || null },
      });
    } catch { setCallError("The media connection is updating. Please try sharing again."); }
  };

  const stopScreenShare = async () => {
    const activeShare = screenStream.current;
    if (!activeShare) { setSharing(false); return; }
    screenStream.current = null;
    activeShare.getVideoTracks().forEach((track) => { track.onended = null; track.stop(); });
    peers.current.forEach((pc, remoteId) => {
      const sender = screenSenders.current.get(pc);
      if (sender) {
        // Keep the negotiated video sender alive; camera remains independent.
        void sender.replaceTrack(null);
      }
      // No removeTrack(): it can trigger an unnecessary renegotiation and
      // accidentally disturb the camera sender in browsers with one video m-line.
      void remoteId;
    });
    setSharing(false);
    void roomChannel.current?.send({ type: "broadcast", event: "screen-share-state", payload: { userId: userRef.current?.id, enabled: false, streamId: activeShare.id } });
  };

  const toggleScreenShare = async () => {
    if (sharing) { await stopScreenShare(); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } }, audio: false,
      });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error("No screen video track was provided.");
      screenStream.current = stream;
      peers.current.forEach((pc, remoteId) => {
        const sender = screenSenders.current.get(pc);
        if (sender) {
          void sender.replaceTrack(track).catch(() => {
            screenSenders.current.set(pc, pc.addTrack(track, stream));
            void renegotiatePeer(pc, remoteId);
          });
        } else {
          screenSenders.current.set(pc, pc.addTrack(track, stream));
          void renegotiatePeer(pc, remoteId);
        }
      });
      track.onended = () => { void stopScreenShare(); };
      setSharing(true);
      screenStreamIds.current.add(stream.id);
      void roomChannel.current?.send({ type: "broadcast", event: "screen-share-state", payload: { userId: userRef.current?.id, enabled: true, streamId: stream.id } });
      setCallError("");
    } catch { setCallError("Screen sharing was cancelled or is unavailable."); }
  };

  const value = useMemo(() => ({ startCall, busy: Boolean(call || incoming) }), [call, incoming, startCall]);
  const formatTime = (total: number) => `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;

  return <GlobalCallsContext.Provider value={value}>
    {children}
    {incoming && !call && <div className="phoenix-call-incoming" role="dialog" aria-modal="false" aria-label="Incoming call">
      <div className="phoenix-call-incoming-card">
        <div className="phoenix-call-avatar">{incoming.caller.avatar ? <img src={incoming.caller.avatar} alt="" /> : incoming.caller.name.slice(0, 1).toUpperCase()}</div>
        <span className="phoenix-call-eyebrow"><i/> INCOMING {incoming.mode.toUpperCase()} CALL</span>
        <h2>{incoming.caller.name}</h2><p>{incoming.conversationName}</p>
        <div className="phoenix-call-incoming-actions">
          <button type="button" className="phoenix-call-decline" onClick={() => void declineCall()} aria-label="Decline call"><PhoneOff size={19}/></button>
          <button type="button" className="phoenix-call-accept" onClick={() => void acceptCall()} aria-label="Accept call"><Phone size={19}/></button>
        </div>
        {callError && !(callError.startsWith("Camera unavailable.") && localStream.current?.getVideoTracks().some((track) => track.readyState === "live" && track.enabled)) && <p className="phoenix-call-error">{callError}</p>}
      </div>
    </div>}
    {call && <section className={`phoenix-call-window${minimized ? " is-minimized" : ""}${expanded && !minimized ? " is-expanded" : ""}`} aria-label="Phoenix call" role="dialog">
      <header className="phoenix-call-window-head"><div><span className="phoenix-call-live-dot"/><strong>{call.participantDetails[0]?.name || call.caller.name}</strong><small>{dialing ? "Calling…" : (call.mode === "video" ? "Video call" : "Voice call")} · {formatTime(seconds)}</small></div>
        <div className="phoenix-call-window-actions"><button type="button" onClick={() => { setMinimized((value) => !value); setExpanded(false); }} aria-label={minimized ? "Restore call" : "Minimize call"}>{minimized ? <Maximize2 size={16}/> : <Minimize2 size={16}/>}</button><button type="button" onClick={() => { setExpanded((value) => !value); setMinimized(false); }} aria-label={expanded ? "Compact call" : "Expand call"}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button><button type="button" onClick={() => void endCall()} aria-label="Close call"><X size={16}/></button></div>
      </header>
      {!minimized && <>
        <div className={`phoenix-call-stage${call.mode === "video" ? " is-video" : " is-audio"}${sharing || Boolean(screenStream.current) || remotePeers.some((peer) => peer.screenStream) ? " is-sharing" : ""}`}>
          {call.mode === "video" && (screenStream.current || remotePeers.some((peer) => peer.screenStream)) ? <>
            <div className="phoenix-call-screen-stage">
              {remotePeers.some((peer) => peer.screenStream)
                ? remotePeers.filter((peer) => peer.screenStream).map((peer) => {
                    const person = peer.id === call.caller.id ? call.caller : call.participantDetails.find((item) => item.id === peer.id);
                    return <CallMediaTile key={`screen-${peer.id}`} stream={peer.screenStream!} person={{ id: peer.id, name: `${person?.name || "Participant"} · Screen` }} videoEnabled />;
                  })
                : <div className="phoenix-call-share-status"><MonitorUp size={30}/><strong>You’re sharing your screen</strong><span>Your screen is being shared with everyone in this call.</span></div>}
            </div>
            <div className="phoenix-call-participant-rail" style={{ display: "flex", flex: "0 0 112px", height: 112, minHeight: 112, maxHeight: 112, width: "100%", overflowX: "auto", overflowY: "hidden", alignItems: "stretch", gap: 10 }}>
              {localStream.current && <CallMediaTile stream={localStream.current} person={user} local videoEnabled={!cameraOff} />}
              {remotePeers.map((peer) => {
                const person = peer.id === call.caller.id ? call.caller : call.participantDetails.find((item) => item.id === peer.id);
                return <CallMediaTile key={peer.id} stream={peer.stream} person={person} videoEnabled={call.mode === "video" && cameraStates[peer.id] !== false} speakerMuted={speakerMuted} />;
              })}
            </div>
          </> : <>
            {call.mode === "video" && localStream.current && <CallMediaTile stream={localStream.current} person={user} local videoEnabled={!cameraOff} />}
            {remotePeers.length ? remotePeers.map((peer) => {
              const person = peer.id === call.caller.id ? call.caller : call.participantDetails.find((item) => item.id === peer.id);
              return <CallMediaTile key={peer.id} stream={peer.stream} person={person} videoEnabled={call.mode === "video" && cameraStates[peer.id] !== false} speakerMuted={speakerMuted} />;
            }) : <div className="phoenix-call-waiting"><CallAvatar person={call.caller} large/><strong>{call.caller.name}</strong><span>Connecting securely…</span></div>}
          </>}
        </div>
        {callError && !(callError.startsWith("Camera unavailable.") && localStream.current?.getVideoTracks().some((track) => track.readyState === "live" && track.enabled)) && <p className="phoenix-call-error">{callError}</p>}
        <div className="phoenix-call-controls">
          <button type="button" className={muted ? "is-off" : ""} onClick={toggleMute} aria-label={muted ? "Unmute microphone" : "Mute microphone"}>{muted ? <MicOff size={18}/> : <Mic size={18}/>}</button>
          {call.mode === "video" && <button type="button" className={cameraOff ? "is-off" : ""} onClick={toggleCamera} aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}>{cameraOff ? <CameraOff size={18}/> : <Camera size={18}/>}</button>}
          {call.mode === "video" && <button type="button" onClick={() => void flipCamera()} aria-label="Flip camera"><RefreshCw size={18}/></button>}
          <button type="button" className={speakerMuted ? "is-off" : ""} onClick={() => setSpeakerMuted((value) => !value)} aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}>{speakerMuted ? <VolumeX size={18}/> : <Volume2 size={18}/>}</button>
          {call.mode === "video" && <button type="button" className={sharing ? "is-active" : ""} onClick={() => void toggleScreenShare()} aria-label={sharing ? "Stop sharing screen" : "Share screen"}><MonitorUp size={18}/></button>}
          <button type="button" className="phoenix-call-hangup" onClick={() => void endCall()} aria-label="End call"><PhoneOff size={19}/></button>
        </div>
      </>}
    </section>}
    {call && minimized && <button type="button" className="phoenix-call-floating-pill" onClick={() => { setMinimized(false); setExpanded(false); }} aria-label="Reopen active call">
      <span className="phoenix-call-live-dot"/><span className="phoenix-call-floating-name">{call.participantDetails[0]?.name || call.caller.name}</span><strong>{formatTime(seconds)}</strong><Maximize2 size={15}/>
    </button>}
    {restoringCall && <div className="phoenix-call-restore-toast" role="status">Reconnecting your call…</div>}
  </GlobalCallsContext.Provider>;
}
