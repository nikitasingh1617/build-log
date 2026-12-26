"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight, Check, Copy, ExternalLink, Github, Laptop, Loader2, LockKeyhole, Rocket, ShieldCheck, Terminal, Zap } from "lucide-react";

type Prepared = { repoUrl: string; upstreamUrl: string; repoName: string; branch: string; targetBranch: string; forkOwner: string; displayName: string };
const gitGuides = [
  { group: "Inspect", title: "Check your changes", command: "git status", detail: "See your current branch and which files have changed." },
  { group: "Inspect", title: "Review the diff", command: "git diff --stat", detail: "Get a quick summary of your edits before staging." },
  { group: "Save", title: "Stage your changes", command: "git add .", detail: "Prepare changed files for your next commit. Review git status first." },
  { group: "Save", title: "Commit your work", command: 'git commit -m "Describe your changes"', detail: "Create a local checkpoint with a meaningful message." },
  { group: "Publish", title: "Push your branch", command: "git push -u origin HEAD", detail: "Publish your branch to your personal fork—not the owner's repository." },
  { group: "Sync", title: "Fetch project updates", command: "git fetch upstream", detail: "Download the latest project branches without changing your files." },
  { group: "Sync", title: "Update from target", command: "git merge upstream/main", detail: "Merge the target branch into your current branch. Confirm the target branch name first." },
];

export default function VsCodeClone({ projectId }: { projectId: string }) {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [tab, setTab] = useState("Inspect");
  const [title, setTitle] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [sending, setSending] = useState(false);

  async function submitWork() {
    setSending(true); setSubmitted("");
    try {
      const response = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "request_merge", source: "fork", projectId, title }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not submit your work.");
      setSubmitted("Sent to the project owner for review."); setTitle("");
    } catch (e) { setSubmitted(e instanceof Error ? e.message : "Could not submit your work."); }
    finally { setSending(false); }
  }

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
      if (!data || typeof data.repoUrl !== "string") {
        throw new Error("Phoenix returned an incomplete workspace response. Please refresh and try again.");
      }
      setPrepared(data as Prepared);
    } catch (e) { setError(e instanceof Error ? e.message : "Workspace preparation failed."); }
    finally { setBusy(false); }
  }
  async function copy(value: string, key: string) {
    try { await navigator.clipboard.writeText(value); setCopied(key); window.setTimeout(() => setCopied(""), 1800); }
    catch { setError("Clipboard access failed. You can select and copy the command."); }
  }
  const steps = useMemo(() => [
    { n: "01", title: "Your personal fork", detail: `${prepared?.forkOwner}/${prepared?.repoName}` },
    { n: "02", title: "Contribution branch", detail: prepared?.branch || "" },
    { n: "03", title: "Project target", detail: `${prepared?.forkOwner === "" ? "" : "upstream"} / ${prepared?.targetBranch}` },
  ], [prepared]);
  return <section className="phoenix-dev-suite" aria-label="Phoenix developer workspace">
    <div className="phoenix-dev-hero">
      <div className="phoenix-dev-orbit phoenix-dev-orbit-one"/><div className="phoenix-dev-orbit phoenix-dev-orbit-two"/>
      <div className="phoenix-dev-topline"><span className="phoenix-dev-brand"><span className="phoenix-dev-mark">P</span> PHOENIX <i>DEVELOPER STUDIO</i></span><span className="phoenix-dev-secure"><ShieldCheck size={13}/> SECURE WORKFLOW</span></div>
      <div className="phoenix-dev-hero-grid">
        <div className="phoenix-dev-copy"><div className="phoenix-dev-kicker"><Zap size={13}/> YOUR NEXT BUILD STARTS HERE</div><h2>Code without<br/><em>the setup hassle.</em></h2><p>Your own GitHub fork. Your own VS Code. Prepare it here, clone it, and you&apos;re free to build.</p>
          <div className="phoenix-dev-hero-actions"><button className="phoenix-launch-btn" type="button" disabled={busy} onClick={() => void prepare()}>{busy ? <><Loader2 className="spin" size={17}/> Preparing your workspace</> : <><Rocket size={17}/> Prepare my VS Code <ArrowUpRight size={16}/></>}</button><span className="phoenix-dev-caption"><LockKeyhole size={12}/> Your GitHub identity. Your credentials. Your machine.</span></div>
        </div>
        <div className="phoenix-dev-terminal" aria-label="Workspace setup preview"><div className="phoenix-terminal-bar"><span/><span/><span/><b>phoenix · workspace</b><i>LOCAL</i></div><div className="phoenix-terminal-body"><div><small>01 / AUTHENTICATION</small><p><Check/> Contributor identity verified</p></div><div><small>02 / REPOSITORY</small><p><Github/> Personal fork prepared</p></div><div><small>03 / ENVIRONMENT</small><p><Laptop/> VS Code Desktop ready</p></div><div className="phoenix-terminal-prompt"><span>›</span> ready when you are<span className="phoenix-cursor">▌</span></div></div></div>
      </div>
      <div className="phoenix-dev-rail"><span><i/> GitHub-backed</span><span><i/> Fork-first collaboration</span><span><i/> No cloud IDE required</span></div>
    </div>
    {error && <div className="phoenix-dev-error" role="alert" aria-live="assertive"><span className="phoenix-dev-error-icon"><AlertCircle size={18}/></span><div className="phoenix-dev-error-copy"><b>We couldn&apos;t prepare your workspace</b><span>{error}</span>{error.includes("Connect your own GitHub") && <a href={`/auth/login?next=${encodeURIComponent(`/project/${projectId}`)}`}>Connect GitHub <ArrowUpRight size={13}/></a>}</div><button type="button" className="phoenix-dev-error-retry" onClick={() => void prepare()} disabled={busy}>{busy ? <Loader2 size={14} className="spin"/> : "Try again"}</button></div>}
    {prepared && <div className="phoenix-workspace-ready"><div className="phoenix-ready-heading"><span className="phoenix-ready-icon"><Check size={20}/></span><div><small>WORKSPACE PREPARED</small><h3>You&apos;re cleared to build.</h3><p>We prepared your fork and branch. Clone it to start working.</p></div></div>
      <div className="phoenix-workspace-facts">{steps.map(s=><div key={s.n}><small>{s.n}</small><span>{s.title}</span><b>{s.detail}</b></div>)}</div>
      <a className="phoenix-helper-launch" href={`vscode://vscode.git/clone?url=${encodeURIComponent(prepared.repoUrl)}`}><Rocket size={17}/> Clone in VS Code <ArrowUpRight size={16}/></a>
      <p className="phoenix-helper-note"><ShieldCheck size={13}/> You need Git and VS Code installed. After cloning, run these in the VS Code terminal, inside the project folder.</p>
      <div className="phoenix-git-list">{[
        { title: "Switch to your branch", command: `git checkout ${prepared.branch}` },
        { title: "Link the original project", command: `git remote add upstream ${prepared.upstreamUrl}` },
      ].map((step) => <article className="phoenix-git-item" key={step.title}><div className="phoenix-git-item-head"><span className="phoenix-git-description"><b>{step.title}</b></span></div><div className="phoenix-git-code"><code>{step.command}</code><button type="button" aria-label={`Copy ${step.title} command`} onClick={()=>void copy(step.command,step.title)}>{copied===step.title?<Check size={14}/>:<Copy size={14}/>} <span>{copied===step.title?"Copied":"Copy"}</span></button></div></article>)}</div>
      <div className="phoenix-fallback"><span>Prefer the terminal?</span><code>git clone {prepared.repoUrl}</code></div>
      <a className="phoenix-repo-link" href={prepared.repoUrl.replace(/\.git$/, "")} target="_blank" rel="noreferrer">Open your fork on GitHub <ExternalLink size={13}/></a>
    </div>}
    <div className="pin-panel pin-form" aria-label="Submit your contribution for review">
      <b>Ready to contribute? Submit your work</b>
      <p>Commit and push your changes to your personal GitHub fork first. Then add a short title here. Phoenix will open a GitHub pull request so the project owner can review and merge your contribution.</p>
      <input aria-label="Title of your contribution" maxLength={120} placeholder="Briefly describe your contribution" value={title} onChange={(e) => setTitle(e.target.value)} />
      <button type="button" className="pin-primary" disabled={sending || !title.trim()} onClick={() => void submitWork()}>{sending ? "Creating pull request…" : "Create pull request"}</button>
      {submitted && <p role="status">{submitted}</p>}
    </div>
    <div className="phoenix-git-assistant">
      <div className="phoenix-git-head"><div><div className="phoenix-dev-kicker"><Terminal size={13}/> YOUR SIDEKICK</div><h3>Git, made less intimidating.</h3><p>Useful commands, explained in plain English. Copy only what you need.</p></div><span className="phoenix-git-badge"><SparkleIcon/> GIT ASSISTANT</span></div>
      <div className="phoenix-git-tabs" role="tablist" aria-label="Git command categories">{["Inspect","Save","Publish","Sync"].map(t=><button key={t} type="button" role="tab" aria-selected={tab===t} className={tab===t?"active":""} onClick={()=>setTab(t)}>{t}</button>)}</div>
      <div className="phoenix-git-list">{gitGuides.filter(g=>g.group===tab).map((g,index)=><article className="phoenix-git-item" key={g.title}><div className="phoenix-git-item-head"><span className="phoenix-git-step">{String(index+1).padStart(2,"0")}</span><span className="phoenix-git-description"><b>{g.title}</b><small>{g.detail}</small></span></div><div className="phoenix-git-code"><code>{g.command}</code><button type="button" aria-label={`Copy ${g.title} command`} onClick={()=>void copy(g.command,g.title)}>{copied===g.title?<Check size={14}/>:<Copy size={14}/>} <span>{copied===g.title?"Copied":"Copy"}</span></button></div></article>)}</div>
      <div className="phoenix-git-footer"><ShieldCheck size={14}/> Commands run on your computer. Review them before execution. <span>GitHub remains the source of truth.</span></div>
    </div>
  </section>;
}
function SparkleIcon(){ return <Zap size={13}/>; }
