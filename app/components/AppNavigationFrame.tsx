"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import PhoenixSidebar from "./PhoenixSidebar";
export default function AppNavigationFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  if (pathname === "/" || pathname.startsWith("/auth")) return <>{children}</>;
  return <div className={`pin-app-frame ${open ? "is-open" : "is-closed"}`}>
    {open && <PhoenixSidebar/>}
    <div className="pin-app-content"><button className="pin-sidebar-toggle" type="button" onClick={() => setOpen(v => !v)} aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open}>{open ? <X size={19}/> : <Menu size={19}/>}</button>{children}</div>
  </div>;
}
