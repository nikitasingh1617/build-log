import type { Metadata } from "next";
import "./globals.css";
import GlobalBrand from "./components/GlobalBrand";

export const metadata: Metadata = {
  title: "Phoenix Innovation Hub — Phoenix Innovation Network",
  description: "A home for NIAT creators to build, showcase ideas, and spark what comes next.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <GlobalBrand />
      </body>
    </html>
  );
}
