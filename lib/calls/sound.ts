// All Phoenix sounds are synthesised, so there are no audio files to load or block.
let context: AudioContext | null = null;

/** Browsers only allow sound after a click or key press; call this from one. */
export function unlockAudio() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
  } catch { /* sound is optional */ }
}
export const soundBlocked = () => !context || context.state !== "running";

function note(frequency: number, at: number, length: number, volume: number, out: AudioNode, type: OscillatorType = "sine") {
  const ctx = context!;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  const start = ctx.currentTime + at;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain); gain.connect(out);
  osc.start(start); osc.stop(start + length + 0.05);
}

function loop(period: number, pattern: (out: GainNode) => void) {
  unlockAudio();
  if (!context) return () => {};
  const out = context.createGain();
  out.connect(context.destination);
  const play = () => { if (context?.state === "running") pattern(out); else void context?.resume(); };
  play();
  const timer = setInterval(play, period);
  return () => { clearInterval(timer); out.disconnect(); };
}

/** Warm rising marimba phrase, played twice per cycle. Returns a stop function. */
export const ringIncoming = () => loop(3000, (out) => {
  [0, 0.9].forEach((offset) => [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
    note(f, offset + i * 0.11, 0.55, 0.22, out);
    note(f * 2, offset + i * 0.11, 0.2, 0.05, out, "triangle");
  }));
});

/** Soft ringback the caller hears while waiting. */
export const ringOutgoing = () => loop(3600, (out) => {
  note(440, 0, 1.1, 0.06, out); note(480, 0, 1.1, 0.06, out);
});

function once(notes: [number, number][], volume: number) {
  unlockAudio();
  if (!context || context.state !== "running") return;
  notes.forEach(([f, at]) => note(f, at, 0.28, volume, context!.destination));
}
export const chime = () => once([[880, 0], [1174.66, 0.12]], 0.12);
export const joinedSound = () => once([[659.25, 0], [987.77, 0.09]], 0.08);
export const endedSound = () => once([[523.25, 0], [349.23, 0.12]], 0.08);
