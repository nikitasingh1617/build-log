"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight, Check, ExternalLink, Github, Laptop, Loader2, LockKeyhole, Rocket, ShieldCheck, Zap } from "lucide-react";

type Prepared = { repoUrl: string; upstreamUrl: string; repoName: string; branch: string; targetBranch: string; forkOwner: string; helperUrl: string; displayName: string };

export default function VsCodeClone({ projectId }: { projectId: string }) {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function prepare() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "prepare_contributor_workspace", projectId }) });
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await response.json().catch(() => null)
        : null;
      if (!response.ok) {
        const message = data && typeof data.error === "string"
          ? data.error
          : `Phoenix returned an unexpected response (${response.status}). Please refresh and try again.`;
        throw new Error(message);
      }
      if (!data || typeof data.helperUrl !== "string") {
        throw new Error("Phoenix returned an incomplete workspace response. Please refresh and try again.");
      }
      setPrepared(data as Prepared);
    } catch (e) { setError(e instanceof Error ? e.message : "Workspace preparation failed."); }
    finally { setBusy(false); }
  }

  const steps = useMemo(() => [
    { n: "01", title: "Your personal fork", detail: `${prepared?.forkOwner}/${prepared?.repoName}` },
    { n: "02", title: "Contribution branch", detail: prepared?.branch || "" },
    { n: "03", title: "Project target", detail: `upstream / ${prepared?.targetBranch}` },
  ], [prepared]);

  return <section className="phoenix-dev-suite" aria-label="Phoenix developer workspace">
    <div className="phoenix-dev-hero">
      <div className="phoenix-dev-orbit phoenix-dev-orbit-one"/><div className="phoenix-dev-orbit phoenix-dev-orbit-two"/>
      <div className="phoenix-dev-topline"><span className="phoenix-dev-brand"><span className="phoenix-dev-mark">P</span> PHOENIX <i>DEVELOPER STUDIO</i></span><span className="phoenix-dev-secure"><ShieldCheck size={13}/> SECURE WORKFLOW</span></div>
      <div className="phoenix-dev-hero-grid">
        <div className="phoenix-dev-copy"><div className="phoenix-dev-kicker"><Zap size={13}/> YOUR NEXT BUILD STARTS HERE</div><h2>Code without<br/><em>the setup hassle.</em></h2><p>Your own GitHub fork. Your own VS Code. Phoenix prepares the workspace, then your Local Helper configures Git and opens the project on your computer.</p>
          <div className="phoenix-dev-hero-actions"><button className="phoenix-launch-btn" type="button" disabled={busy} onClick={() => void prepare()}>{busy ? <><Loader2 className="spin" size={17}/> Preparing your workspace</> : <><Rocket size={17}/> Prepare my VS Code <ArrowUpRight size={16}/></>}</button><span className="phoenix-dev-caption"><LockKeyhole size={12}/> Your GitHub identity. Your credentials. Your machine.</span></div>
        </div>
        <div className="phoenix-dev-terminal" aria-label="Automatic local workspace setup"><div className="phoenix-terminal-bar"><span/><span/><span/><b>phoenix · local helper</b><i>WINDOWS</i></div><div className="phoenix-terminal-body"><div><small>01 / PHOENIX</small><p><Check/> Your fork and branch are prepared</p></div><div><small>02 / LOCAL HELPER</small><p><Github/> Clone fork and configure upstream</p></div><div><small>03 / VS CODE</small><p><Laptop/> Open your workspace automatically</p></div><div className="phoenix-terminal-prompt"><span>›</span> ready when you are<span className="phoenix-cursor">▌</span></div></div></div>
      </div>
      <div className="phoenix-dev-rail"><span><i/> GitHub-backed</span><span><i/> Fork-first collaboration</span><span><i/> Runs on your computer</span></div>
    </div>
    {error && <div className="phoenix-dev-error" role="alert" aria-live="assertive"><span className="phoenix-dev-error-icon"><AlertCircle size={18}/></span><div className="phoenix-dev-error-copy"><b>We couldn&apos;t prepare your workspace</b><span>{error}</span>{error.includes("Connect your own GitHub") && <a href={`/auth/login?next=${encodeURIComponent(`/project/${projectId}`)}`}>Connect GitHub <ArrowUpRight size={13}/></a>}</div><button type="button" className="phoenix-dev-error-retry" onClick={() => void prepare()} disabled={busy}>{busy ? <Loader2 size={14} className="spin"/> : "Try again"}</button></div>}
    {prepared && <div className="phoenix-workspace-ready">
      <div className="phoenix-ready-heading"><span className="phoenix-ready-icon"><Check size={20}/></span><div><small>WORKSPACE PREPARED</small><h3>You&apos;re cleared to build.</h3><p>Your fork and contribution branch are ready. Now let the Phoenix Local Helper finish setup on this Windows computer.</p></div></div>
      <div className="phoenix-workspace-facts">{steps.map(s=><div key={s.n}><small>{s.n}</small><span>{s.title}</span><b>{s.detail}</b></div>)}</div>
      <a className="phoenix-helper-launch" href={prepared.helperUrl}><Rocket size={18}/> Open Phoenix Local Helper <ArrowUpRight size={16}/></a>
      <p className="phoenix-helper-note"><ShieldCheck size={14}/> A CMD window will ask for confirmation, clone your fork, add the original project as upstream, fetch its target branch, check out your contribution branch, and launch VS Code. Your Git credentials stay with Git Credential Manager.</p>
      <div className="phoenix-helper-install"><div><b>First time using Phoenix on this PC?</b><span>Install the helper once. After that, this button opens it automatically.</span></div><a href="/downloads/PhoenixLocalHelper-Windows.zip" download>Download Windows helper <ExternalLink size={13}/></a></div>
      <a className="phoenix-repo-link" href={prepared.repoUrl.replace(/\.git$/, "")} target="_blank" rel="noreferrer">Open your fork on GitHub <ExternalLink size={13}/></a>
    </div>}
  </section>;
}
