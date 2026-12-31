"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, MessageCircle, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { categoryFor, isQuietNow } from "@/lib/notification-rules";
import { syncPush } from "@/lib/push-client";

type Preferences = {
  enabled_categories: Record<string, boolean>;
  in_app_enabled: boolean;
  desktop_enabled: boolean;
  sound_enabled: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
};
type Notice = { id: string; event_type: string; title: string; body: string; href: string | null };

const defaults: Preferences = {
  enabled_categories: {}, in_app_enabled: true, desktop_enabled: false, sound_enabled: true,
  quiet_start: null, quiet_end: null,
};

// Browsers only allow sound after the person has interacted with the page,
// so one audio context is created and unlocked on the first click or key press.
let audio: AudioContext | null = null;
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch { /* Audio is optional. */ }
}
async function chime() {
  unlockAudio();
  if (!audio) return;
  try {
    if (audio.state === "suspended") await audio.resume();
    [[880, 0], [1174.7, 0.13]].forEach(([frequency, delay]) => {
      const start = audio!.currentTime + delay;
      const oscillator = audio!.createOscillator();
      const gain = audio!.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      oscillator.connect(gain); gain.connect(audio!.destination);
      oscillator.start(start); oscillator.stop(start + 0.3);
    });
  } catch { /* Audio is browser-controlled. */ }
}

async function showDesktop(notice: Notice, silent: boolean) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = {
    body: notice.body || "You have a new Phoenix notification.",
    icon: "/phoenix-mark.webp",
    tag: `phoenix-${notice.id}`, // same tag as the push copy, so it never appears twice
    silent,
    data: { href: notice.href },
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration("/");
    if (registration) return await registration.showNotification(notice.title, options);
    const popup = new Notification(notice.title, options);
    popup.onclick = () => { window.focus(); if (notice.href) window.location.href = notice.href; };
  } catch (error) {
    console.warn("[Phoenix] Desktop notification failed", error);
  }
}

export default function NotificationRuntime() {
  const [toasts, setToasts] = useState<Notice[]>([]);
  const dismiss = useCallback((id: string) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => {
    if (window.self !== window.top) return; // embedded previews must not alert a second time
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;
    const timers: number[] = [];

    const loadPrefs = async (userId: string) => {
      const { data } = await supabase.from("notification_preferences")
        .select("enabled_categories,in_app_enabled,desktop_enabled,sound_enabled,quiet_start,quiet_end")
        .eq("user_id", userId).maybeSingle();
      return (data || defaults) as Preferences;
    };

    const start = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active || !user) return;

      // Register this device for closed-app delivery if alerts were already allowed.
      void loadPrefs(user.id).then((prefs) => { if (prefs.desktop_enabled) void syncPush(); });

      const shown = new Set<string>();
      const alertFor = async (notice: Notice) => {
          // A ringing call has exactly one alert, raised by the calling system.
          if (notice.event_type === "call_incoming") return;

          // Already reading this chat: mark it seen instead of alerting.
          const openChat = document.documentElement.dataset.activeChat;
          if (openChat && notice.href === `/messages?chat=${openChat}` && document.hasFocus()) {
            await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", notice.id);
            return;
          }

          // Per-conversation mute is independent of global notification preferences.
          // Message notifications for muted chats are marked read and never surfaced.
          if ((notice.event_type || "").includes("message") && notice.href) {
            let mutedChatId: string | null = null;
            try { mutedChatId = new URL(notice.href, window.location.origin).searchParams.get("chat"); } catch { /* Ignore malformed notification links. */ }
            if (mutedChatId) {
              const { data: chatPreference } = await supabase.from("conversation_reads")
                .select("muted")
                .eq("user_id", user.id)
                .eq("conversation_id", mutedChatId)
                .maybeSingle();
              if (chatPreference?.muted) {
                await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", notice.id);
                return;
              }
            }
          }

          const prefs = await loadPrefs(user.id);
          if (!active) return;
          if (prefs.enabled_categories?.[categoryFor(notice.event_type || "")] === false) return;
          if (isQuietNow(prefs.quiet_start, prefs.quiet_end)) return;

          if (prefs.in_app_enabled) {
            setToasts((list) => [...list.filter((t) => t.id !== notice.id), notice].slice(-3));
            timers.push(window.setTimeout(() => dismiss(notice.id), 7000));
          }
          if (prefs.desktop_enabled) void showDesktop(notice, !prefs.sound_enabled || prefs.in_app_enabled);
          if (prefs.sound_enabled && prefs.in_app_enabled) {
            // With several tabs open, only the first one to get here plays the sound.
            let first = true;
            try {
              first = localStorage.getItem("pin-last-chime") !== notice.id;
              localStorage.setItem("pin-last-chime", notice.id);
            } catch { /* storage unavailable */ }
            if (first) void chime();
          }
      };
      const filter = `recipient_id=eq.${user.id}`;
      channel = supabase.channel(`phoenix-desktop-alerts-${user.id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter },
          (payload) => void alertFor(payload.new as Notice))
        // An unanswered call turns its "is calling" record into "Missed call".
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter }, (payload) => {
          const notice = payload.new as Notice & { read_at: string | null };
          if (notice.event_type !== "call_missed" || notice.read_at || shown.has(notice.id)) return;
          shown.add(notice.id);
          void alertFor(notice);
        }).subscribe();
    };
    void start();
    return () => {
      active = false;
      timers.forEach((t) => window.clearTimeout(t));
      if (channel) void supabase.removeChannel(channel);
    };
  }, [dismiss]);

  if (!toasts.length) return null;
  return <div className="pin-toast-stack" aria-live="polite">
    {toasts.map((toast) => (
      <div className="pin-toast" key={toast.id}>
        <a href={toast.href || "/notifications"}>
          <span className="pin-toast-icon">{toast.event_type.includes("message") ? <MessageCircle size={18} /> : <Bell size={18} />}</span>
          <span className="pin-toast-copy"><strong>{toast.title}</strong><small>{toast.body}</small></span>
        </a>
        <button type="button" onClick={() => dismiss(toast.id)} aria-label="Dismiss notification"><X size={15} /></button>
      </div>
    ))}
  </div>;
}
