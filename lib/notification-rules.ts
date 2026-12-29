// Shared by the in-app runtime (browser) and the push sender (server).
export const categoryFor = (eventType: string) => {\n  if (eventType === "call_incoming" || eventType.startsWith("call_")) return "calls";
  if (eventType.includes("collab") || eventType.startsWith("task_") || eventType.startsWith("post_")) return "collaboration";
  if (eventType.includes("change") || eventType.includes("contribution") || eventType.includes("pull")) return "contributions";
  if (eventType.includes("message")) return "messages";
  if (eventType.includes("announcement")) return "announcements";
  if (eventType === "project_created" || eventType === "project_published") return "project_published";
  if (eventType.includes("project") || eventType.includes("update")) return "project_updated";
  return "announcements";
};

export function isQuietNow(start: string | null, end: string | null, timeZone?: string | null) {
  if (!start || !end) return false;
  const toMinutes = (v: string) => {
    const [h, m] = v.split(":").map(Number);
    return h * 60 + m;
  };
  let now: string;
  try {
    now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timeZone || undefined }).format(new Date());
  } catch {
    now = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  }
  const current = toMinutes(now), a = toMinutes(start), b = toMinutes(end);
  return a <= b ? current >= a && current < b : current >= a || current < b;
}
