"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Trophy, MessageCircle, Info, Settings, Plus } from "lucide-react";

export default function GlobalBrand() {
  const pathname = usePathname();
  const hasLocalBrand = pathname === "/" || pathname === "/explore" || pathname === "/submit" || pathname === "/auth" || pathname.startsWith("/project/");
  if (hasLocalBrand) return null;
  const links = [
    { href: "/explore", label: "Explore", icon: Compass },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
    { href: "/messages", label: "Messages", icon: MessageCircle },
    { href: "/about", label: "About", icon: Info },
    { href: "/settings", label: "Settings", icon: Settings },
  ];
  return <header className="pin-global-header">
    <Link href="/" className="pin-global-brand" aria-label="Phoenix Innovation Hub home">
      <img src="/phoenix-mark.webp" alt="Phoenix bird emblem" />
      <span><strong>PHOENIX</strong><small>INNOVATION HUB</small></span>
    </Link>
    <nav className="pin-global-nav" aria-label="Main navigation">
      {links.map(({href,label,icon:Icon})=><Link href={href} key={href} className={pathname===href?"active":""}><Icon size={15}/><span>{label}</span></Link>)}
      <Link href="/submit" className="pin-nav-cta"><Plus size={15}/><span>Submit</span></Link>
    </nav>
  </header>;
}
