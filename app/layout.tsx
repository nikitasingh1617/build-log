import type { Metadata } from "next";
import "./globals.css";
import "./theme.css";
import NotificationRuntime from "./components/NotificationRuntime";
import GlobalBrand from "./components/GlobalBrand";
import ServiceWorkerRegister from "./components/ServiceWorkerRegister";
import AppNavigationFrame from "./components/AppNavigationFrame";

export const metadata: Metadata = {
  title: "Phoenix Innovation Hub — Phoenix Innovation Network",
  description: "A home for NIAT creators to build, showcase ideas, and spark what comes next.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.theme=localStorage.getItem("build-log-theme")==="light"?"light":"dark"}catch(e){}`}}/></head><body><ServiceWorkerRegister/><NotificationRuntime/><GlobalBrand/><AppNavigationFrame><div className="pin-main-content">{children}</div></AppNavigationFrame></body></html>;
}
