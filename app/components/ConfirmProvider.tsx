"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type ConfirmOptions = { title?: string; confirmLabel?: string; destructive?: boolean };
type DialogRequest = { message: string; options: ConfirmOptions; resolve: (value: boolean) => void };
type ConfirmContextValue = { confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>; notify: (message: string, tone?: "success" | "error" | "info") => void };
const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function useConfirm() {
  const value = useContext(ConfirmContext);
  if (!value) throw new Error("useConfirm must be used inside ConfirmProvider");
  return value;
}

export default function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" | "info" } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirm = useCallback((message: string, options: ConfirmOptions = {}) => new Promise<boolean>((resolve) => {
    setDialog({ message, options, resolve });
  }), []);
  const notify = useCallback((message: string, tone: "success" | "error" | "info" = "info") => {
    setToast({ message, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);
  const finish = (result: boolean) => { dialog?.resolve(result); setDialog(null); };
  useEffect(() => {
    if (!dialog) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") finish(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  return <ConfirmContext.Provider value={{ confirm, notify }}>
    {children}
    {dialog && <div className="phoenix-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) finish(false); }}>
      <section className="phoenix-dialog" role="alertdialog" aria-modal="true" aria-labelledby="phoenix-dialog-title" aria-describedby="phoenix-dialog-message">
        <div className="phoenix-dialog-mark">!</div>
        <div className="phoenix-dialog-copy">
          <h2 id="phoenix-dialog-title">{dialog.options.title || "Are you sure?"}</h2>
          <p id="phoenix-dialog-message">{dialog.message}</p>
        </div>
        <div className="phoenix-dialog-actions">
          <button type="button" className="phoenix-dialog-cancel" onClick={() => finish(false)}>Cancel</button>
          <button type="button" autoFocus className={dialog.options.destructive ? "phoenix-dialog-confirm danger" : "phoenix-dialog-confirm"} onClick={() => finish(true)}>{dialog.options.confirmLabel || "Confirm"}</button>
        </div>
      </section>
    </div>}
    {toast && <div className={`phoenix-toast ${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"}>{toast.message}<button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}>×</button></div>}
  </ConfirmContext.Provider>;
}
