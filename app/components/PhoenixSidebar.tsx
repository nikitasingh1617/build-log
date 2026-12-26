"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, Compass, Gamepad2, MessageCircle, Plus, Search, Settings, Sparkles, Trophy, Zap } from "lucide-react";
export default function PhoenixSidebar() {
  const pathname = usePathname();
  const links = [["/", "Dashboard", Compass], ["/arcade", "Phoenix Arcade", Gamepad2], ["/explore", "Explore", Search], ["/messages", "Messages", MessageCircle], ["/notifications", "Notifications", Bell], ["/updates", "All Updates", Sparkles], ["/leaderboard", "Leaderboard", Trophy], ["/activity", "Build stream", Zap], ["/about", "About PIN", Compass], ["/settings", "Settings", Settings]] as const;
  return <aside className="bl-sidebar pin-shared-sidebar">
    <Link href="/" className="bl-brand" aria-label="Phoenix Innovation Hub"><img src="/phoenix-logo.webp" alt="Phoenix"/><span>PHOENIX <b>INNOVATION HUB</b></span></Link>
    <div className="bl-nav-label">WORKSPACE</div>
    <nav className="bl-nav">{links.map(([href,label,Icon]) => <Link key={href} href={href} className={pathname === href || (href !== "/" && pathname.startsWith(href + "/")) ? "active" : ""}><Icon size={17}/>{label}</Link>)}</nav>
    <div className="bl-sidebar-divider"/><div className="bl-nav-label">CREATE</div>
    <Link href="/submit" className="bl-sidebar-submit"><span className="bl-submit-icon"><Plus size={17}/></span><span className="bl-submit-copy"><b>Create a project</b><small>Share what you&apos;re building</small></span><ArrowUpRight size={15} className="bl-submit-arrow"/></Link>
    <div className="bl-sidebar-bottom"><div className="bl-sidebar-note"><span><b>Build together</b><p>Explore projects and connect with builders.</p></span></div></div>
  </aside>;
}
