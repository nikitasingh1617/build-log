"use client";
import { useRef, useState } from "react";
import { useConfirm } from "@/app/components/ConfirmProvider";

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Command failed.");
  return data;
}
const HELP = `pwd · ls [dir] · cd <dir> · cat <file>
git status · git diff · git log
rm <file> · git merge-request "title"
clear
This is a git-style console for your branch. It cannot run code. Edit files in the Files tab.`;

export default function Terminal({ projectId }: { projectId: string }) {
  const { confirm } = useConfirm();
  const [cwd, setCwd] = useState("");
  const [lines, setLines] = useState<string[]>(["Type help to see the commands."]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const resolve = (p = "") => {
    const out = p.startsWith("/") ? [] : cwd.split("/").filter(Boolean);
    for (const part of p.split("/").filter(Boolean)) { if (part === "..") out.pop(); else if (part !== ".") out.push(part); }
    return out.join("/");
  };

  async function run(raw: string) {
    const args = (raw.match(/"[^"]*"|\S+/g) || []).map((a) => a.replace(/^"|"$/g, ""));
    const [cmd, sub, ...rest] = args;
    const git = cmd === "git";
    const tail = git ? rest : [sub, ...rest].filter(Boolean);
    if (!cmd) return "";
    if (cmd === "help") return HELP;
    if (cmd === "pwd") return `/${cwd}`;
    if (cmd === "clear") { setLines([]); return null; }
    if (cmd === "ls") { const d = await call({ action: "tree", projectId, path: resolve(sub) }); return d.items.map((i: { name: string; type: string }) => (i.type === "dir" ? `${i.name}/` : i.name)).join("\n") || "(empty)"; }
    if (cmd === "cd") { const target = resolve(sub); await call({ action: "tree", projectId, path: target }); setCwd(target); return ""; }
    if (cmd === "cat") { if (!sub) return "usage: cat <file>"; return (await call({ action: "file", projectId, path: resolve(sub) })).content; }
    if (cmd === "rm") {
      if (!sub) return "usage: rm <file>";
      if (!(await confirm(`Delete ${resolve(sub)} on your branch?`, { title: "Delete file", confirmLabel: "Delete file", destructive: true }))) return "cancelled";
      await call({ action: "delete", projectId, path: resolve(sub), message: `Delete ${resolve(sub)}` }); return `deleted ${resolve(sub)}`;
    }
    if (git && sub === "status") { const d = await call({ action: "diff", projectId }); return `On branch ${d.branch}\n${d.ahead} commit(s) ahead of the main code\n${d.files.map((f: { status: string; filename: string }) => `${f.status}: ${f.filename}`).join("\n")}`; }
    if (git && sub === "diff") { const d = await call({ action: "diff", projectId }); return d.files.map((f: { filename: string; patch: string }) => `--- ${f.filename}\n${f.patch}`).join("\n\n") || "No changes."; }
    if (git && sub === "log") { const d = await call({ action: "log", projectId }); return d.commits.map((c: { sha: string; message: string; author: string }) => `${c.sha} ${c.message} (${c.author})`).join("\n"); }
    if (git && sub === "merge-request") { if (!tail[0]) return 'usage: git merge-request "title"'; await call({ action: "request_merge", projectId, title: tail.join(" ") }); return "Merge request sent to the owner."; }
    return `${cmd}: command not found. Type help.`;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = input.current?.value || "";
    if (input.current) input.current.value = "";
    setBusy(true);
    setLines((l) => [...l, `/${cwd} $ ${raw}`]);
    try { const out = await run(raw); if (out) setLines((l) => [...l, out]); } catch (err) { setLines((l) => [...l, err instanceof Error ? err.message : "Failed"]); }
    setBusy(false);
    input.current?.focus();
  }

  return (
    <div className="pin-term" onClick={() => input.current?.focus()}>
      <pre aria-live="polite">{lines.join("\n")}</pre>
      <form onSubmit={submit}><span>/{cwd} $</span><input ref={input} aria-label="Console command" autoComplete="off" spellCheck={false} disabled={busy} /></form>
    </div>
  );
}
