"use client";

import { useState } from "react";
import { Check, Code2, Copy, ExternalLink, Loader2, Terminal } from "lucide-react";

type Prepared = { repoUrl: string; repoName: string; branch: string; defaultBranch: string };

export default function VsCodeClone({ projectId }: { projectId: string }) {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  async function prepare() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "prepare_vscode", projectId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not prepare your VS Code workspace.");
      setPrepared(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Workspace preparation failed."); }
    finally { setBusy(false); }
  }

  const commands = prepared ? [
    { title: "Clone the repository", value: `git clone ${prepared.repoUrl}` },
    { title: "Enter the project folder", value: `cd ${prepared.repoName}` },
    { title: "Fetch your Phoenix branch", value: `git fetch origin ${prepared.branch}` },
    { title: "Switch to your branch", value: `git switch -c ${prepared.branch} --track origin/${prepared.branch}` },
    { title: "Open in VS Code", value: "code ." },
  ] : [];

  async function copy(value: string, key: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key); window.setTimeout(() => setCopied(""), 1600); }
    catch { setError("Clipboard access failed. Select and copy the command manually."); }
  }

  return <div className="pin-vscode-card" style={{ margin: "18px 0", padding: 18, border: "1px solid var(--pin-border, #444)", borderRadius: 14, background: "var(--pin-panel, rgba(127,127,127,.06))" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Code2 size={22}/><div><h3 style={{ margin: 0 }}>Continue in VS Code</h3><p style={{ margin: "3px 0 0", opacity: .72, fontSize: 13 }}>Use your own editor, extensions and terminal. Phoenix prepares your contributor branch.</p></div></div>
    {!prepared ? <button type="button" className="pin-primary" disabled={busy} onClick={() => void prepare()} style={{ marginTop: 14 }}>{busy ? <><Loader2 size={15} className="inline animate-spin"/> Preparing workspace…</> : "Prepare my VS Code workspace"}</button> : <div style={{ marginTop: 16 }}>
      <div style={{ display: "grid", gap: 5, fontSize: 13, marginBottom: 14 }}><span><b>Repository:</b> {prepared.repoName}</span><span><b>Your branch:</b> <code>{prepared.branch}</code></span><span><b>Base branch:</b> <code>{prepared.defaultBranch}</code></span></div>
      <div style={{ display: "grid", gap: 12 }}>{commands.map((item, index) => <div key={item.title}><div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>{index + 1}. {item.title}</div><div style={{ display: "flex", alignItems: "center", gap: 8, padding: 10, borderRadius: 8, background: "rgba(127,127,127,.12)" }}><code style={{ fontSize: 12, overflowWrap: "anywhere", flex: 1 }}>{item.value}</code><button type="button" aria-label={`Copy ${item.title}`} onClick={() => void copy(item.value, String(index))} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>{copied === String(index) ? <Check size={15}/> : <Copy size={15}/>}<span style={{ fontSize: 11 }}>{copied === String(index) ? "Copied" : "Copy"}</span></button></div></div>)}</div>
      <button type="button" onClick={() => void copy(commands.map((c) => c.value).join("\n"), "all")} style={{ marginTop: 12, display: "inline-flex", alignItems: "center", gap: 6 }}><Copy size={14}/>{copied === "all" ? "All commands copied" : "Copy all commands"}</button>
      <a href={prepared.repoUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, marginLeft: 16, fontSize: 13 }}>Open GitHub repository <ExternalLink size={13}/></a>
      <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, opacity: .72, marginTop: 12 }}><Terminal size={14}/> Run these commands in PowerShell, Terminal or Git Bash. The final command opens VS Code if the <code>code</code> command is installed.</p>
      <button type="button" onClick={() => setPrepared(null)} style={{ fontSize: 12, textDecoration: "underline", marginTop: 4 }}>Refresh workspace instructions</button>
    </div>}
    {error && <p role="alert" style={{ color: "#f87171", fontSize: 13, marginTop: 10 }}>{error}</p>}
  </div>;
}
