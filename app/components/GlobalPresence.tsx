"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type GlobalPresenceValue = { onlineUserIds: ReadonlySet<string> };
const GlobalPresenceContext = createContext<GlobalPresenceValue>({ onlineUserIds: new Set() });

/**
 * Keeps one app-wide Realtime Presence channel alive across route changes.
 * Chat status therefore reflects activity anywhere in Phoenix, not only while
 * a person has the Messages page open.
 */
export function GlobalPresenceProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive) setUserId(data.user?.id ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!userId || (typeof window !== "undefined" && window.self !== window.top)) {
      setOnlineUserIds(new Set());
      return;
    }

    const channel = supabase.channel("phoenix-global-presence", {
      config: { presence: { key: userId } },
    });

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState() as Record<string, Array<{ user_id?: string }>>;
      const ids = new Set(
        Object.values(state).flat()
          .map((entry) => entry.user_id)
          .filter((id): id is string => Boolean(id)),
      );
      setOnlineUserIds(ids);
    });

    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({ user_id: userId, online_at: new Date().toISOString() });
      }
    });

    return () => {
      setOnlineUserIds((current) => {
        const next = new Set(current);
        next.delete(userId);
        return next;
      });
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId]);

  const value = useMemo(() => ({ onlineUserIds }), [onlineUserIds]);
  return <GlobalPresenceContext.Provider value={value}>{children}</GlobalPresenceContext.Provider>;
}

export function useGlobalPresence() {
  return useContext(GlobalPresenceContext);
}
