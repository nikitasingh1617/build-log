// Browser side of Web Push: this is what lets alerts arrive with no Phoenix tab open.
const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function syncPush(): Promise<{ ok: boolean; reason?: string }> {
  if (!pushSupported()) return { ok: false, reason: "This browser does not support background push." };
  if (!PUBLIC_KEY) return { ok: false, reason: "NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set in this deployment." };
  if (Notification.permission !== "granted") return { ok: false, reason: "Notification permission is not granted." };
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const registration = await navigator.serviceWorker.ready;
    const subscription = (await registration.pushManager.getSubscription())
      ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUBLIC_KEY }));
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: subscription.toJSON(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    if (!response.ok) {
      const info = await response.json().catch(() => ({}));
      return { ok: false, reason: info.error || `Could not save this device (HTTP ${response.status}).` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Push subscription failed." };
  }
}

// Called on sign-out so a shared computer stops receiving the previous person's alerts.
export async function forgetPush() {
  if (!pushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => {});
    await subscription.unsubscribe();
  } catch { /* Signing out must never fail because of push. */ }
}
