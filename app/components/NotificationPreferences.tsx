"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, Check, Monitor, Volume2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const categories = [
  ["project_published", "New public projects", "When a new showcase project is published."],
  ["project_updated", "Project updates", "Changes to projects you follow."],
  ["collaboration", "Collaboration requests", "Requests, acceptances and collaboration decisions."],
  ["contributions", "Contributions and pull requests", "New submissions and review or merge decisions."],
  ["messages", "Messages", "New direct or project messages when Phoenix creates a notification for them."],
  ["announcements", "Platform announcements", "Important Phoenix-wide notices."],
] as const;

type Prefs = {
  enabled_categories: Record<string, boolean>;
  in_app_enabled: boolean;
  desktop_enabled: boolean;
  sound_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
};
const defaults: Prefs = {
  enabled_categories: Object.fromEntries(categories.map(([key]) => [key, true])),
  in_app_enabled: true, desktop_enabled: false, sound_enabled: false,
  quiet_start: "", quiet_end: "",
};

export default function NotificationPreferences() {
  const [prefs, setPrefs] = useState<Prefs>(defaults);
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState("Loading notification preferences…");
  const [saving, setSaving] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");

  useEffect(() => {
    if (typeof window !== "undefined") setPermission("Notification" in window ? Notification.permission : "unsupported");
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setStatus("Sign in to manage notification preferences."); return; }
      setUserId(data.user.id);
      const { data: row, error } = await supabase.from("notification_preferences")
        .select("enabled_categories,in_app_enabled,desktop_enabled,sound_enabled,quiet_start,quiet_end")
        .eq("user_id", data.user.id).maybeSingle();
      if (error) { setStatus(`Could not load preferences: ${error.message}`); return; }
      if (row) setPrefs({
        enabled_categories: { ...defaults.enabled_categories, ...(row.enabled_categories || {}) },
        in_app_enabled: row.in_app_enabled ?? true,
        desktop_enabled: row.desktop_enabled ?? false,
        sound_enabled: row.sound_enabled ?? false,
        quiet_start: row.quiet_start?.slice(0, 5) || "",
        quiet_end: row.quiet_end?.slice(0, 5) || "",
      });
      setStatus("Preferences loaded.");
    });
  }, []);

  async function save(next = prefs) {
    if (!userId) return;
    setSaving(true); setStatus("");
    const supabase = createClient();
    const { error } = await supabase.from("notification_preferences").upsert({
      user_id: userId,
      enabled_categories: next.enabled_categories,
      in_app_enabled: next.in_app_enabled,
      desktop_enabled: next.desktop_enabled,
      sound_enabled: next.sound_enabled,
      quiet_start: next.quiet_start || null,
      quiet_end: next.quiet_end || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    setStatus(error ? `Save failed: ${error.message}` : "Notification preferences saved.");
    setSaving(false);
  }

  async function enableDesktop() {
    if (!("Notification" in window)) { setStatus("This browser does not support desktop notifications."); return; }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      const next = { ...prefs, desktop_enabled: true };
      setPrefs(next); await save(next);
      setStatus("Desktop notifications enabled while Phoenix is open.");
    } else {
      const next = { ...prefs, desktop_enabled: false };
      setPrefs(next); await save(next);
      setStatus("Browser permission was not granted. You can change it in browser site settings.");
    }
  }

  function testDesktop() {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      setStatus("Allow desktop notifications first."); return;
    }
    new Notification("Phoenix notification test", { body: "Desktop notifications are working while Phoenix is open.", icon: "/phoenix-mark.webp" });
    setStatus("Test notification sent.");
  }

  const set = (patch: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...patch }));
  const quietInvalid = Boolean(prefs.quiet_start) !== Boolean(prefs.quiet_end);
  return <section className="pin-panel pin-settings-panel">
    <div className="pin-panel-head"><div><h2 className="flex items-center gap-2"><Bell size={18}/>Notifications</h2><p>Choose which Phoenix events can alert you.</p></div></div>
    <div className="pin-form">
      <div className="space-y-3">
        {categories.map(([key, title, description]) => (
          <label key={key} className="flex items-center justify-between gap-4 rounded-xl border p-3" style={{ borderColor: "var(--dash-border)" }}>
            <span><strong className="block text-sm">{title}</strong><small className="block text-xs" style={{ color: "var(--dash-muted)" }}>{description}</small></span>
            <input type="checkbox" checked={prefs.enabled_categories[key] !== false} onChange={(e) => set({ enabled_categories: { ...prefs.enabled_categories, [key]: e.target.checked } })}/>
          </label>
        ))}
      </div>
      <div className="mt-4 space-y-3 rounded-xl border p-4" style={{ borderColor: "var(--dash-border)" }}>
        <h3 className="font-bold flex items-center gap-2"><Monitor size={17}/>Delivery options</h3>
        <label className="flex items-center justify-between gap-3"><span><strong className="block text-sm">In-app notifications</strong><small className="text-xs" style={{ color: "var(--dash-muted)" }}>Keep alerts in your Phoenix notifications page.</small></span><input type="checkbox" checked={prefs.in_app_enabled} onChange={(e) => set({ in_app_enabled: e.target.checked })}/></label>
        <label className="flex items-center justify-between gap-3"><span><strong className="block text-sm">Desktop notifications</strong><small className="text-xs" style={{ color: "var(--dash-muted)" }}>Show browser notifications while Phoenix is open.</small></span><input type="checkbox" checked={prefs.desktop_enabled} onChange={(e) => set({ desktop_enabled: e.target.checked })}/></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="pin-settings-link" onClick={enableDesktop}><BellRing size={15}/>Allow desktop notifications</button>
          <button type="button" className="pin-settings-link" onClick={testDesktop}>Test notification</button>
          <span className="text-xs self-center" style={{ color: "var(--dash-muted)" }}>Browser permission: {permission}</span>
        </div>
        <label className="flex items-center justify-between gap-3"><span><strong className="block text-sm flex items-center gap-2"><Volume2 size={15}/>Notification sound</strong><small className="text-xs" style={{ color: "var(--dash-muted)" }}>Play a short tone for incoming alerts.</small></span><input type="checkbox" checked={prefs.sound_enabled} onChange={(e) => set({ sound_enabled: e.target.checked })}/></label>
      </div>
      <div className="mt-4 rounded-xl border p-4" style={{ borderColor: "var(--dash-border)" }}>
        <h3 className="font-bold">Quiet hours</h3>
        <p className="text-xs mt-1" style={{ color: "var(--dash-muted)" }}>Pause desktop alerts and sounds during these local times. Leave both blank to turn quiet hours off.</p>
        <div className="grid grid-cols-2 gap-3 mt-3">
          <label className="text-sm">From<input type="time" value={prefs.quiet_start} onChange={(e) => set({ quiet_start: e.target.value })}/></label>
          <label className="text-sm">Until<input type="time" value={prefs.quiet_end} onChange={(e) => set({ quiet_end: e.target.value })}/></label>
        </div>
        {quietInvalid && <p className="text-xs text-red-500 mt-2">Choose both quiet-hour times or leave both blank.</p>}
      </div>
      <button type="button" className="pin-primary mt-4" disabled={!userId || saving || quietInvalid} onClick={() => void save()}>{saving ? "Saving…" : "Save notification preferences"}</button>
      <p role="status" aria-live="polite" className="text-xs" style={{ color: "var(--dash-muted)" }}>{status}</p>
      <p className="text-xs" style={{ color: "var(--dash-muted)" }}>Desktop alerts currently work while Phoenix is open in a browser tab. Closed-browser/background Web Push is not enabled in this release.</p>
    </div>
  </section>;
}
