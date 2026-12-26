"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X, Compass, Gamepad2, Search, MessageCircle, Bell, Sparkles, Trophy, Zap, Settings, Plus, Info, Activity } from "lucide-react";

const links = [
  ["Dashboard", "/", Compass],
  ["Phoenix Arcade", "/arcade", Gamepad2],
  ["Explore", "/explore", Search],
  ["Messages", "/messages", MessageCircle],
  ["Notifications", "/notifications", Bell],
  ["All Updates", "/updates", Sparkles],
  ["Activity", "/activity", Activity],
  ["Leaderboard", "/leaderboard", Trophy],
  ["About PIN", "/about", Info],
  ["Settings", "/settings", Settings],
] as const;

export default function NavigationFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // The dashboard owns its original sidebar and is deliberately excluded here.
  if (pathname === "/") return <div className="pin-main-content">{children}</div>;

  return (
    <div className={`pin-app-frame${open ? " is-sidebar-open" : ""}`}>
      <aside className="pin-global-sidebar" aria-hidden={!open}>
        <Link href="/" className="pin-global-brand" tabIndex={open ? 0 : -1}>
          <img src="/phoenix-mark.webp" alt="" />
          <span><strong>Phoenix</strong><b>Innovation Hub</b><small>PART OF PIN NETWORK</small></span>
        </Link>
        <div className="pin-global-label">WORKSPACE</div>
        <nav className="pin-global-nav" aria-label="Main navigation">
          {links.map(([label, href, Icon]) => (
            <Link key={href} href={href} tabIndex={open ? 0 : -1} className={pathname === href || (href !== "/" && pathname.startsWith(href + "/")) ? "active" : ""}>
              <Icon size={17} />{label}
            </Link>
          ))}
        </nav>
        <div className="pin-global-label pin-global-create-label">CREATE</div>
        <Link href="/submit" className="pin-global-submit" tabIndex={open ? 0 : -1}><Plus size={17} />Ship a project</Link>
      </aside>
      <button
        type="button"
        className="pin-sidebar-toggle"
        onClick={() => setOpen(value => !value)}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
      >
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      <main className="pin-main-content">{children}</main>
      {open && <button className="pin-sidebar-backdrop" aria-label="Close navigation menu" onClick={() => setOpen(false)} />}
    </div>
  );
}
