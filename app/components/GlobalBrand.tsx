"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bell, MessagesSquare } from "lucide-react";
import { useTheme } from "@/lib/theme";
import Brand from "./Brand";

export default function GlobalBrand() {
  const pathname = usePathname();
  useTheme(); // keeps theme changes from other tabs in sync
  const framed = useSyncExternalStore(() => () => {}, () => window.self !== window.top, () => false);
  if (pathname === "/" || framed) return null;
  return (
    <header className="pin-topbar">
      <Brand />
      <div className="flex flex-wrap items-center gap-2"><Link href="/activity" className="pin-back"><Bell size={15} />Activity</Link><Link href="/messages" className="pin-back"><MessagesSquare size={15} />Inbox</Link><Link href="/" className="pin-back"><ArrowLeft size={16} />Back to home</Link></div>
    </header>
  );
}
