"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTheme } from "@/lib/theme";
import Brand from "./Brand";

export default function GlobalBrand() {
  const pathname = usePathname();
  useTheme(); // keeps theme changes from other tabs in sync
  if (pathname === "/") return null;
  return (
    <header className="pin-topbar">
      <Brand />
      <Link href="/" className="pin-back"><ArrowLeft size={16} />Back to home</Link>
    </header>
  );
}
