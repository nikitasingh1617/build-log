"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

type Preferences = {
  enabled_categories: Record<string, boolean>;
  in_app_enabled: boolean;
  desktop_enabled: boolean;
  sound_enabled: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
};

const categoryFor = (eventType: string) => {
  if (eventType.includes("collab")) return "collaboration";
  if (eventType.includes("change") || eventType.includes("contribution") || eventType.includes("pull")) return "contributions";
  if (eventType.includes("message")) return "messages";
  if (eventType.includes("announcement")) return "announcements";
  if (eventType === "project_created" || eventType === "project_published") return "project_published";
  if (eventType.includes("project") || eventType.includes("update")) return "project_updated";
  return "announcements";
};

function isQuietNow(start: string | null, end: string | null) {
  if (!start || !end) return false;
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();
  const toMinutes = (v: string) => {
    const [h, m] = v.split(":").map(Number);
    return h * 60 + m;
  };
  const a = toMinutes(start), b = toMinutes(end);
  return a <= b ? current >= a && current < b : current >= a || current < b;
}

export default function NotificationRuntime() {
  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;

    const start = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active || !user) return;
      channel = supabase.channel(`phoenix-desktop-alerts-${user.id}`)
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "notifications",
          filter: `recipient_id=eq.${user.id}`,
        }, async (payload) => {
          const notice = payload.new as { event_type?: string; title?: string; body?: string; href?: string };
          const { data } = await supabase.from("notification_preferences")
            .select("enabled_categories,in_app_enabled,desktop_enabled,sound_enabled,quiet_start,quiet_end")
            .eq("user_id", user.id).maybeSingle();
          const prefs = (data || {
            enabled_categories: { project_published: true, project_updated: true, collaboration: true, contributions: true, messages: true, announcements: true },
            in_app_enabled: true, desktop_enabled: false, sound_enabled: false,
            quiet_start: null, quiet_end: null,
          }) as Preferences;
          const category = categoryFor(notice.event_type || "");
          if (prefs.enabled_categories?.[category] === false || isQuietNow(prefs.quiet_start, prefs.quiet_end)) return;

          if (prefs.desktop_enabled && typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            const n = new Notification(notice.title || "Phoenix update", {
              body: notice.body || "You have a new Phoenix notification.",
              icon: "/phoenix-mark.webp",
              tag: `phoenix-${notice.event_type || "update"}`,
            });
            if (notice.href) n.onclick = () => { window.focus(); window.location.href = notice.href!; };
          }
          if (prefs.sound_enabled) {
            try {
              const Ctx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
              if (Ctx) {
                const ctx = new Ctx(); const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
                oscillator.connect(gain); gain.connect(ctx.destination); oscillator.frequency.value = 660;
                gain.gain.setValueAtTime(0.045, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
                oscillator.start(); oscillator.stop(ctx.currentTime + 0.12);
                oscillator.onended = () => void ctx.close();
              }
            } catch { /* Audio is optional and browser-controlled. */ }
          }
        }).subscribe();
    };
    void start();
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, []);
  return null;
}
