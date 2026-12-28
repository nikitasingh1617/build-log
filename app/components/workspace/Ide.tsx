"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, FilePlus, FileText, Folder, FolderOpen, FolderPlus, GitBranch, Maximize2, Minimize2, RefreshCw, Save, Search, SquareTerminal, Trash2, X } from "lucide-react";
import CodeEditor, { languageFor } from "./CodeEditor";
import WorkspaceTerminal from "./WorkspaceTerminal";
import { useConfirm } from "@/app/components/ConfirmProvider";

type Item = { name: string; path: string; type: "file" | "dir" };
type OpenFile = { path: string; content: string; original: string; isNew?: boolean; isDeleted?: boolean };
type Status = { path: string; kind: "added" | "modified" | "deleted"; staged: boolean };
const call = async (body: Record<string, unknown>) => {
  const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Workspace request failed.");
  return data;
};
const diffText = (before: string, after: string) => {
  const a = before.split("\n"), b = after.split("\n"), out = [`--- original`, `+++ working copy`];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) { if (a[i] === b[i]) continue; if (a[i] !== undefined) out.push(`-${a[i]}`); if (b[i] !== undefined) out.push(`+${b[i]}`); }
  return out.join("\n");
};

export default function Ide({ projectId }: { projectId: string }) {
  const { confirm } = useConfirm();
  const [items, setItems] = useState<Item[]>([]);
  const [dirItems, setDirItems] = useState<Record<string, Item[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<OpenFile[]>([]);
  const [active, setActive] = useState("");
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [view, setView] = useState<"explorer" | "source">("explorer");
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [terminalHeight, setTerminalHeight] = useState(250);
  const [sideWidth, setSideWidth] = useState(250);
  const [fullscreen, setFullscreen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [branchAhead, setBranchAhead] = useState(0);
  const [mergeTitle, setMergeTitle] = useState("");
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeSubmitted, setMergeSubmitted] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [diffPath, setDiffPath] = useState("");
  const current = tabs.find((t) => t.path === active);

  const loadTree = useCallback(async () => {
    const result = await call({ action: "tree", projectId, path: "" });
    setItems(result.items || []);
    setDirItems({ "": result.items || [] });
  }, [projectId]);
  const loadDir = async (path: string) => {
    const result = await call({ action: "tree", projectId, path });
    setDirItems((old) => ({ ...old, [path]: result.items || [] }));
  };
  const refreshBranchStatus = useCallback(async () => {
    try {
      const result = await call({ action: "diff", projectId });
      setBranchAhead(Number(result.ahead) || 0);
    } catch {
      // A temporary status lookup failure should not prevent file editing.
    }
  }, [projectId]);
  useEffect(() => { void loadTree().catch((e) => setNotice(e.message)); }, [loadTree]);
  useEffect(() => { void refreshBranchStatus(); }, [refreshBranchStatus]);
  useEffect(() => {
    const onWorkspaceChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ path?: string; action?: string }>).detail;
      if (!detail?.path) return;
      void loadTree().catch(() => undefined);
      if (detail.action === "deleted") {
        setTabs((old) => old.filter((tab) => tab.path !== detail.path));
        setStatuses((old) => [...old.filter((s) => s.path !== detail.path), { path: detail.path!, kind: "deleted", staged: false }]);
        return;
      }
      void call({ action: "read", projectId, path: detail.path }).then((result) => {
        setTabs((old) => old.map((tab) => tab.path === detail.path ? { ...tab, content: result.content } : tab));
      }).catch(() => undefined);
    };
    window.addEventListener("pin-workspace-changed", onWorkspaceChanged);
    return () => window.removeEventListener("pin-workspace-changed", onWorkspaceChanged);
  }, [projectId, loadTree]);
  useEffect(() => {
    const dirty = tabs.filter((t) => !t.isDeleted && (t.content !== t.original || t.isNew));
    const deleted = statuses.filter((s) => s.kind === "deleted");
    const next: Status[] = [
      ...dirty.map((t) => ({ path: t.path, kind: t.isNew ? "added" as const : "modified" as const, staged: statuses.find((s) => s.path === t.path)?.staged || false })),
      ...deleted,
    ];
    setStatuses((old) => {
      const staged = new Map(old.map((s) => [s.path, s.staged]));
      return next.map((s) => ({ ...s, staged: staged.get(s.path) || false }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  const openFile = async (path: string) => {
    const existing = tabs.find((t) => t.path === path);
    if (existing) { setActive(path); return; }
    setBusy(true);
    try { const result = await call({ action: "file", projectId, path }); setTabs((old) => [...old, { path, content: result.content, original: result.content }]); setActive(path); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Could not open file."); }
    finally { setBusy(false); }
  };
  const updateCurrent = (content: string) => setTabs((old) => old.map((t) => t.path === active ? { ...t, content } : t));
  const closeTab = async (path: string) => { const tab = tabs.find((t) => t.path === path); if (tab && (tab.content !== tab.original || tab.isNew) && !(await confirm(`Discard unsaved changes to ${path}?`, { title: "Discard changes", confirmLabel: "Discard changes", destructive: true }))) return; const rest = tabs.filter((t) => t.path !== path); setTabs(rest); if (active === path) setActive(rest.at(-1)?.path || ""); };
  const createFile = () => { const path = [newPath.trim().replace(/^\/+/, "")].filter(Boolean).join(""); if (!path || path.split("/").some((p) => !p || p === ".." || p.toLowerCase() === ".git" || p.toLowerCase() === ".github")) return setNotice("Enter a safe repository-relative file path."); if (tabs.some((t) => t.path === path)) return setActive(path); setTabs((old) => [...old, { path, content: "", original: "", isNew: true }]); setActive(path); setNewPath(""); };
  const createFolder = () => { const p = newFolder.trim().replace(/^\/+|\/+$/g, ""); if (!p || p.split("/").some((x) => !x || x === ".." || x.toLowerCase() === ".git" || x.toLowerCase() === ".github")) return setNotice("Enter a safe folder path."); const path = `${p}/.gitkeep`; setTabs((old) => old.some((t) => t.path === path) ? old : [...old, { path, content: "", original: "", isNew: true }]); setActive(path); setNewFolder(""); setNotice(`Created ${p} in the local workspace. Stage and commit it from Source Control.`); };
  const deleteFile = async (path: string) => { if (!(await confirm(`Stage deletion of ${path}? It will not reach GitHub until you commit.`, { title: "Stage file deletion", confirmLabel: "Stage deletion", destructive: true }))) return; if (tabs.some((t) => t.path === path && t.isNew)) { setTabs((old) => old.filter((t) => t.path !== path)); setStatuses((old) => old.filter((s) => s.path !== path)); if (active === path) setActive(""); return; } setTabs((old) => old.map((t) => t.path === path ? { ...t, content: "", isDeleted: true } : t)); setStatuses((old) => [...old.filter((s) => s.path !== path), { path, kind: "deleted", staged: false }]); setNotice(`Deletion staged for ${path}.`); };
  const stageCurrent = (file: OpenFile) => {
    const kind = file.isNew ? "added" : "modified";
    setStatuses((old) => [...old.filter((item) => item.path !== file.path), { path: file.path, kind, staged: true }]);
    setNotice(`Staged ${file.path}. Commit it from Source Control when ready.`);
  };
  const commitStaged = async () => { const staged = statuses.filter((s) => s.staged); if (!staged.length) return setNotice("Stage at least one change first."); if (!commitMessage.trim()) return setNotice("Enter a commit message."); setBusy(true); try { const changes = staged.map((item) => ({ path: item.path, content: item.kind === "deleted" ? null : tabs.find((t) => t.path === item.path)?.content ?? null })); if (changes.some((c) => c.content === null && staged.find((s) => s.path === c.path)?.kind !== "deleted")) throw new Error("Open each changed file before committing it."); await call({ action: "commit_many", projectId, message: commitMessage.trim(), changes }); setTabs((old) => old.filter((t) => !staged.some((s) => s.path === t.path && s.kind === "deleted")).map((t) => staged.some((s) => s.path === t.path) ? { ...t, original: t.content, isNew: false } : t)); setActive((old) => staged.some((s) => s.path === old && s.kind === "deleted") ? "" : old); setStatuses((old) => old.filter((s) => !staged.some((x) => x.path === s.path))); setCommitMessage(""); setMergeSubmitted(false); setNotice("All staged changes committed in one commit to your collaborator branch."); await loadTree(); await refreshBranchStatus(); } catch (e) { setNotice(e instanceof Error ? e.message : "Commit failed."); } finally { setBusy(false); } };
  const submitForReview = async () => {
    const title = mergeTitle.trim();
    if (!title) { setNotice("Enter a short title for your contribution."); return; }
    if (branchAhead < 1) { setNotice("Commit your changes before submitting them for review."); return; }
    setMergeBusy(true);
    try {
      await call({ action: "request_merge", projectId, title });
      setMergeSubmitted(true);
      setNotice("Your contribution has been submitted to the project owner for review.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not submit your contribution.");
    } finally {
      setMergeBusy(false);
    }
  };
  const toggleStage = (path: string) =>
  setStatuses((old) =>
    old.map((s) =>
      s.path === path ? { ...s, staged: !s.staged } : s
    )
  );
  const tree = (list: Item[], depth = 0): React.ReactNode => list.map((item) => {
    const open = expanded.has(item.path);
    const children = dirItems[item.path] || [];
    return <div key={item.path}>
      <button type="button" className={`pin-ide-tree-row ${active === item.path ? "is-active" : ""}`} style={{ paddingLeft: 9 + depth * 14 }} onClick={() => item.type === "dir" ? (setExpanded((old) => { const n = new Set(old); n.has(item.path) ? n.delete(item.path) : n.add(item.path); return n; }), dirItems[item.path] ? undefined : void loadDir(item.path).catch((e) => setNotice(e.message))) : void openFile(item.path)}>
        {item.type === "dir" ? open ? <ChevronDown size={14}/> : <ChevronRight size={14}/> : <span className="pin-ide-indent"/>}{item.type === "dir" ? open ? <FolderOpen size={14}/> : <Folder size={14}/> : <FileText size={14}/>}<span>{item.name}</span>
      </button>{item.type === "dir" && open && tree(children, depth + 1)}
    </div>;
  });
  const startResize = (kind: "side" | "terminal", e: React.PointerEvent) => { e.preventDefault(); const start = kind === "side" ? e.clientX : e.clientY; const initial = kind === "side" ? sideWidth : terminalHeight; const move = (ev: PointerEvent) => kind === "side" ? setSideWidth(Math.max(180, Math.min(440, initial + ev.clientX - start))) : setTerminalHeight(Math.max(120, Math.min(560, initial + start - ev.clientY))); const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); }; window.addEventListener("pointermove", move); window.addEventListener("pointerup", stop); };
  const diffFile = tabs.find((t) => t.path === diffPath);
  const patch = diffFile ? diffText(diffFile.original, diffFile.content) : "Select a modified file to inspect its diff.";

  return <div data-theme="dark" className={`pin-ide ${fullscreen ? "is-fullscreen" : ""}`}>
    <header className="pin-ide-toolbar"><div className="pin-ide-brand"><GitBranch size={15}/> <b>Workspace</b><span>your collaborator branch</span></div><div className="pin-ide-actions"><button type="button" onClick={() => void loadTree()} title="Refresh explorer"><RefreshCw size={15}/></button><button type="button" onClick={() => setTerminalOpen((v) => !v)} title="Toggle terminal"><SquareTerminal size={16}/></button><button type="button" onClick={() => setFullscreen((v) => !v)} title={fullscreen ? "Exit fullscreen" : "Fullscreen"}>{fullscreen ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button></div></header>
    <div className="pin-ide-body">
      <aside className="pin-ide-sidebar" style={{ width: sideWidth }}><div className="pin-ide-side-tabs"><button type="button" aria-pressed={view === "explorer"} onClick={() => setView("explorer")}>Explorer</button><button type="button" aria-pressed={view === "source"} onClick={() => setView("source")}>Source Control{statuses.length > 0 && <i>{statuses.length}</i>}</button></div>
        {view === "explorer" ? <><div className="pin-ide-section-title"><span>PROJECT FILES</span><div><button type="button" title="New file" onClick={() => document.getElementById("pin-new-file")?.focus()}><FilePlus size={15}/></button><button type="button" title="New folder" onClick={() => document.getElementById("pin-new-folder")?.focus()}><FolderPlus size={15}/></button></div></div><div className="pin-ide-create"><input id="pin-new-file" value={newPath} onChange={(e) => setNewPath(e.target.value)} onKeyDown={(e) => e.key === "Enter" && createFile()} placeholder="New file path…"/><button type="button" onClick={createFile}><FilePlus size={14}/></button><input id="pin-new-folder" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} onKeyDown={(e) => e.key === "Enter" && createFolder()} placeholder="New folder path…"/><button type="button" onClick={createFolder}><FolderPlus size={14}/></button></div><div className="pin-ide-tree">{tree(items.filter((i) => !i.path.includes("/")))}</div></> : <div className="pin-ide-source"><div className="pin-ide-section-title"><span>CHANGES</span><button type="button" onClick={() => setStatuses((old) => old.map((s) => ({ ...s, staged: true })))}>Stage all</button></div>{statuses.length === 0 ? <p className="pin-ide-empty">No local changes.</p> : statuses.map((s) => <div className="pin-ide-change" key={s.path}><input aria-label={`Stage ${s.path}`} type="checkbox" checked={s.staged} onChange={() => toggleStage(s.path)}/><button type="button" onClick={() => setDiffPath(s.path)}>{s.path}</button><em data-kind={s.kind}>{s.kind === "added" ? "A" : s.kind === "deleted" ? "D" : "M"}</em></div>)}<textarea value={commitMessage} onChange={(e) => setCommitMessage(e.target.value)} rows={3} placeholder="Commit message"/><button className="pin-ide-commit" type="button" disabled={busy || !statuses.some((s) => s.staged)} onClick={() => void commitStaged()}><GitBranch size={14}/> Commit staged changes</button><p className="pin-ide-hint">Commits are written to your own branch. The owner must approve the merge.</p>{branchAhead > 0 && !mergeSubmitted && <div className="pin-ide-review-submit" style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--pin-border, #333)", display: "grid", gap: 9 }}><b>Ready for owner review</b><p className="pin-ide-hint" style={{ margin: 0 }}>{branchAhead} unmerged commit{branchAhead === 1 ? "" : "s"} on your collaborator branch.</p><input aria-label="Contribution title" value={mergeTitle} onChange={(e) => setMergeTitle(e.target.value)} maxLength={120} placeholder="What did you change?" /><button className="pin-ide-commit" type="button" disabled={mergeBusy || busy || !mergeTitle.trim()} onClick={() => void submitForReview()}>{mergeBusy ? "Submitting…" : "Submit for owner approval"}</button></div>}{mergeSubmitted && <p className="pin-ide-hint" role="status" style={{ marginTop: 14 }}>Your contribution has been submitted. The owner can review it in the project&apos;s Collaborate section.</p>}</div>}
      </aside><div className="pin-ide-v-resize" onPointerDown={(e) => startResize("side", e)} role="separator" aria-label="Resize explorer" aria-orientation="vertical"/>
      <main className="pin-ide-main"><div className="pin-ide-tabs">{tabs.map((t) => <div key={t.path} className={active === t.path ? "active" : ""}><button type="button" onClick={() => setActive(t.path)}>{t.path.split("/").at(-1)}{t.content !== t.original || t.isNew ? <i/> : null}</button><button type="button" aria-label={`Close ${t.path}`} onClick={() => closeTab(t.path)}><X size={13}/></button></div>)}</div>
        <div className="pin-ide-editor-area">{current ? <><div className="pin-ide-file-actions"><span>{current.path} <small>{languageFor(current.path)}</small></span><div><button type="button" onClick={() => { setTabs((old) => old.map((t) => t.path === active ? { ...t, content: t.original, isNew: false, isDeleted: false } : t)); setStatuses((old) => old.filter((s) => s.path !== active)); }}><RefreshCw size={14}/> Revert</button><button type="button" disabled={busy || current.isDeleted || (current.content === current.original && !current.isNew)} onClick={() => stageCurrent(current)}><Save size={14}/> Stage file</button><button type="button" disabled={current.isDeleted} onClick={() => void deleteFile(current.path)}><Trash2 size={14}/> Delete</button></div></div>{current.isDeleted ? <div className="pin-ide-deleted-note">This file is marked for deletion. Stage and commit the deletion in Source Control to apply it.</div> : <CodeEditor projectId={projectId} path={current.path} value={current.content} onChange={updateCurrent}/>}</> : <div className="pin-ide-welcome"><div><Search size={28}/><h3>Open a file to start editing</h3><p>Select a file in Explorer or create a new one.</p><kbd>Ctrl</kbd> + <kbd>P</kbd> <span>Quick file search coming soon</span></div></div>}</div>
        {diffPath && <div className="pin-ide-diff"><div><b>Diff · {diffPath}</b><button type="button" onClick={() => setDiffPath("")}><X size={14}/></button></div><pre>{patch}</pre></div>}
        {terminalOpen && <><div className="pin-ide-h-resize" onPointerDown={(e) => startResize("terminal", e)} role="separator" aria-label="Resize terminal" aria-orientation="horizontal"/><section className="pin-ide-terminal" style={{ height: terminalHeight }}><header><span><SquareTerminal size={14}/> ISOLATED TERMINAL</span><button type="button" onClick={() => setTerminalOpen(false)}><X size={14}/></button></header><div><WorkspaceTerminal projectId={projectId}/></div></section></>}
      </main>
    </div>
    {notice && <div className="pin-ide-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Dismiss</button></div>}
    {busy && <div className="pin-ide-busy">Working…</div>}
  </div>;
}
