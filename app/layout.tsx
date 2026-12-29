import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./theme.css";
import NotificationRuntime from "./components/NotificationRuntime";
import AppShell from "./components/AppShell";
import ServiceWorkerRegister from "./components/ServiceWorkerRegister";
import ConfirmProvider from "./components/ConfirmProvider";
import { GlobalPresenceProvider } from "./components/GlobalPresence";
import { GlobalCallsProvider } from "./components/GlobalCalls";

export const metadata: Metadata = {
  title: "Phoenix Innovation Hub — Phoenix Innovation Network",
  description: "A home for NIAT creators to build, showcase ideas, and spark what comes next.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.theme=localStorage.getItem("build-log-theme")==="light"?"light":"dark"}catch(e){}`}}/></head><body><ServiceWorkerRegister/><NotificationRuntime/><GlobalPresenceProvider><GlobalCallsProvider><ConfirmProvider><AppShell>{children}</AppShell></ConfirmProvider></GlobalCallsProvider></GlobalPresenceProvider></body></html>;
}
