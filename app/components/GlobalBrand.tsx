"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export default function GlobalBrand() {
  const pathname = usePathname();
  const framed = useSyncExternalStore(() => () => {}, () => window.self !== window.top, () => false);
  if (pathname === "/" || framed) return null;
  return (
    <Link href="/" className="pin-home-return" aria-label="Back to Phoenix home">
      <ArrowLeft size={15} />
      <span>Back to Home</span>
    </Link>
  );
}
