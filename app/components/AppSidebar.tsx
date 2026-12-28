"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, Compass, Gamepad2, Info, MessageCircle, Plus, Search, Settings, Sparkles, Trophy, Zap } from "lucide-react";
import Brand from "./Brand";
import { Badge, useUnread } from "../messages/extras";
import { useAlerts } from "@/lib/use-alerts";
import { createClient } from "@/lib/supabase/client";

type Account = { id: string; githubName: string; username: string | null; full_name: string | null; avatar_url: string | null };

const links = [
  { href: "/", label: "Dashboard", Icon: Compass },
  { href: "/arcade", label: "Phoenix Arcade", Icon: Gamepad2 },
  { href: "/explore", label: "Explore", Icon: Search },
  { href: "/messages", label: "Messages", Icon: MessageCircle },
  { href: "/notifications", label: "Notifications", Icon: Bell },
  { href: "/search", label: "Search", Icon: Search },
  { href: "/updates", label: "All Updates", Icon: Sparkles },
  { href: "/leaderboard", label: "Leaderboard", Icon: Trophy },
  { href: "/stream", label: "Community", Icon: Zap },
  { href: "/about", label: "About PIN", Icon: Info },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const [account, setAccount] = useState<Account | null>(null);
  const unreadTotal = Object.values(useUnread(supabase, account?.id)).reduce((a, b) => a + b, 0);

  const alerts = useAlerts(account?.id);

  useEffect(() => {
    let alive = true;
    const load = async (id?: string, githubName?: string) => {
      if (!id) { if (alive) setAccount(null); return; }
      const { data } = await supabase.from("profiles").select("username, full_name, avatar_url").eq("id", id).maybeSingle();
      if (alive) setAccount({ id, githubName: githubName || "student", username: data?.username ?? null, full_name: data?.full_name ?? null, avatar_url: data?.avatar_url ?? null });
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Deferred: querying inside this callback can deadlock the auth lock.
      setTimeout(() => void load(session?.user.id, session?.user.user_metadata?.user_name), 0);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [supabase]);

  const name = account?.username || account?.githubName || "student";

  return (
    <aside className="bl-sidebar">
      <Brand />

      <div className="bl-nav-label">WORKSPACE</div>
      <nav className="bl-nav">
        {links.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={pathname === href ? "active" : undefined}>
            <Icon size={17} />{label}
            {href === "/messages" && <Badge n={unreadTotal} />}
            {href === "/notifications" && <Badge n={alerts} />}
          </Link>
        ))}
      </nav>

      <div className="bl-sidebar-divider" />
      <div className="bl-nav-label">CREATE</div>
      <Link href="/submit" className="bl-sidebar-submit">
        <span className="bl-submit-icon"><Plus size={17} /></span>
        <span className="bl-submit-copy"><b>Create a project</b><small>Share what you&apos;re building</small></span>
        <ArrowUpRight size={15} className="bl-submit-arrow" />
      </Link>

      <div className="bl-sidebar-bottom">
        {account ? (
          <Link href={`/profile/${encodeURIComponent(name)}`} className="bl-account">
            <span className="bl-account-avatar">
              {account.avatar_url ? <img src={account.avatar_url} alt="" /> : name.slice(0, 1).toUpperCase()}
            </span>
            <span><b>{account.full_name || account.username || "Your account"}</b><small>View profile</small></span>
            <ArrowUpRight size={14} />
          </Link>
        ) : (
          <Link href="/auth" className="bl-account bl-account-guest">
            <span className="bl-account-avatar">PIN</span>
            <span><b>Join Phoenix Innovation Hub</b><small>Sign in with GitHub</small></span>
            <ArrowUpRight size={14} />
          </Link>
        )}
      </div>
    </aside>
  );
}
