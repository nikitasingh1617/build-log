"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import AppSidebar from "./AppSidebar";
import { useTheme } from "@/lib/theme";

const KEY = "pin-dashboard-sidebar";
const MenuContext = createContext<{ expanded: boolean; toggle: () => void } | null>(null);
const isPhone = () => window.matchMedia("(max-width: 900px)").matches;

export function MenuButton() {
  const menu = useContext(MenuContext);
  if (!menu) return null;
  return (
    <button type="button" className="pin-menu-button" onClick={menu.toggle} aria-expanded={menu.expanded} aria-controls="pin-sidebar" aria-label={menu.expanded ? "Close sidebar" : "Open sidebar"}>
      <Menu size={20} />
    </button>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const theme = useTheme();
  const dashboard = pathname === "/";
  const framed = useSyncExternalStore(() => () => {}, () => window.self !== window.top, () => false);
  const phone = useSyncExternalStore(
    (update) => {
      const query = window.matchMedia("(max-width: 900px)");
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    },
    isPhone,
    () => false,
  );

  const [dashboardOpen, setDashboardOpen] = useState(true); // open until you close it
  const [pageOpen, setPageOpen] = useState(false);          // closed until you open it
  const [drawer, setDrawer] = useState(false);              // phones: always starts closed
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try { setDashboardOpen(localStorage.getItem(KEY) !== "closed"); } catch { /* storage unavailable */ }
    const frame = requestAnimationFrame(() => setReady(true)); // no slide animation on first paint
    return () => cancelAnimationFrame(frame);
  }, []);

  // Picks up a GitHub rename without signing in again. The server limits this to once a minute.
  useEffect(() => { void fetch("/api/github/sync", { method: "POST" }).catch(() => undefined); }, [pathname]);

  useEffect(() => { setPageOpen(false); setDrawer(false); }, [pathname]);

  const open = dashboard ? dashboardOpen : pageOpen;
  const toggle = () => {
    if (isPhone()) return setDrawer((value) => !value);
    if (!dashboard) return setPageOpen((value) => !value);
    const next = !dashboardOpen;
    setDashboardOpen(next);
    try { localStorage.setItem(KEY, next ? "open" : "closed"); } catch { /* storage unavailable */ }
  };

  if (framed) return <div className="pin-main-content">{children}</div>;

  return (
    <MenuContext.Provider value={{ expanded: phone ? drawer : open, toggle }}>
      <div className={`pin-shell${open ? " is-open" : ""}${drawer ? " is-drawer" : ""}${ready ? " is-ready" : ""}`}>
        <div id="pin-sidebar" className="pin-side bl-dashboard" data-theme={theme}>
          <AppSidebar />
        </div>
        <button type="button" className="pin-side-backdrop" aria-label="Close sidebar" onClick={() => setDrawer(false)} />
        <div className="pin-shell-body">
          {!dashboard && <div className="pin-shell-bar"><MenuButton /></div>}
          <div className="pin-main-content">{children}</div>
        </div>
      </div>
    </MenuContext.Provider>
  );
}
