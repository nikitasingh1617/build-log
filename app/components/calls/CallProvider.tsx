"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CallEngine, type CallMode, type CallSelf, type CallSnapshot, type Person } from "@/lib/calls/engine";
import { chime, endedSound, joinedSound, ringIncoming, ringOutgoing, soundBlocked, unlockAudio } from "@/lib/calls/sound";
import { isQuietNow } from "@/lib/notification-rules";
import CallWindow, { type CallLayout } from "./CallWindow";
import IncomingCall from "./IncomingCall";
import { CallEnded, RemoteAudio } from "./CallParts";
import "./calls.css";

export type ActiveCall = { callId: string; conversationId: string; mode: CallMode; createdBy: string; joinedIds: string[] };
export type Ringing = {
  callId: string; conversationId: string; mode: CallMode; title: string; group: boolean;
  callerId: string; callerName: string; callerAvatar: string | null; startedAt: number; opened?: boolean;
};
export type Ended = { title: string; reason: string; conversationId: string; mode: CallMode; seconds: number | null };

type ServerCall = {
  call_id: string; conversation_id: string; mode: CallMode; created_by: string; created_at: string;
  answered_at: string | null; active: boolean; now: string;
  members: { user_id: string; joined: boolean; declined: boolean }[];
};
type Prefs = {
  in_app_enabled: boolean; desktop_enabled: boolean; sound_enabled: boolean;
  call_in_app_enabled: boolean; call_desktop_enabled: boolean; call_sound_enabled: boolean;
  quiet_start: string | null; quiet_end: string | null;
};
const defaultPrefs: Prefs = {
  in_app_enabled: true, desktop_enabled: false, sound_enabled: true,
  call_in_app_enabled: true, call_desktop_enabled: true, call_sound_enabled: true,
  quiet_start: null, quiet_end: null,
};

type CallsValue = {
  startCall: (conversationId: string, title: string, people: { id: string; name: string; avatar?: string | null }[], mode: CallMode) => Promise<void>;
  joinCall: (callId: string) => Promise<void>;
  /** Shows the answer screen for a call opened from a notification. */
  openIncoming: (callId: string) => Promise<void>;
  showCall: () => void;
  busy: boolean;
  currentConversationId: string | null;
  activeCalls: ActiveCall[];
  mutedCallers: ReadonlySet<string>;
  setCallMuted: (userId: string, muted: boolean) => Promise<void>;
};

const CallsContext = createContext<CallsValue>({
  startCall: async () => {}, joinCall: async () => {}, openIncoming: async () => {}, showCall: () => {},
  busy: false, currentConversationId: null, activeCalls: [], mutedCallers: new Set(), setCallMuted: async () => {},
});
export const useGlobalCalls = () => useContext(CallsContext);

const STORE = "phoenix-call";
const RING_MS = 45_000;
const remember = (value: unknown) => {
  try { if (value) sessionStorage.setItem(STORE, JSON.stringify(value)); else sessionStorage.removeItem(STORE); } catch { /* private mode */ }
};
const recall = (): { callId: string; userId: string; mic: boolean; cam: boolean; title: string; layout?: CallLayout } | null => {
  try { return JSON.parse(sessionStorage.getItem(STORE) || "null"); } catch { return null; }
};
const friendly = (message: string) => /function .* does not exist|schema cache/i.test(message)
  ? "Calls need the latest database update (migration 0041). Ask the site owner to apply it." : message;

export function GlobalCallsProvider({ children }: { children: React.ReactNode }) {
  const db = useMemo(() => createClient(), []);
  const [me, setMe] = useState<CallSelf | null>(null);
  const [snapshot, setSnapshot] = useState<CallSnapshot | null>(null);
  const [layout, setLayout] = useState<CallLayout>("dock");
  const [ringing, setRinging] = useState<Ringing | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [activeCalls, setActiveCalls] = useState<ActiveCall[]>([]);
  const [mutedCallers, setMuted] = useState<Set<string>>(() => new Set());
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [deafened, setDeafened] = useState(false);
  const [busyNote, setBusyNote] = useState("");
  const engine = useRef<CallEngine | null>(null);
  const starting = useRef(false);
  const meRef = useRef<CallSelf | null>(null);
  const ringRef = useRef<Ringing | null>(null);
  const mutedRef = useRef(mutedCallers);
  const layoutRef = useRef(layout);
  meRef.current = me; ringRef.current = ringing; mutedRef.current = mutedCallers; layoutRef.current = layout;
  // Frames of Phoenix inside Phoenix (project previews) must never take part in calls.
  const framed = typeof window !== "undefined" && window.self !== window.top;

  // ───────── who am I, and my preferences ─────────
  useEffect(() => {
    if (framed) return;
    let alive = true;
    const load = async (id: string | undefined) => {
      if (!id) { if (alive) setMe(null); return; }
      if (meRef.current?.id === id) return;
      const { data } = await db.from("profiles").select("username,full_name,avatar_url").eq("id", id).maybeSingle();
      if (alive) setMe({ id, name: data?.full_name || data?.username || "Phoenix member", avatar: data?.avatar_url || null });
    };
    void db.auth.getSession().then(({ data }) => load(data.session?.user.id));
    // Deferred: calling Supabase inside the auth callback can deadlock the client.
    const { data: { subscription } } = db.auth.onAuthStateChange((_event, session) => { setTimeout(() => void load(session?.user.id), 0); });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [db, framed]);

  const loadPrefs = useCallback(async () => {
    const id = meRef.current?.id;
    if (!id) return;
    const [{ data: row }, { data: muted }] = await Promise.all([
      db.from("notification_preferences").select("*").eq("user_id", id).maybeSingle(),
      db.from("phoenix_muted_callers").select("muted_user_id").eq("user_id", id),
    ]);
    const next = { ...defaultPrefs, ...(row || {}) } as Prefs;
    setPrefs(next);
    const set = new Set((muted || []).map((r: { muted_user_id: string }) => r.muted_user_id));
    mutedRef.current = set;
    setMuted(set);
  }, [db]);

  const setCallMuted = useCallback(async (userId: string, muted: boolean) => {
    const id = meRef.current?.id;
    if (!id) return;
    const { error } = muted
      ? await db.from("phoenix_muted_callers").upsert({ user_id: id, muted_user_id: userId }, { onConflict: "user_id,muted_user_id", ignoreDuplicates: true })
      : await db.from("phoenix_muted_callers").delete().eq("user_id", id).eq("muted_user_id", userId);
    if (error) throw new Error(error.message);
    await loadPrefs();
    if (muted && ringRef.current?.callerId === userId) setRinging(null);
  }, [db, loadPrefs]);

  // ───────── conversation details ─────────
  const roomDetails = useCallback(async (conversationId: string) => {
    const [{ data: conversation }, { data: members }] = await Promise.all([
      db.from("conversations").select("*").eq("id", conversationId).maybeSingle(),
      db.from("conversation_members").select("user_id").eq("conversation_id", conversationId),
    ]);
    const ids = (members || []).map((m: { user_id: string }) => m.user_id);
    const { data: profiles } = await db.from("profiles").select("id,username,full_name,avatar_url").in("id", ids);
    const people: Person[] = (profiles || []).map((p: { id: string; username: string; full_name: string | null; avatar_url: string | null }) =>
      ({ id: p.id, name: p.full_name || p.username, avatar: p.avatar_url }));
    const group = conversation?.type !== "direct";
    const other = people.find((p) => p.id !== meRef.current?.id);
    return { group, people, title: group ? conversation?.name || "Group call" : other?.name || "Phoenix member" };
  }, [db]);

  // ───────── engine lifecycle ─────────
  const launch = useCallback((server: ServerCall, room: { title: string; group: boolean; people: Person[] }, media: { mic: boolean; cam: boolean }) => {
    const self = meRef.current!;
    const info = {
      id: server.call_id, conversationId: server.conversation_id, mode: server.mode, title: room.title, group: room.group,
      createdBy: server.created_by,
      answeredAt: server.answered_at ? Date.now() - Math.max(0, Date.parse(server.now) - Date.parse(server.answered_at)) : null,
    };
    engine.current?.dispose();
    const next: CallEngine = new CallEngine(db, self, info, room.people,
      () => { if (engine.current === next) setSnapshot(next.snapshot()); },
      (reason) => {
        if (engine.current !== next) return;
        engine.current = null;
        remember(null);
        setSnapshot(null);
        setDeafened(false);
        endedSound();
        const answeredAt = next.info.answeredAt;
        setEnded({ title: next.info.title, reason, conversationId: next.info.conversationId, mode: next.info.mode, seconds: answeredAt ? Math.round((Date.now() - answeredAt) / 1000) : null });
      });
    engine.current = next;
    setEnded(null);
    setRinging(null);
    setSnapshot(next.snapshot());
    void next.start(media).catch((error) => {
      console.error("[Phoenix call]", error);
      next.say("The call could not connect. Check your network and try again.");
    });
  }, [db]);

  const showCall = useCallback(() => setLayout((l) => (l === "pill" ? "dock" : l)), []);

  const joinCall = useCallback(async (callId: string) => {
    if (!meRef.current || starting.current) return;
    if (engine.current?.info.id === callId) return showCall();
    starting.current = true;
    unlockAudio();
    try {
      if (engine.current) await engine.current.leave();
      const { data, error } = await db.rpc("join_phoenix_call", { p_call_id: callId });
      if (error) throw new Error(friendly(error.message));
      const server = data as ServerCall;
      const room = await roomDetails(server.conversation_id);
      setLayout("dock");
      launch(server, room, { mic: true, cam: server.mode === "video" });
    } catch (error) {
      setRinging(null);
      setBusyNote(error instanceof Error ? error.message : "Could not join the call.");
      throw error;
    } finally { starting.current = false; }
  }, [db, launch, roomDetails, showCall]);

  const startCall = useCallback<CallsValue["startCall"]>(async (conversationId, _title, _people, mode) => {
    if (!meRef.current) throw new Error("Sign in to make a call.");
    if (!window.RTCPeerConnection || !navigator.mediaDevices) throw new Error("Calls need a modern browser over HTTPS.");
    if (engine.current) {
      if (engine.current.info.conversationId === conversationId) return showCall();
      throw new Error("Leave your current call before starting another one.");
    }
    if (starting.current) return;
    starting.current = true;
    unlockAudio();
    try {
      const { data, error } = await db.rpc("start_phoenix_call", { p_call_id: crypto.randomUUID(), p_conversation_id: conversationId, p_mode: mode });
      if (error) throw new Error(friendly(error.message));
      const server = data as ServerCall;
      const room = await roomDetails(conversationId);
      setLayout("dock");
      launch(server, room, { mic: true, cam: mode === "video" });
    } finally { starting.current = false; }
  }, [db, launch, roomDetails, showCall]);

  // ───────── incoming calls and running rooms ─────────
  const ringFor = useCallback(async (server: ServerCall, opened = false) => {
    const room = await roomDetails(server.conversation_id);
    const caller = room.people.find((p) => p.id === server.created_by);
    const age = Math.max(0, Date.parse(server.now) - Date.parse(server.created_at));
    setRinging({
      callId: server.call_id, conversationId: server.conversation_id, mode: server.mode, group: room.group,
      title: room.title, callerId: server.created_by, callerName: caller?.name || "Phoenix member",
      callerAvatar: caller?.avatar || null, startedAt: Date.now() - age, opened,
    });
  }, [roomDetails]);

  const refresh = useCallback(async () => {
    const self = meRef.current;
    if (!self) return;
    const { data, error } = await db.rpc("list_active_phoenix_calls");
    if (error) return;
    const calls = (data || []) as ServerCall[];
    setActiveCalls(calls.map((c) => ({
      callId: c.call_id, conversationId: c.conversation_id, mode: c.mode, createdBy: c.created_by,
      joinedIds: c.members.filter((m) => m.joined).map((m) => m.user_id),
    })));
    const ring = ringRef.current;
    if (ring && !calls.some((c) => c.call_id === ring.callId)) setRinging(null);
    if (!ring && !engine.current && !starting.current) {
      const waiting = calls.find((c) => {
        const mine = c.members.find((m) => m.user_id === self.id);
        return c.created_by !== self.id && mine && !mine.joined && !mine.declined && !mutedRef.current.has(c.created_by)
          && Date.parse(c.now) - Date.parse(c.created_at) < RING_MS;
      });
      if (waiting) await ringFor(waiting);
    }
  }, [db, ringFor]);

  const openIncoming = useCallback(async (callId: string) => {
    if (engine.current?.info.id === callId) return showCall();
    const { data } = await db.rpc("get_phoenix_call", { p_call_id: callId });
    const server = data as ServerCall | null;
    if (server?.active) await ringFor(server, true);
    else setBusyNote("That call has already ended.");
  }, [db, ringFor, showCall]);

  useEffect(() => {
    if (!me || framed) return;
    let alive = true;
    void (async () => {
      await loadPrefs();
      // Back from a refresh or navigation: rejoin the room if it is still running.
      const saved = recall();
      if (alive && saved && saved.userId === me.id && !engine.current) {
        const { data } = await db.rpc("get_phoenix_call", { p_call_id: saved.callId });
        const server = data as ServerCall | null;
        if (server?.active) {
          starting.current = true;
          try {
            const joined = await db.rpc("join_phoenix_call", { p_call_id: saved.callId });
            if (joined.error) throw new Error(joined.error.message);
            const room = await roomDetails(server.conversation_id);
            if (saved.layout) setLayout(saved.layout);
            if (alive) launch(joined.data as ServerCall, room, { mic: saved.mic, cam: saved.cam });
          } catch {
            remember(null);
          } finally { starting.current = false; }
        } else {
          remember(null);
          if (server) setEnded({ title: saved.title, reason: "The call ended while you were away.", conversationId: server.conversation_id, mode: server.mode, seconds: null });
        }
      }
      if (alive) await refresh();
    })();

    const channel = db.channel(`phoenix-call-inbox-${me.id}`, { config: { private: true } });
    channel.on("postgres_changes", { event: "INSERT", schema: "public", table: "phoenix_call_invites", filter: `recipient_user_id=eq.${me.id}` }, ({ new: row }) => {
      const invite = row as { call_id: string; sender_id: string; event_type: string; payload: Partial<Ringing> };
      const current = engine.current?.info.id;
      if (invite.event_type === "call-invite") {
        const p = invite.payload;
        if (invite.sender_id !== me.id && p.callId === invite.call_id && current !== invite.call_id) {
          void loadPrefs().then(() => {
            if (!alive || mutedRef.current.has(invite.sender_id) || ringRef.current) return;
            const next = { ...(p as Ringing), startedAt: Date.now() };
            ringRef.current = next;
            setRinging(next);
          });
        }
      } else if (invite.event_type === "call-accepted") {
        if (ringRef.current?.callId === invite.call_id) setRinging(null);
      } else if (invite.event_type === "call-decline") {
        if (invite.sender_id === me.id) { if (ringRef.current?.callId === invite.call_id) setRinging(null); }
        else if (current === invite.call_id) engine.current?.say("Your call was declined.");
      } else if (invite.event_type === "call-ended" || invite.event_type === "call-cancel") {
        if (ringRef.current?.callId === invite.call_id) setRinging(null);
        if (current === invite.call_id) engine.current?.finish("Call ended.");
      }
      void refresh();
    });
    channel.subscribe((status) => { if (status === "SUBSCRIBED") void refresh(); });

    const wake = () => { if (document.visibilityState === "visible") { void loadPrefs(); void refresh(); } };
    const prefsChanged = () => void loadPrefs();
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("phoenix-prefs-changed", prefsChanged);
    const poll = setInterval(() => void refresh(), 20_000);
    return () => {
      alive = false;
      clearInterval(poll);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("phoenix-prefs-changed", prefsChanged);
      void db.removeChannel(channel);
    };
  }, [db, framed, launch, loadPrefs, me, refresh, roomDetails]);

  // Signing out releases the camera and microphone.
  useEffect(() => {
    if (me) return;
    if (engine.current) { engine.current.dispose(); engine.current = null; setSnapshot(null); remember(null); }
    setRinging(null); setActiveCalls([]);
  }, [me]);

  useEffect(() => {
    if (!snapshot || !me) return;
    remember({ callId: snapshot.call.id, userId: me.id, title: snapshot.call.title, mic: snapshot.mic || !!snapshot.micProblem, cam: snapshot.cam || !!snapshot.camProblem, layout });
  }, [layout, me, snapshot]);

  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    return () => { window.removeEventListener("pointerdown", unlockAudio); window.removeEventListener("keydown", unlockAudio); };
  }, []);

  // Tells other tabs whether a Phoenix window is in front of the person right now.
  useEffect(() => {
    if (framed || !navigator.locks) return;
    let release: (() => void) | null = null;
    let wanted = false;
    const update = () => setTimeout(() => {
      const focused = document.visibilityState === "visible" && document.hasFocus();
      if (focused && !wanted) {
        wanted = true;
        void navigator.locks.request("phoenix-focused", { mode: "shared" }, () => wanted ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve());
      } else if (!focused && wanted) { wanted = false; release?.(); release = null; }
    }, 0);
    update();
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
      wanted = false; release?.();
    };
  }, [framed]);

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker || framed) return;
    const onMessage = (event: MessageEvent) => { if (event.data?.type === "phoenix-open-call") void openIncoming(event.data.callId); };
    worker.addEventListener("message", onMessage);
    return () => worker.removeEventListener("message", onMessage);
  }, [framed, openIncoming]);

  const inCall = !!snapshot;
  const quiet = isQuietNow(prefs.quiet_start, prefs.quiet_end);
  const inApp = prefs.in_app_enabled && prefs.call_in_app_enabled;
  const desktop = prefs.desktop_enabled && prefs.call_desktop_enabled && !quiet;
  const audible = prefs.sound_enabled && prefs.call_sound_enabled && !quiet;

  // One ring per call: across all open tabs, exactly one plays the tone and raises the desktop alert.
  useEffect(() => {
    if (!ringing || framed) return;
    const remaining = ringing.startedAt + RING_MS - Date.now();
    const expire = setTimeout(() => setRinging(null), Math.max(0, remaining));
    const stopper = new AbortController();
    const cleanups: (() => void)[] = [];
    const tag = `phoenix-call-${ringing.callId}`;

    const alertPerson = () => {
      if (inApp && audible) {
        if (inCall) chime(); else cleanups.push(ringIncoming());
      }
      if (desktop && "Notification" in window && Notification.permission === "granted") {
        void (async () => {
          const held = await navigator.locks?.query();
          if (stopper.signal.aborted || (inApp && held?.held?.some((l) => l.name === "phoenix-focused"))) return;
          const registration = await navigator.serviceWorker?.getRegistration("/");
          await registration?.showNotification(`${ringing.callerName} is calling`, {
            body: ringing.mode === "video" ? "Incoming video call" : "Incoming voice call",
            icon: "/phoenix-mark.webp", tag, requireInteraction: true, silent: !audible,
            data: { href: `/messages?incomingCall=${ringing.callId}` },
          });
        })().catch(() => {});
      }
    };
    // A tab whose sound is still locked by the browser only takes the lead if no other tab can.
    const lead = () => {
      if (!navigator.locks) return alertPerson();
      void navigator.locks.request(`phoenix-ring-${ringing.callId}`, { signal: stopper.signal }, async () => {
        alertPerson();
        await new Promise<void>((resolve) => stopper.signal.addEventListener("abort", () => resolve()));
      }).catch(() => {});
    };
    unlockAudio();
    const delay = setTimeout(lead, soundBlocked() ? 700 : 0);

    return () => {
      clearTimeout(delay);
      clearTimeout(expire);
      stopper.abort();
      cleanups.forEach((stop) => stop());
      void navigator.serviceWorker?.getRegistration("/").then((r) => r?.getNotifications({ tag })).then((list) => list?.forEach((n) => n.close())).catch(() => {});
    };
  }, [ringing?.callId, inApp, desktop, audible, inCall, framed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Caller's ringback, and a soft cue when someone arrives.
  const outgoing = snapshot?.status === "ringing" && snapshot.call.createdBy === me?.id;
  useEffect(() => { if (outgoing && prefs.sound_enabled && prefs.call_sound_enabled) return ringOutgoing(); }, [outgoing, prefs.sound_enabled, prefs.call_sound_enabled]);
  const connected = snapshot?.participants.filter((p) => p.link === "connected").length ?? 0;
  const previous = useRef(0);
  useEffect(() => { if (connected > previous.current && audible) joinedSound(); previous.current = connected; }, [connected, audible]);

  useEffect(() => { if (!busyNote) return; const t = setTimeout(() => setBusyNote(""), 4000); return () => clearTimeout(t); }, [busyNote]);

  const value = useMemo<CallsValue>(() => ({
    startCall, joinCall, openIncoming, showCall, busy: !!snapshot,
    currentConversationId: snapshot?.call.conversationId ?? null,
    activeCalls, mutedCallers, setCallMuted,
  }), [activeCalls, joinCall, mutedCallers, openIncoming, setCallMuted, showCall, snapshot, startCall]);

  return <CallsContext.Provider value={value}>
    {children}
    {snapshot && <>
      <RemoteAudio snapshot={snapshot} muted={deafened} onBlocked={() => engine.current?.say("Click anywhere to hear the call.")} />
      <CallWindow snapshot={snapshot} self={me!} engine={engine.current!} layout={layout} onLayout={setLayout}
        deafened={deafened} onDeafen={() => setDeafened((v) => !v)} />
    </>}
    {ringing && (inApp || ringing.opened) && <IncomingCall key={ringing.callId} ringing={ringing} inCall={inCall}
      silent={!audible} muted={mutedCallers.has(ringing.callerId)}
      onAccept={() => void joinCall(ringing.callId).catch(() => {})}
      onDecline={() => { void db.rpc("decline_phoenix_call", { p_call_id: ringing.callId }).then(({ error }) => { if (error) setBusyNote("Could not decline the call."); }); setRinging(null); }}
      onMute={() => void setCallMuted(ringing.callerId, true).catch(() => setBusyNote("Could not mute this caller."))} />}
    {ended && !snapshot && <CallEnded ended={ended} onClose={() => setEnded(null)}
      onRedial={() => void startCall(ended.conversationId, ended.title, [], ended.mode).catch((e) => setBusyNote(e.message))} />}
    {busyNote && <div className="pcall-note" role="status">{busyNote}</div>}
  </CallsContext.Provider>;
}
