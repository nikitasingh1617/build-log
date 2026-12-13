"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function GlobalBrand() {
  const pathname = usePathname();
  // These pages already render the official mark in their own left-aligned header/sidebar.
  const hasLocalBrand = pathname === "/" || pathname === "/explore" || pathname === "/submit" || pathname === "/auth" || pathname.startsWith("/project/");
  if (hasLocalBrand) return null;

  return (
    <Link href="/" className="pin-global-brand" aria-label="Phoenix Innovation Hub home">
      <img src="/phoenix-mark.webp" alt="Phoenix bird emblem" />
      <span><strong>PHOENIX</strong><small>INNOVATION HUB</small></span>
    </Link>
  );
}
