"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bell, MessagesSquare, Settings2, Sparkles, Activity } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import Brand from "./Brand";

export default function GlobalBrand() {
  const pathname = usePathname();
  const framed = useSyncExternalStore(() => () => {}, () => window.self !== window.top, () => false);
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setUnread(0); return; }
    const { count, error } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", user.id)
      .is("read_at", null)
      .is("dismissed_at", null);
    if (!error) setUnread(count || 0);
  }, []);

  useEffect(() => { void refreshUnread(); }, [refreshUnread, pathname]);
  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive || !data.user) return;
      channel = supabase.channel(`global-notification-count-${data.user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${data.user.id}` }, () => void refreshUnread())
        .subscribe();
    });
    return () => { alive = false; if (channel) void supabase.removeChannel(channel); };
  }, [refreshUnread]);

  if (framed) return null;
  const links = [
    { href: "/updates", label: "Updates", Icon: Sparkles },
    { href: "/notifications", label: "Notifications", Icon: Bell },
    { href: "/activity", label: "Activity", Icon: Activity },
    { href: "/messages", label: "Inbox", Icon: MessagesSquare },
    { href: "/settings/notifications", label: "Preferences", Icon: Settings2 },
  ];
  return (
    <header className="pin-topbar pin-global-topbar">
      <Link href="/" aria-label="Phoenix home"><Brand /></Link>
      <nav aria-label="Phoenix navigation" className="pin-global-nav">
        {links.map(({ href, label, Icon }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className="pin-back">
            <span className="pin-global-icon"><Icon size={15} />{label === "Notifications" && unread > 0 && <i>{unread > 99 ? "99+" : unread}</i>}</span>
            <span>{label}</span>
          </Link>
        ))}
        {pathname !== "/" && <Link href="/" className="pin-back"><ArrowLeft size={15}/>Home</Link>}
      </nav>
    </header>
  );
}
