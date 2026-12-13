"use client";
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const KEY = "build-log-theme";

export function applyTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new CustomEvent("pin-theme-change", { detail: theme }));
}

function subscribe(update: () => void) {
  const sync = (e: StorageEvent) => {
    if (e.key === KEY) applyTheme(e.newValue === "light" ? "light" : "dark");
  };
  window.addEventListener("pin-theme-change", update);
  window.addEventListener("storage", sync);
  return () => {
    window.removeEventListener("pin-theme-change", update);
    window.removeEventListener("storage", sync);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => (localStorage.getItem(KEY) === "light" ? "light" : "dark"), () => "dark");
}
