"use client";

import { useState } from "react";
import { Check, Code2, Copy, ExternalLink, GitBranch, Loader2, Terminal } from "lucide-react";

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
    { title: "Clone the project", value: `git clone ${prepared.repoUrl}` },
    { title: "Open the project folder", value: `cd ${prepared.repoName}` },
    { title: "Fetch your contributor branch", value: `git fetch origin ${prepared.branch}` },
    { title: "Switch to your branch", value: `git switch -c ${prepared.branch} --track origin/${prepared.branch}` },
    { title: "Launch VS Code", value: "code ." },
  ] : [];

  async function copy(value: string, key: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key); window.setTimeout(() => setCopied(""), 1600); }
    catch { setError("Clipboard access failed. Select and copy the command manually."); }
  }

  return <section className="pin-vscode-card" aria-label="VS Code contributor workspace">
    <div className="pin-vscode-heading">
      <div className="pin-vscode-icon"><Code2 size={25}/></div>
      <div className="pin-vscode-heading-copy"><span className="pin-vscode-eyebrow">YOUR DEVELOPMENT ENVIRONMENT</span><h3>Build in VS Code</h3><p>Your editor. Your extensions. Your terminal. Phoenix takes care of preparing your contribution branch.</p></div>
      <span className="pin-vscode-recommended">Recommended</span>
    </div>
    {!prepared ? <div className="pin-vscode-start">
      <div className="pin-vscode-benefits"><span><GitBranch size={15}/> Dedicated contributor branch</span><span><Terminal size={15}/> Copy-ready terminal commands</span></div>
      <button type="button" className="pin-primary pin-vscode-prepare" disabled={busy} onClick={() => void prepare()}>{busy ? <><Loader2 size={16} className="inline animate-spin"/> Preparing workspace…</> : <><Code2 size={17}/> Prepare my VS Code workspace</>}</button>
      <p className="pin-vscode-footnote">Phoenix checks your approved access and prepares the branch. Commands run locally only when you choose to copy and execute them.</p>
    </div> : <div className="pin-vscode-commands">
      <div className="pin-vscode-repo"><div><span>REPOSITORY</span><b>{prepared.repoName}</b></div><div><span>YOUR BRANCH</span><b><GitBranch size={13}/> {prepared.branch}</b></div><div><span>BASE BRANCH</span><b>{prepared.defaultBranch}</b></div></div>
      <div className="pin-vscode-command-list">{commands.map((item, index) => <div className="pin-vscode-command" key={item.title}><div className="pin-vscode-command-title"><span>{index + 1}. {item.title}</span><button type="button" onClick={() => void copy(item.value, String(index))}>{copied === String(index) ? <Check size={14}/> : <Copy size={14}/>} {copied === String(index) ? "Copied" : "Copy"}</button></div><code>{item.value}</code></div>)}</div>
      <div className="pin-vscode-actions"><button type="button" className="pin-primary" onClick={() => void copy(commands.map((c) => c.value).join("\n"), "all")}><Copy size={15}/>{copied === "all" ? "Copied all commands" : "Copy all commands"}</button><a href={prepared.repoUrl.replace(/\.git$/, "")} target="_blank" rel="noreferrer">View repository <ExternalLink size={13}/></a></div>
      <p className="pin-vscode-footnote"><Terminal size={14}/> Run commands in PowerShell, Terminal or Git Bash. The final command requires the VS Code <code>code</code> CLI on your PATH.</p>
      <button type="button" className="pin-vscode-refresh" onClick={() => setPrepared(null)}>Refresh workspace instructions</button>
    </div>}
    {error && <div className="pin-vscode-error" role="alert"><b>Workspace setup needs attention</b><span>{error}</span><small>Check that the project owner connected the correct GitHub account and has write access to this public repository. If the issue continues, share this exact message with the Phoenix team.</small></div>}
  </section>;
}
