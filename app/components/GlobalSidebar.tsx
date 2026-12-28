"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, Bell, Compass, Flame, Gamepad2, Github, Home, Menu, MessageCircle, Plus, Settings, Trophy, Users, X } from "lucide-react";

const links = [
  { href: "/", label: "Dashboard", Icon: Home },
  { href: "/explore", label: "Explore", Icon: Compass },
  { href: "/messages", label: "Messages", Icon: MessageCircle },
  { href: "/notifications", label: "Notifications", Icon: Bell },
  { href: "/activity", label: "Activity", Icon: Activity },
  { href: "/leaderboard", label: "Leaderboard", Icon: Trophy },
  { href: "/arcade", label: "Arcade", Icon: Gamepad2 },
  { href: "/updates", label: "Updates", Icon: Flame },
  { href: "/about", label: "About", Icon: Users },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export default function GlobalSidebar() {
  const pathname = usePathname();
  const dashboard = pathname === "/";
  const [open, setOpen] = useState(() => pathname === "/");
  useEffect(() => { setOpen(false); }, [pathname]);
  if (dashboard) return null;
  return <>
    <button className={`pin-sidebar-toggle${open ? " is-open" : ""}`} type="button" onClick={() => setOpen(v => !v)} aria-label={open ? "Close navigation sidebar" : "Open navigation sidebar"} aria-expanded={open}>
      {open ? <X size={20}/> : <Menu size={20}/>}<span>{open ? "Close menu" : "Menu"}</span>
    </button>
    <aside className={`pin-global-sidebar${open ? " is-open" : " is-closed"}`} aria-hidden={!open}>
      <Link href="/" className="pin-global-brand"><img src="/phoenix-mark.webp" alt=""/><span><strong>Phoenix</strong><b>Innovation Hub</b><small>BUILD · SHARE · GROW</small></span></Link>
      <p className="pin-global-label">WORKSPACE</p>
      <nav className="pin-global-nav" aria-label="Main navigation">{links.map(({href,label,Icon}) => <Link key={href} href={href} tabIndex={open ? 0 : -1} className={pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)) ? "active" : ""}><Icon size={18}/><span>{label}</span></Link>)}</nav>
      <p className="pin-global-create-label pin-global-label">CREATE</p>
      <Link href="/submit" tabIndex={open ? 0 : -1} className="pin-global-submit"><Plus size={17}/> Ship a project</Link>
      <div className="pin-global-bottom"><div className="pin-global-foot"><strong>Build something meaningful.</strong><br/>A community for the next generation of creators.</div></div>
    </aside>
    {open && <button className="pin-sidebar-backdrop" aria-label="Close navigation" onClick={() => setOpen(false)}/>}
  </>;
}
