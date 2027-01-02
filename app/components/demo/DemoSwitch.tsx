"use client";
// Admin-only switch that fills the app with demo data and takes it out again.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./demo.css";

const STEPS = {
  on: ["Inviting builders", "Launching projects", "Collecting upvotes", "Starting conversations", "Lighting it up"],
  off: ["Closing the demo", "Removing projects", "Saying goodbye", "Sweeping up", "Back to your real app"],
};

export default function DemoSwitch() {
  const [state, setState] = useState<{ on: boolean } | null>(null);
  const [busy, setBusy] = useState<"on" | "off" | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/demo").then((r) => r.json()).then((d) => { if (d.allowed) { setState({ on: Boolean(d.on) }); if (d.error) setError(d.error); } }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!busy) return;
    setStep(0);
    const timer = window.setInterval(() => setStep((s) => Math.min(s + 1, 4)), 900);
    return () => window.clearInterval(timer);
  }, [busy]);

  if (!state) return null;

  async function toggle() {
    const next = state!.on ? "off" : "on";
    setBusy(next); setError("");
    const started = Date.now();
    try {
      const response = await fetch("/api/demo", { method: next === "on" ? "POST" : "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.allowed) throw new Error(result.error || "You are not allowed to change demo data.");
      // Let the animation finish its story, then reload so every screen reads the new data.
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, 3600 - (Date.now() - started))));
      window.location.reload();
    } catch (e) { setError((e as Error).message); setBusy(null); }
  }

  return (
    <>
      <button type="button" role="switch" aria-checked={state.on} className="demo-switch" disabled={Boolean(busy)} onClick={() => void toggle()} title="Only admins see this. While on, everyone on the site sees the demo data.">
        <i aria-hidden /> Demo data {state.on ? "on" : "off"}
      </button>
      {error && <span className="demo-error" role="alert">{error}</span>}
      {busy && createPortal(
        <div className={`demo-show is-${busy}`} role="status" aria-live="assertive">
          <div className="demo-sparks" aria-hidden>{Array.from({ length: 36 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 12) * 0.22}s`, animationDuration: `${2.2 + (i % 5) * 0.4}s` }} />)}</div>
          <div className="demo-core"><img src="/phoenix-mark.webp" alt="" /></div>
          <b>{STEPS[busy][step]}…</b>
          <div className="demo-bar"><i style={{ width: `${(step + 1) * 20}%` }} /></div>
        </div>, document.body)}
    </>
  );
}
