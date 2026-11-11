import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Build Log — NIAT builders, shipping in public",
  description: "Discover projects, share what you build, and get recognized at NIAT."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
