"use client";
import { useEffect } from "react";

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let cancelled = false;
    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        if (!cancelled) await registration.update();
      } catch {
        // Offline enhancements are optional; Phoenix remains usable without SW support.
      }
    };

    void register();
    return () => { cancelled = true; };
  }, []);

  return null;
}
