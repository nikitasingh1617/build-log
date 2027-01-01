import { createBrowserClient } from "@supabase/ssr";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;
let recoveryListenersAttached = false;

export function createClient() {
  if (browserClient) return browserClient;

  browserClient = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      realtime: {
        params: { eventsPerSecond: 20 },
        heartbeatIntervalMs: 15000,
        // Heartbeats run in a worker so a background tab does not drop the connection,
        // and slow networks get longer than the default 10 s to open it.
        worker: true,
        timeout: 25000,
        reconnectAfterMs: (attempt: number) => Math.min(1000 * 2 ** Math.min(attempt, 5), 30000),
      },
    }
  );

  // Browsers may suspend WebSockets while a tab sleeps or the device changes
  // networks. Ask the shared Realtime client to reconnect when connectivity
  // returns; Supabase will rejoin its subscribed channels after the socket is up.
  if (typeof window !== "undefined" && !recoveryListenersAttached) {
    const reconnect = () => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      try {
        browserClient?.realtime.connect();
      } catch (error) {
        console.warn("[Phoenix] Realtime reconnect request failed:", error);
      }
    };
    window.addEventListener("online", reconnect);
    window.addEventListener("focus", reconnect);
    document.addEventListener("visibilitychange", reconnect);
    recoveryListenersAttached = true;
  }

  return browserClient;
}
