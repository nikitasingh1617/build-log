"use client";

import { useEffect, useState } from "react";
import {
  Bell, BellRing, Check, Clock3, FolderKanban, GitPullRequest,
  MessageCircle, Megaphone, Monitor, Moon, Save, Sparkles, Volume2,
  Users, PhoneCall, type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { syncPush } from "@/lib/push-client";

const categories: { key: string; title: string; description: string; Icon: LucideIcon }[] = [
  { key: "project_published", title: "New public projects", description: "When a new showcase project is published.", Icon: Sparkles },
  { key: "project_updated", title: "Project updates", description: "Changes to projects you follow.", Icon: FolderKanban },
  { key: "collaboration", title: "Collaboration requests", description: "Requests, acceptances and collaboration decisions.", Icon: Users },
  { key: "contributions", title: "Contributions & pull requests", description: "New submissions and review or merge decisions.", Icon: GitPullRequest },
  { key: "messages", title: "Messages", description: "New direct, group and project messages.", Icon: MessageCircle },
  { key: "announcements", title: "Platform announcements", description: "Important Phoenix-wide notices.", Icon: Megaphone },
];

type Prefs = {
  enabled_categories: Record<string, boolean>;
  in_app_enabled: boolean;
  desktop_enabled: boolean;
  sound_enabled: boolean;
  call_desktop_enabled: boolean;
  call_in_app_enabled: boolean;
  call_sound_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
};
const defaults: Prefs = {
  enabled_categories: Object.fromEntries(categories.map(({ key }) => [key, true])),
  in_app_enabled: true, desktop_enabled: false, sound_enabled: true,
  call_desktop_enabled: true, call_in_app_enabled: true, call_sound_enabled: true,
  quiet_start: "", quiet_end: "",
};

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label}
    onClick={() => onChange(!checked)} className={`pin-notice-switch${checked ? " is-on" : ""}`}>
    <span className="pin-notice-switch-state" aria-hidden="true">{checked ? "On" : "Off"}</span>
    <span className="pin-notice-switch-track" aria-hidden="true"><span className="pin-notice-switch-knob" /></span>
  </button>;
}

export default function NotificationPreferences() {
  const [prefs, setPrefs] = useState<Prefs>(defaults);
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState("Loading your preferences…");
  const [saving, setSaving] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [dirty, setDirty] = useState(false);
  const [muted, setMuted] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (typeof window !== "undefined") setPermission("Notification" in window ? Notification.permission : "unsupported");
    const supabase = createClient();
    let alive = true;
    void supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (!alive) return;
      if (authError || !data.user) { setStatus("Sign in to manage notification preferences."); return; }
      setUserId(data.user.id);
      const { data: row, error } = await supabase.from("notification_preferences")
        .select("*")
        .eq("user_id", data.user.id).maybeSingle();
      if (!alive) return;
      if (error) { setStatus(`Couldn't load preferences: ${error.message}`); return; }
      if (row) setPrefs({
        enabled_categories: { ...defaults.enabled_categories, ...(row.enabled_categories || {}) },
        in_app_enabled: row.in_app_enabled ?? true,
        desktop_enabled: row.desktop_enabled ?? false,
        sound_enabled: row.sound_enabled ?? true,
        call_desktop_enabled: row.call_desktop_enabled ?? true,
        call_in_app_enabled: row.call_in_app_enabled ?? true,
        call_sound_enabled: row.call_sound_enabled ?? true,
        quiet_start: row.quiet_start?.slice(0, 5) || "",
        quiet_end: row.quiet_end?.slice(0, 5) || "",
      });
      setStatus("Your preferences are up to date.");
      const { data: rows } = await supabase.from("phoenix_muted_callers").select("muted_user_id").eq("user_id", data.user.id);
      const ids = (rows || []).map((r: { muted_user_id: string }) => r.muted_user_id);
      if (!ids.length) return;
      const { data: profiles } = await supabase.from("profiles").select("id,username,full_name").in("id", ids);
      if (alive) setMuted(ids.map((id: string) => {
        const p = (profiles || []).find((x: { id: string }) => x.id === id) as { full_name?: string; username?: string } | undefined;
        return { id, name: p?.full_name || p?.username || "Phoenix member" };
      }));
    });
    return () => { alive = false; };
  }, []);

  function update(patch: Partial<Prefs>) {
    setPrefs((old) => ({ ...old, ...patch }));
    setDirty(true);
    setStatus("You have unsaved changes.");
  }

  async function save(next = prefs) {
    if (!userId || saving) return;
    setSaving(true); setStatus("Saving your preferences…");
    const { error } = await createClient().from("notification_preferences").upsert({
      user_id: userId,
      enabled_categories: next.enabled_categories,
      in_app_enabled: next.in_app_enabled,
      desktop_enabled: next.desktop_enabled,
      sound_enabled: next.sound_enabled,
      call_desktop_enabled: next.call_desktop_enabled,
      call_in_app_enabled: next.call_in_app_enabled,
      call_sound_enabled: next.call_sound_enabled,
      quiet_start: next.quiet_start || null,
      quiet_end: next.quiet_end || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    setSaving(false);
    setDirty(Boolean(error));
    if (!error) window.dispatchEvent(new Event("phoenix-prefs-changed"));
    setStatus(error ? `Save failed: ${error.message}` : "Preferences saved successfully.");
  }

  async function unmute(id: string) {
    const { error } = await createClient().from("phoenix_muted_callers").delete().eq("user_id", userId!).eq("muted_user_id", id);
    if (error) { setStatus(`Couldn't unmute: ${error.message}`); return; }
    setMuted((list) => list.filter((m) => m.id !== id));
    window.dispatchEvent(new Event("phoenix-prefs-changed"));
  }

  async function enableDesktop() {
    if (!("Notification" in window)) { setPermission("unsupported"); setStatus("This browser does not support desktop notifications."); return; }
    const result = await Notification.requestPermission();
    setPermission(result);
    const next = { ...prefs, desktop_enabled: result === "granted" };
    setPrefs(next); setDirty(true);
    if (result === "granted") {
      await save(next);
      const push = await syncPush();
      setStatus(push.ok ? "Alerts are on, including when Phoenix is closed." : `Alerts are on while Phoenix is open. Closed-app delivery is not ready: ${push.reason}`);
    } else {
      setStatus("Permission wasn't granted. You can change it in your browser's site settings.");
    }
  }

  async function testDesktop() {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      setStatus("Allow desktop notifications first."); return;
    }
    const options = { body: "Desktop notifications are working.", icon: "/phoenix-mark.webp" };
    try {
      const registration = await navigator.serviceWorker?.getRegistration("/");
      if (registration) await registration.showNotification("Phoenix notification test", options);
      else new Notification("Phoenix notification test", options);
      setStatus("Test sent. If nothing appeared, allow notifications for your browser in your computer's settings and turn off Do Not Disturb.");
    } catch {
      setStatus("This browser blocked the test notification.");
    }
  }

  const quietInvalid = Boolean(prefs.quiet_start) !== Boolean(prefs.quiet_end);
  const delivery = [
    { key: "in_app_enabled" as const, title: "In-app notifications", detail: "Pop alerts down from the top of the screen inside Phoenix.", Icon: Bell },
    { key: "desktop_enabled" as const, title: "Desktop notifications", detail: "Show system pop-ups, even when Phoenix is closed.", Icon: Monitor },
    { key: "sound_enabled" as const, title: "Notification sound", detail: "Play a chime when a new alert arrives.", Icon: Volume2 },
  ];

  return <section className="pin-notifications-settings" aria-labelledby="notice-settings-title">
    <header className="pin-notice-heading">
      <div className="pin-notice-heading-icon"><BellRing size={21}/></div>
      <div><p className="pin-notice-eyebrow">YOUR EXPERIENCE</p><h2 id="notice-settings-title">Notifications</h2>
        <p>Choose what reaches you, and how Phoenix gets your attention.</p></div>
      <span className={`pin-notice-save-state${dirty ? " is-dirty" : ""}`}><span/>{dirty ? "Unsaved changes" : "Preferences synced"}</span>
    </header>

    <div className="pin-notice-section">
      <div className="pin-notice-section-title"><div><h3>Activity you care about</h3><p>Turn individual event types on or off.</p></div>
        <span>{Object.values(prefs.enabled_categories).filter(Boolean).length} of {categories.length} enabled</span></div>
      <div className="pin-notice-category-grid">
        {categories.map(({ key, title, description, Icon }) => (
          <div className="pin-notice-row" key={key}>
            <div className="pin-notice-row-icon"><Icon size={18}/></div>
            <div className="pin-notice-row-copy"><strong>{title}</strong><small>{description}</small></div>
            <Switch checked={prefs.enabled_categories[key] !== false}
              onChange={(checked) => update({ enabled_categories: { ...prefs.enabled_categories, [key]: checked } })}
              label={`${title} notifications`}/>
          </div>
        ))}
      </div>
    </div>

    <div className="pin-notice-section">
      <div className="pin-notice-section-title"><div><h3>Where Phoenix can reach you</h3><p>Choose your delivery methods.</p></div></div>
      <div className="pin-notice-delivery">
        {delivery.map(({ key, title, detail, Icon }) => (
          <div className="pin-notice-row" key={key}>
            <div className="pin-notice-row-icon"><Icon size={18}/></div>
            <div className="pin-notice-row-copy"><strong>{title}</strong><small>{detail}</small></div>
            <Switch checked={prefs[key]} onChange={(checked) => update({ [key]: checked } as Partial<Prefs>)}
              label={title}/>
          </div>
        ))}
      </div>
      <div className="pin-notice-browser">
        <div className="pin-notice-browser-copy"><strong>Browser permission</strong>
          <small>{permission === "granted" ? "Allowed by your browser" : permission === "denied" ? "Blocked — change this in browser site settings" : permission === "unsupported" ? "Not supported by this browser" : "Required before desktop alerts can appear"}</small></div>
        <div className="pin-notice-browser-actions">
          <button type="button" className="pin-notice-secondary" onClick={enableDesktop} disabled={permission === "unsupported"}><BellRing size={15}/>Allow alerts</button>
          <button type="button" className="pin-notice-secondary" onClick={testDesktop}><Check size={15}/>Send test</button>
        </div>
      </div>
    </div>

    <div className="pin-notice-section">
      <div className="pin-notice-section-title"><div><h3>Call notifications</h3><p>Control incoming-call alerts separately from your other notifications.</p></div></div>
      <div className="pin-notice-delivery">
        <div className="pin-notice-row">
          <div className="pin-notice-row-icon"><Monitor size={18}/></div>
          <div className="pin-notice-row-copy"><strong>Desktop incoming-call alerts</strong><small>Show an operating-system notification when someone calls, including when Phoenix is in the background. Requires desktop notifications and browser permission to be enabled.</small></div>
          <Switch checked={prefs.call_desktop_enabled} onChange={(checked) => update({ call_desktop_enabled: checked })} label="Desktop incoming-call alerts"/>
        </div>
        <div className="pin-notice-row">
          <div className="pin-notice-row-icon"><BellRing size={18}/></div>
          <div className="pin-notice-row-copy"><strong>In-app incoming-call alerts</strong><small>Show the ringing banner and incoming-call prompt inside Phoenix. Turning this off does not disable ordinary in-app notifications.</small></div>
          <Switch checked={prefs.call_in_app_enabled} onChange={(checked) => update({ call_in_app_enabled: checked })} label="In-app incoming-call alerts"/>
        </div>
        <div className="pin-notice-row">
          <div className="pin-notice-row-icon"><PhoneCall size={18}/></div>
          <div className="pin-notice-row-copy"><strong>Ringtone and call sounds</strong><small>Ring for incoming calls and play the tone while yours connects. The Notification sound switch must also be on.</small></div>
          <Switch checked={prefs.call_sound_enabled} onChange={(checked) => update({ call_sound_enabled: checked })} label="Ringtone and call sounds"/>
        </div>
      </div>
      <p className="pin-notice-status">The general Desktop notifications and In-app notifications switches above remain master controls. These call switches only control incoming calls.</p>
      {muted.length > 0 && <div className="pin-notice-muted">
        <h4>Callers who never ring you</h4>
        {muted.map((m) => <div key={m.id}><span>{m.name}</span><button type="button" className="pin-notice-secondary" onClick={() => void unmute(m.id)}>Unmute</button></div>)}
      </div>}
    </div>

    <div className="pin-notice-section pin-notice-quiet">
      <div className="pin-notice-quiet-icon"><Moon size={18}/></div>
      <div className="pin-notice-quiet-content"><h3>Quiet hours</h3>
        <p>Pause desktop alerts and sounds during your downtime. Times use your device&apos;s local timezone.</p>
        <div className="pin-notice-time-fields">
          <label>Start time<input type="time" value={prefs.quiet_start} onChange={(e) => update({ quiet_start: e.target.value })}/></label>
          <span>to</span>
          <label>End time<input type="time" value={prefs.quiet_end} onChange={(e) => update({ quiet_end: e.target.value })}/></label>
        </div>
        {quietInvalid && <p className="pin-notice-validation">Choose both times, or leave both blank to disable quiet hours.</p>}
      </div>
    </div>

    <footer className="pin-notice-footer">
      <div className="pin-notice-status" role="status" aria-live="polite">{status}
        <small>Press &quot;Allow alerts&quot; once on each device. If your browser is fully quit, alerts arrive when it next runs, unless it is allowed to run in the background.</small>
      </div>
      <button type="button" className="pin-notice-save" onClick={() => void save()} disabled={!userId || saving || quietInvalid || !dirty}>
        <Save size={16}/>{saving ? "Saving…" : "Save preferences"}
      </button>
    </footer>
  </section>;
}
