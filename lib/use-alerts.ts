"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { categoryFor } from "@/lib/notification-rules";

// Unread count for the sidebar. Chat messages are counted on Messages instead.
export function useAlerts(userId?: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!userId) { setCount(0); return; }
    const db = createClient();
    const load = async () => {
      const [{ data }, { data: pref }] = await Promise.all([
        db.from("notifications").select("event_type").eq("recipient_id", userId).neq("event_type", "message_received").neq("event_type", "call_incoming").is("read_at", null).is("dismissed_at", null).limit(100),
        db.from("notification_preferences").select("enabled_categories,in_app_enabled").eq("user_id", userId).maybeSingle(),
      ]);
      const on = (pref?.enabled_categories || {}) as Record<string, boolean>;
      setCount(pref?.in_app_enabled === false ? 0 : (data || []).filter((n) => on[categoryFor(n.event_type)] !== false).length);
    };
    void load();
    const channel = db.channel(`alert-count-${userId}-${Math.random()}`).on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => void load()).subscribe();
    window.addEventListener("alerts-changed", load);
    return () => { window.removeEventListener("alerts-changed", load); void db.removeChannel(channel); };
  }, [userId]);
  return count;
}
