// One Phoenix call: media, signalling, peer connections and recovery. UI-free.
//
// Every connection carries four fixed media slots, so turning a mic, camera or screen share on and
// off only swaps the track in its own slot. Nothing is renegotiated and nothing else is disturbed.
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export type CallMode = "voice" | "video";
export type CallSelf = { id: string; name: string; avatar: string | null };
export type CallInfo = {
  id: string; conversationId: string; mode: CallMode; title: string; group: boolean; createdBy: string;
  /** Local-clock time the call was answered, or null while ringing. */
  answeredAt: number | null;
};
export type Person = { id: string; name: string; avatar: string | null };
export type Participant = Person & {
  session: string; link: "connecting" | "connected" | "reconnecting";
  mic: boolean; cam: boolean; screen: boolean; speaking: boolean;
  audio: MediaStream; video: MediaStream; display: MediaStream; displayAudio: MediaStream;
};
export type MediaProblem = string | null;
export type CallSnapshot = {
  call: CallInfo;
  status: "connecting" | "ringing" | "connected" | "reconnecting";
  mic: boolean; cam: boolean; screen: boolean; speaking: boolean;
  micProblem: MediaProblem; camProblem: MediaProblem;
  cameraStream: MediaStream | null; screenStream: MediaStream | null;
  participants: Participant[];
  waitingFor: Person[];
  devices: { mics: MediaDeviceInfo[]; cameras: MediaDeviceInfo[]; speakers: MediaDeviceInfo[]; micId: string; cameraId: string; speakerId: string };
  notice: string | null;
};

const SLOT = { mic: 0, cam: 1, screen: 2, screenAudio: 3 } as const;
const KINDS = ["audio", "video", "video", "audio"] as const;
/** How long a silent participant is kept as "reconnecting" (covers a page refresh). */
const GRACE_MS = 30_000;
const RING_MS = 45_000;

type Meta = { userId: string; session: string; name: string; avatar: string | null; mic: boolean; cam: boolean; screen: boolean; joinedAt: number };
type Peer = {
  session: string; meta: Meta; pc: RTCPeerConnection | null; gen: string; streams: MediaStream[];
  link: Participant["link"]; since: number; lostAt: number | null; speaking: boolean;
  queue: Promise<unknown>; pending: Record<string, RTCIceCandidateInit[]>; level?: AnalyserNode;
};
type Signal = { from: string; to: string; gen?: string; sdp?: string; candidate?: RTCIceCandidateInit };

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function describeMediaError(error: unknown, device: "Microphone" | "Camera") {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return `${device} permission is blocked. Allow it in your browser's site settings, then retry.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return `No ${device.toLowerCase()} was found.`;
  if (name === "NotReadableError" || name === "AbortError") return `${device} is being used by another app or failed to start.`;
  return `${device} could not start.`;
}

export class CallEngine {
  private session = uid();
  private joinedAt = Date.now();
  private channel: RealtimeChannel | null = null;
  private peers = new Map<string, Peer>();
  private byes = new Set<string>();
  private iceServers: RTCIceServer[] = [];
  private micTrack: MediaStreamTrack | null = null;
  private camTrack: MediaStreamTrack | null = null;
  private display: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private micOn = true;
  private camOn = false;
  private micProblem: MediaProblem = null;
  private camProblem: MediaProblem = null;
  private devices: CallSnapshot["devices"] = { mics: [], cameras: [], speakers: [], micId: "", cameraId: "", speakerId: "" };
  private notice: string | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private audio: AudioContext | null = null;
  private selfLevel: AnalyserNode | null = null;
  private speaking = false;
  private channelDown = false;
  private hadRemote = false;
  private closed = false;
  private startedRinging = Date.now();

  constructor(
    private db: SupabaseClient,
    private self: CallSelf,
    public info: CallInfo,
    private roster: Person[],
    private onChange: () => void,
    /** The room is over for this tab. `reason` is shown to the person. */
    private onEnd: (reason: string) => void,
  ) {}

  snapshot(): CallSnapshot {
    const participants: Participant[] = [...this.peers.values()].map((p) => ({
      id: p.meta.userId, name: p.meta.name, avatar: p.meta.avatar, session: p.session,
      link: p.lostAt ? "reconnecting" : p.link, mic: p.meta.mic, cam: p.meta.cam, screen: p.meta.screen, speaking: p.speaking,
      audio: p.streams[SLOT.mic], video: p.streams[SLOT.cam], display: p.streams[SLOT.screen], displayAudio: p.streams[SLOT.screenAudio],
    }));
    const status = this.channelDown ? "reconnecting"
      : participants.length === 0 ? (this.hadRemote ? "reconnecting" : this.info.answeredAt ? "connecting" : "ringing")
      : participants.some((p) => p.link === "connected") ? "connected"
      : participants.some((p) => p.link === "reconnecting") ? "reconnecting" : "connecting";
    const present = new Set(participants.map((p) => p.id));
    return {
      call: this.info, status, mic: this.micOn && !!this.micTrack, cam: this.camOn && !!this.camTrack, screen: !!this.display,
      speaking: this.speaking, micProblem: this.micProblem, camProblem: this.camProblem,
      cameraStream: this.cameraStream, screenStream: this.display, participants,
      waitingFor: this.roster.filter((p) => p.id !== this.self.id && !present.has(p.id)),
      devices: this.devices, notice: this.notice,
    };
  }

  private changed() { if (!this.closed) this.onChange(); }

  say(message: string) {
    this.notice = message;
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => { this.notice = null; this.changed(); }, 5000);
    this.changed();
  }

  // ───────── joining ─────────
  async start(prefs: { mic: boolean; cam: boolean }) {
    this.micOn = prefs.mic;
    this.camOn = prefs.cam;
    this.changed();
    // Mic and camera are requested separately: a broken camera must never stop someone joining.
    await this.openMic();
    if (this.camOn) await this.openCamera();
    if (this.closed) return;
    void this.refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", this.onDevices);
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);

    try {
      const response = await fetch("/api/calls/ice-config", { cache: "no-store" });
      this.iceServers = response.ok ? (await response.json()).iceServers : [];
    } catch { this.iceServers = []; }
    if (this.closed) return;

    await this.joinRoom();
    if (this.closed) return;

    this.timers.push(setInterval(() => { this.watch(); void this.reviveRoom(); }, 2000));
    this.timers.push(setInterval(() => void this.heartbeat(), 12_000));
    this.timers.push(setInterval(() => void this.measureLevels(), 350));
  }

  /** The room carries the signalling. Without it nobody can hear anybody. */
  private async joinRoom() {
    await this.db.realtime.setAuth();
    const channel = this.db.channel(`phoenix-call-room-${this.info.id}`, {
      config: { private: true, presence: { key: this.session }, broadcast: { self: false } },
    });
    this.channel = channel;
    channel
      .on("presence", { event: "sync" }, () => this.syncPresence())
      .on("broadcast", { event: "offer" }, ({ payload }) => this.receive("offer", payload as Signal))
      .on("broadcast", { event: "answer" }, ({ payload }) => this.receive("answer", payload as Signal))
      .on("broadcast", { event: "ice" }, ({ payload }) => this.receive("ice", payload as Signal))
      .on("broadcast", { event: "redo" }, ({ payload }) => this.receive("redo", payload as Signal))
      .on("broadcast", { event: "bye" }, ({ payload }) => {
        const session = (payload as { from: string }).from;
        this.byes.add(session);
        this.removePeer(session);
        this.changed();
      })
      .subscribe((status) => {
        if (this.closed) return;
        if (this.channel !== channel) return;
        if (status === "SUBSCRIBED") { this.channelDown = false; this.downSince = 0; void this.publish(); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { this.channelDown = true; this.downSince ||= Date.now(); }
        this.changed();
      });
  }

  private downSince = 0;
  private joiningSince = 0;
  /** A room that never connects, or stays down, is thrown away and joined again. */
  private async reviveRoom() {
    if (this.closed || !this.channel || this.channel.state === "joined") { this.joiningSince = 0; return; }
    this.joiningSince ||= Date.now();
    if (Date.now() - this.joiningSince < 9000) return;
    this.joiningSince = Date.now();
    this.channelDown = true;
    this.say("Can't reach the call server. Retrying… check your internet, VPN or Wi-Fi.");
    const old = this.channel;
    this.channel = null;
    await this.db.removeChannel(old);
    if (this.closed) return;
    this.db.realtime.connect();
    await this.joinRoom();
  }

  private publish() {
    if (!this.channel || this.closed) return Promise.resolve();
    return this.channel.track({
      userId: this.self.id, session: this.session, name: this.self.name, avatar: this.self.avatar,
      mic: this.micOn && !!this.micTrack, cam: this.camOn && !!this.camTrack, screen: !!this.display, joinedAt: this.joinedAt,
    } satisfies Meta);
  }

  // ───────── local media ─────────
  private async openMic(deviceId?: string) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) },
      });
      if (this.closed) return stream.getTracks().forEach((t) => t.stop());
      this.micTrack?.stop();
      this.micTrack = stream.getAudioTracks()[0];
      this.micTrack.enabled = this.micOn;
      this.micTrack.onended = () => { this.micTrack = null; void this.openMic().then(() => this.changed()); };
      this.micProblem = null;
      this.devices = { ...this.devices, micId: this.micTrack.getSettings().deviceId || "" };
      this.selfLevel = this.analyser(stream);
      this.setSlot(SLOT.mic, this.micTrack);
    } catch (error) {
      this.micProblem = describeMediaError(error, "Microphone");
      if (!this.micTrack) this.micOn = false;
      this.setSlot(SLOT.mic, this.micTrack);
    }
    this.changed();
  }

  private async openCamera(choice: { deviceId?: string; facingMode?: string } = {}) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 },
          ...(choice.deviceId ? { deviceId: { exact: choice.deviceId } } : {}),
          ...(choice.facingMode ? { facingMode: choice.facingMode } : {}),
        },
      });
      if (this.closed) return stream.getTracks().forEach((t) => t.stop());
      this.camTrack?.stop();
      this.camTrack = stream.getVideoTracks()[0];
      this.camTrack.onended = () => {
        this.camTrack = null; this.cameraStream = null; this.camOn = false;
        this.camProblem = "The camera disconnected.";
        this.setSlot(SLOT.cam, null); void this.publish(); this.changed();
      };
      this.cameraStream = new MediaStream([this.camTrack]);
      this.camOn = true;
      this.camProblem = null;
      this.devices = { ...this.devices, cameraId: this.camTrack.getSettings().deviceId || "" };
      this.setSlot(SLOT.cam, this.camTrack);
    } catch (error) {
      this.camProblem = describeMediaError(error, "Camera");
      if (!this.camTrack) this.camOn = false;
    }
    this.changed();
  }

  async toggleMic() {
    if (!this.micTrack) { this.micOn = true; await this.openMic(); }
    else { this.micOn = !this.micOn; this.micTrack.enabled = this.micOn; }
    await this.publish(); this.changed();
  }

  async toggleCamera() {
    if (this.camOn && this.camTrack) {
      // Stop the device so the camera light goes off.
      this.camOn = false;
      this.camTrack.onended = null; this.camTrack.stop(); this.camTrack = null; this.cameraStream = null;
      this.setSlot(SLOT.cam, null);
    } else {
      this.camOn = true;
      await this.openCamera(this.devices.cameraId ? { deviceId: this.devices.cameraId } : {});
      if (this.camProblem && this.devices.cameraId) { this.camOn = true; await this.openCamera(); }
      void this.refreshDevices();
    }
    await this.publish(); this.changed();
  }

  async selectMic(deviceId: string) { await this.openMic(deviceId); await this.publish(); }
  async selectCamera(deviceId: string) {
    this.devices = { ...this.devices, cameraId: deviceId };
    if (this.camOn) { await this.openCamera({ deviceId }); await this.publish(); }
    this.changed();
  }
  /** Next camera: front/back on phones, or the next device. */
  async flipCamera() {
    const list = this.devices.cameras;
    if (!this.camOn) return;
    if (list.length > 1) {
      const next = list[(list.findIndex((d) => d.deviceId === this.devices.cameraId) + 1) % list.length];
      await this.selectCamera(next.deviceId);
    } else {
      const facing = this.camTrack?.getSettings().facingMode === "environment" ? "user" : "environment";
      await this.openCamera({ facingMode: facing });
      await this.publish();
    }
  }
  selectSpeaker(deviceId: string) { this.devices = { ...this.devices, speakerId: deviceId }; this.changed(); }

  async toggleScreen() {
    if (this.display) return this.stopScreen();
    if (!navigator.mediaDevices?.getDisplayMedia) return this.say("This browser can't share its screen. Try a desktop browser.");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: true });
      if (this.closed) return stream.getTracks().forEach((t) => t.stop());
      this.display = stream;
      const video = stream.getVideoTracks()[0];
      video.contentHint = "detail";
      video.onended = () => void this.stopScreen(); // the browser's own "Stop sharing" button
      this.setSlot(SLOT.screen, video);
      this.setSlot(SLOT.screenAudio, stream.getAudioTracks()[0] ?? null);
      await this.publish(); this.changed();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) this.say("Screen sharing could not start.");
    }
  }
  private async stopScreen() {
    this.display?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.display = null;
    this.setSlot(SLOT.screen, null);
    this.setSlot(SLOT.screenAudio, null);
    await this.publish(); this.changed();
  }

  private slotTrack(slot: number): MediaStreamTrack | null {
    if (slot === SLOT.mic) return this.micTrack;
    if (slot === SLOT.cam) return this.camTrack;
    if (slot === SLOT.screen) return this.display?.getVideoTracks()[0] ?? null;
    return this.display?.getAudioTracks()[0] ?? null;
  }
  private setSlot(slot: number, track: MediaStreamTrack | null) {
    for (const peer of this.peers.values()) {
      const sender = peer.pc?.getTransceivers()[slot]?.sender;
      if (sender) void sender.replaceTrack(track).catch(() => this.restart(peer));
    }
  }

  private onDevices = () => void this.refreshDevices();
  private async refreshDevices() {
    try {
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.deviceId);
      this.devices = { ...this.devices, mics: all.filter((d) => d.kind === "audioinput"), cameras: all.filter((d) => d.kind === "videoinput"), speakers: all.filter((d) => d.kind === "audiooutput") };
      this.changed();
    } catch { /* device list is optional */ }
  }

  // ───────── participants ─────────
  private syncPresence() {
    if (!this.channel || this.closed) return;
    const state = this.channel.presenceState() as unknown as Record<string, Meta[]>;
    const present = new Map<string, Meta>();
    for (const entries of Object.values(state)) {
      const meta = entries[entries.length - 1];
      if (meta?.session && meta.session !== this.session && !this.byes.has(meta.session)) present.set(meta.session, meta);
    }
    for (const meta of present.values()) {
      if (meta.userId === this.self.id) {
        // The same person joined from a newer tab or device: this one steps aside.
        if (meta.joinedAt > this.joinedAt) return this.finish("You continued this call in another tab.");
        continue;
      }
      let peer = this.peers.get(meta.session);
      if (!peer) {
        // A refreshed participant arrives with a new session; drop the old connection.
        for (const old of [...this.peers.values()]) if (old.meta.userId === meta.userId) this.removePeer(old.session);
        peer = this.addPeer(meta);
      }
      peer.meta = meta;
      peer.lostAt = null;
    }
    for (const peer of this.peers.values()) if (!present.has(peer.session) && !peer.lostAt) peer.lostAt = Date.now();
    this.changed();
  }

  private addPeer(meta: Meta) {
    const peer: Peer = {
      session: meta.session, meta, pc: null, gen: "", streams: KINDS.map(() => new MediaStream()),
      link: "connecting", since: Date.now(), lostAt: null, speaking: false, queue: Promise.resolve(), pending: {},
    };
    this.peers.set(meta.session, peer);
    this.hadRemote = true;
    if (!this.info.answeredAt) this.info = { ...this.info, answeredAt: Date.now() };
    if (this.initiates(peer)) this.restart(peer);
    return peer;
  }

  private removePeer(session: string) {
    const peer = this.peers.get(session);
    if (!peer) return;
    this.peers.delete(session);
    peer.pc?.close();
  }

  /** Exactly one side of each pair makes offers, so offers can never collide. */
  private initiates(peer: Peer) { return this.session < peer.session; }

  private send(event: string, peer: Peer, body: Partial<Signal> = {}) {
    void this.channel?.send({ type: "broadcast", event, payload: { from: this.session, to: peer.session, ...body } });
  }

  private connection(peer: Peer, gen: string) {
    peer.pc?.close();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: "max-bundle" });
    peer.pc = pc; peer.gen = gen; peer.since = Date.now();
    peer.streams = KINDS.map(() => new MediaStream());
    pc.onicecandidate = (e) => { if (e.candidate) this.send("ice", peer, { gen, candidate: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const slot = pc.getTransceivers().indexOf(e.transceiver);
      if (slot < 0) return;
      peer.streams[slot] = new MediaStream([e.track]);
      if (slot === SLOT.mic) peer.level = this.analyser(peer.streams[slot]) ?? undefined;
      this.changed();
    };
    pc.onconnectionstatechange = () => {
      if (peer.pc !== pc) return;
      const s = pc.connectionState;
      if (s === "connected") { peer.link = "connected"; this.tune(pc); }
      else if (s === "disconnected" || s === "failed") { peer.link = "reconnecting"; peer.since = Date.now(); }
      if (s === "failed") this.redo(peer);
      this.changed();
    };
    return pc;
  }

  private tune(pc: RTCPeerConnection) {
    const limits = [undefined, 2_500_000, 3_000_000, undefined];
    pc.getTransceivers().forEach((t, slot) => {
      const max = limits[slot];
      if (!max) return;
      const params = t.sender.getParameters();
      if (!params.encodings?.length) return;
      params.encodings[0].maxBitrate = max;
      params.degradationPreference = slot === SLOT.screen ? "maintain-resolution" : "balanced";
      void t.sender.setParameters(params).catch(() => {});
    });
  }

  /** Initiator: (re)build the connection and offer it. */
  private restart(peer: Peer) {
    if (!this.initiates(peer)) return this.redo(peer);
    this.chain(peer, async () => {
      const pc = this.connection(peer, uid());
      KINDS.forEach((kind, slot) => {
        const t = pc.addTransceiver(kind, { direction: "sendrecv" });
        const track = this.slotTrack(slot);
        if (track) void t.sender.replaceTrack(track);
      });
      await pc.setLocalDescription(await pc.createOffer());
      this.send("offer", peer, { gen: peer.gen, sdp: pc.localDescription!.sdp });
    });
  }
  private redo(peer: Peer) {
    peer.since = Date.now();
    if (this.initiates(peer)) this.restart(peer);
    else this.send("redo", peer);
  }

  private chain(peer: Peer, work: () => Promise<void>) {
    peer.queue = peer.queue.then(() => (this.closed || this.peers.get(peer.session) !== peer ? undefined : work()))
      .catch((error) => console.warn("[Phoenix call] negotiation", error));
  }

  private receive(event: "offer" | "answer" | "ice" | "redo", signal: Signal) {
    if (this.closed || signal.to !== this.session) return;
    let peer = this.peers.get(signal.from);
    if (!peer) {
      // The offer can beat the presence update; presence fills in the details a moment later.
      if (event !== "offer" || this.byes.has(signal.from)) return;
      this.syncPresence();
      peer = this.peers.get(signal.from) ?? this.addPeer({ userId: signal.from, session: signal.from, name: "Joining…", avatar: null, mic: false, cam: false, screen: false, joinedAt: 0 });
    }
    const target = peer;
    if (event === "redo") return this.restart(target);
    this.chain(target, async () => {
      if (event === "offer") {
        const pc = target.gen === signal.gen && target.pc ? target.pc : this.connection(target, signal.gen!);
        await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
        await Promise.all(pc.getTransceivers().map((t, slot) => {
          t.direction = "sendrecv";
          return t.sender.replaceTrack(this.slotTrack(slot));
        }));
        await pc.setLocalDescription(await pc.createAnswer());
        this.send("answer", target, { gen: target.gen, sdp: pc.localDescription!.sdp });
        await this.drain(target);
      } else if (event === "answer") {
        if (target.gen !== signal.gen || target.pc?.signalingState !== "have-local-offer") return;
        await target.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        await this.drain(target);
      } else if (signal.candidate && signal.gen) {
        if (target.gen === signal.gen && target.pc?.remoteDescription) await target.pc.addIceCandidate(signal.candidate).catch(() => {});
        else (target.pending[signal.gen] ||= []).push(signal.candidate);
      }
    });
  }
  private async drain(peer: Peer) {
    for (const candidate of peer.pending[peer.gen] || []) await peer.pc?.addIceCandidate(candidate).catch(() => {});
    delete peer.pending[peer.gen];
  }

  // ───────── recovery ─────────
  private watch() {
    const now = Date.now();
    for (const peer of [...this.peers.values()]) {
      if (peer.lostAt && now - peer.lostAt > GRACE_MS) {
        this.removePeer(peer.session);
        this.say(`${peer.meta.name} lost connection.`);
        continue;
      }
      if (!peer.lostAt && peer.pc?.connectionState !== "connected" && now - peer.since > (this.initiates(peer) ? 7000 : 9000)) this.redo(peer);
    }
    if (this.peers.size === 0 && this.hadRemote && !this.info.group) {
      // The other person in a 1:1 call is gone for good.
      this.emptySince ??= now;
      if (now - this.emptySince > 4000 && !this.channelDown) void this.leave("The other person disconnected.");
    } else this.emptySince = null;
    if (!this.hadRemote && !this.info.answeredAt && this.info.createdBy === this.self.id && now - this.startedRinging > RING_MS) void this.leave("No answer.");
    this.changed();
  }
  private emptySince: number | null = null;

  private async heartbeat() {
    const { data, error } = await this.db.rpc("ping_phoenix_call", { p_call_id: this.info.id });
    if (!error && data === false) this.finish("Call ended.");
  }
  private onOffline = () => { this.channelDown = true; this.changed(); };
  private onOnline = () => {
    this.db.realtime.connect();
    void this.publish();
    this.channelDown = false;
    for (const peer of this.peers.values()) this.redo(peer);
    this.changed();
  };

  // ───────── speaking indicator ─────────
  private analyser(stream: MediaStream) {
    try {
      this.audio ??= new AudioContext();
      const node = this.audio.createAnalyser();
      node.fftSize = 256;
      this.audio.createMediaStreamSource(stream).connect(node);
      return node;
    } catch { return null; }
  }
  private measureLevels() {
    const loud = (node?: AnalyserNode | null) => {
      if (!node) return false;
      const data = new Uint8Array(node.fftSize);
      node.getByteTimeDomainData(data);
      return data.some((v) => Math.abs(v - 128) > 10);
    };
    void this.audio?.resume();
    const mine = this.micOn && loud(this.selfLevel);
    let changed = mine !== this.speaking;
    this.speaking = mine;
    for (const p of this.peers.values()) {
      const now = p.meta.mic && loud(p.level);
      if (now !== p.speaking) { p.speaking = now; changed = true; }
    }
    if (changed) this.changed();
  }

  // ───────── leaving ─────────
  async leave(reason = "You left the call.") {
    if (this.closed) return;
    void this.channel?.send({ type: "broadcast", event: "bye", payload: { from: this.session } });
    const id = this.info.id;
    this.finish(reason);
    await this.db.rpc("leave_phoenix_call", { p_call_id: id });
  }

  /** Release everything without touching the room (it ended, or another tab owns it). */
  finish(reason: string) {
    if (this.closed) return;
    this.dispose();
    this.onEnd(reason);
  }

  dispose() {
    this.closed = true;
    this.timers.forEach(clearInterval);
    if (this.noticeTimer) clearTimeout(this.noticeTimer);
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.onDevices);
    window.removeEventListener("online", this.onOnline);
    window.removeEventListener("offline", this.onOffline);
    [this.micTrack, this.camTrack, ...(this.display?.getTracks() ?? [])].forEach((t) => { if (t) { t.onended = null; t.stop(); } });
    this.peers.forEach((p) => p.pc?.close());
    this.peers.clear();
    void this.audio?.close().catch(() => {});
    if (this.channel) void this.db.removeChannel(this.channel);
    this.channel = null;
  }
}
