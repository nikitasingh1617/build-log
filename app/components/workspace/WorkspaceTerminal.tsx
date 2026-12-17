"use client";

import { useEffect, useRef, useState } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

type Session = { websocketUrl: string; ticket: string; expiresAt: string };

/**
 * xterm.js frontend for the isolated terminal gateway. The gateway issues a
 * one-use, short-lived ticket; no GitHub or service credential reaches the browser.
 */
export default function WorkspaceTerminal({ projectId }: { projectId: string }) {
  const host = useRef<HTMLDivElement>(null);
  const socket = useRef<WebSocket | null>(null);
  const resizeHandler = useRef<(() => void) | null>(null);
  const [state, setState] = useState("Starting secure terminal…");

  useEffect(() => {
    const hostElement = host.current;
    if (!hostElement) return;
    const terminal = new XTerm({
      cursorBlink: true,
      convertEol: true,
      fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", monospace',
      fontSize: 13,
      theme: { background: "#0b0d0f", foreground: "#e5e7eb", cursor: "#d6aa56", selectionBackground: "#4b5563" },
      scrollback: 5000,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(hostElement);

    let disposed = false;
    let inputSubscription: { dispose: () => void } | undefined;
    const connect = async () => {
      try {
        const response = await fetch("/api/workspace/terminal/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "The isolated terminal service is unavailable.");
        const session = payload as Session;
        if (!session.websocketUrl || !session.ticket) throw new Error("Terminal service returned an invalid session.");
        if (disposed) return;
        const ws = new WebSocket(session.websocketUrl, ["phoenix-terminal", session.ticket]);
        socket.current = ws;
        ws.onopen = () => {
          if (disposed) return;
          setState("Connected · isolated workspace");
          fit.fit();
          ws.send(JSON.stringify({ type: "resize", cols: terminal.cols, rows: terminal.rows }));
        };
        ws.onmessage = (event) => {
          if (typeof event.data === "string") {
            try {
              const packet = JSON.parse(event.data) as { type?: string; data?: string; message?: string; path?: string; action?: string };
              if (packet.type === "output" && typeof packet.data === "string") terminal.write(packet.data);
              else if (packet.type === "workspace:changed" && packet.path) window.dispatchEvent(new CustomEvent("pin-workspace-changed", { detail: { path: packet.path, action: packet.action || "modified" } }));
              else if (packet.type === "error") terminal.writeln(`\r\n\x1b[31m${packet.message || "Terminal error"}\x1b[0m`);
            } catch { terminal.write(event.data); }
          }
        };
        ws.onerror = () => setState("Terminal connection error");
        ws.onclose = () => { if (!disposed) setState("Terminal disconnected · reopen the workspace to reconnect"); };
        inputSubscription = terminal.onData((data) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "input", data }));
        });
        const resize = () => {
          fit.fit();
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "resize", cols: terminal.cols, rows: terminal.rows }));
        };
        resizeHandler.current = resize;
        window.addEventListener("resize", resize);
        terminal.onResize(({ cols, rows }) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "resize", cols, rows }));
        });
        return () => window.removeEventListener("resize", resize);
      } catch (error) {
        if (!disposed) {
          const message = error instanceof Error ? error.message : "Could not start terminal.";
          setState(message);
          terminal.writeln(`\x1b[33m${message}\x1b[0m`);
          terminal.writeln("\x1b[90mConfigure the isolated terminal gateway; the web server does not execute shell commands.\x1b[0m");
        }
      }
    };
    void connect();
    const observer = new ResizeObserver(() => { try { fit.fit(); } catch { /* not laid out yet */ } });
    observer.observe(hostElement);
    return () => {
      disposed = true;
      inputSubscription?.dispose();
      if (resizeHandler.current) window.removeEventListener("resize", resizeHandler.current);
      resizeHandler.current = null;
      observer.disconnect();
      socket.current?.close(1000, "workspace closed");
      terminal.dispose();
    };
  }, [projectId]);

  return <div className="pin-real-terminal"><div className="pin-real-terminal-status">{state}</div><div ref={host} className="pin-xterm-host" aria-label="Isolated project terminal" /></div>;
}
