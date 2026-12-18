"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bell, MessagesSquare, Sparkles } from "lucide-react";
import { useTheme } from "@/lib/theme";
import Brand from "./Brand";

export default function GlobalBrand() {
  const pathname = usePathname();
  useTheme();
  const framed = useSyncExternalStore(() => () => {}, () => window.self !== window.top, () => false);
  if (pathname === "/" || framed) return null;
  return (
    <header className="pin-topbar">
      <Brand />
      <nav aria-label="Phoenix navigation" className="flex flex-wrap items-center gap-2">
        <Link href="/updates" className="pin-back"><Sparkles size={15} />Updates</Link>
        <Link href="/notifications" className="pin-back"><Bell size={15} />Notifications</Link>
        <Link href="/activity" className="pin-back"><Bell size={15} />Activity</Link>
        <Link href="/messages" className="pin-back"><MessagesSquare size={15} />Inbox</Link>
        <Link href="/" className="pin-back"><ArrowLeft size={16} />Home</Link>
      </nav>
    </header>
  );
}
