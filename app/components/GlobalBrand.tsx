"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Compass, Search, MessageCircle, Trophy, Plus, Info, Settings, Sun, Moon, Home } from "lucide-react";

const links = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/explore", label: "Explore", icon: Search },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/about", label: "About PIN", icon: Info },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function GlobalBrand() {
  const pathname = usePathname();
  const [theme,setTheme] = useState("dark");
  useEffect(() => {
    const saved = localStorage.getItem("build-log-theme") || "dark";
    setTheme(saved);
    document.documentElement.dataset.theme = saved;
    const sync = (event: StorageEvent) => {
      if(event.key === "build-log-theme" && event.newValue) {
        setTheme(event.newValue);
        document.documentElement.dataset.theme = event.newValue;
      }
    };
    window.addEventListener("storage",sync);
    return () => window.removeEventListener("storage",sync);
  },[]);
  if (pathname === "/" || pathname.startsWith("/auth")) return null;
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("build-log-theme",next);
    document.documentElement.dataset.theme = next;
  }
  return <aside className="pin-global-sidebar">
    <Link href="/" className="pin-global-brand">
      <img src="/phoenix-mark.webp" alt="Phoenix Innovation Network phoenix emblem"/>
      <span><strong>Phoenix</strong><b>Innovation Hub</b><small>PART OF PIN NETWORK</small></span>
    </Link>
    <div className="pin-global-label">WORKSPACE</div>
    <nav className="pin-global-nav">{links.map(({href,label,icon:Icon})=>{
      const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
      return <Link key={href} href={href} className={active?"active":""}><Icon size={17}/>{label}</Link>;
    })}</nav>
    <div className="pin-global-label pin-global-create-label">CREATE</div>
    <Link href="/submit" className="pin-global-submit"><Plus size={17}/>Submit a project</Link>
    <div className="pin-global-bottom">
      <button type="button" onClick={toggle} className="pin-global-theme">{theme==="dark"?<Sun size={17}/>:<Moon size={17}/>}<span>{theme==="dark"?"Light appearance":"Dark appearance"}</span></button>
      <div className="pin-global-foot">Ideas into action.<br/><strong>Build what’s next.</strong></div>
    </div>
  </aside>;
}
