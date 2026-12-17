"use client";
import { useCallback, useEffect, useState } from "react";
import Ide from "./workspace/Ide";
import { createClient } from "@/lib/supabase/client";

type Project = { id: string; author_id: string; github_repo_url?: string | null };
type Req = { id: string; requester_id: string; message: string | null; status: string };
type Change = { id: string; author_id: string; title: string; pr_url: string; status: string };
type Item = { name: string; path: string; type: string };

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

type Diff = { branch: string; ahead: number; files: { filename: string; status: string; additions: number; deletions: number; patch: string }[] };

function Changes({ projectId }: { projectId: string }) {
  const [diff, setDiff] = useState<Diff | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { call({ action: "diff", projectId }).then(setDiff).catch((e) => setError(e.message)); }, [projectId]);
  if (error) return <p role="alert">{error}</p>;
  if (!diff) return <p>Loading…</p>;
  if (!diff.files.length) return <p>No changes on your branch yet.</p>;
  return <div>{diff.files.map((f) => <details key={f.filename}><summary>{f.status}: {f.filename} (+{f.additions} −{f.deletions})</summary><pre>{f.patch || "No text preview."}</pre></details>)}</div>;
}


export default function Collab({ project }: { project: Project }) {
  const supabase = createClient();
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [ready, setReady] = useState(true);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const owner = uid === project.author_id;

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUid(user?.id ?? null);
    if (!user) return;
    const [r, c] = await Promise.all([
      supabase.from("collab_requests").select("id, requester_id, message, status").eq("project_id", project.id),
      supabase.from("change_requests").select("id, author_id, title, pr_url, status").eq("project_id", project.id).order("created_at", { ascending: false }),
    ]);
    setReqs((r.data || []) as Req[]); setChanges((c.data || []) as Change[]);
    const ids = [...new Set([...(r.data || []).map((x) => x.requester_id), ...(c.data || []).map((x) => x.author_id)])];
    if (ids.length) {
      const { data } = await supabase.from("profiles").select("id, username").in("id", ids);
      setNames(Object.fromEntries((data || []).map((p) => [p.id, p.username])));
    }
    call({ action: "status", projectId: project.id }).then((d) => setReady(d.ready)).catch(() => {});
  }, [supabase, project.id]);
  useEffect(() => { void load(); }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setNote("");
    try { await call({ projectId: project.id, ...body }); await load(); } catch (e) { setNote(e instanceof Error ? e.message : "Failed"); }
  };
  const repo = project.github_repo_url?.trim().match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
  const mine = reqs.find((r) => r.requester_id === uid);
  if (uid === undefined) return null;

  return (
    <section className="pin-collab">
      <h2>Collaborate</h2>
      {repo && <p className="pin-collab-links">Try it in a full environment: <a href={`https://codespaces.new/${repo}`} target="_blank" rel="noreferrer">Codespaces</a> · <a href={`https://stackblitz.com/github/${repo}`} target="_blank" rel="noreferrer">StackBlitz</a> · <a href={`https://github.dev/${repo}`} target="_blank" rel="noreferrer">github.dev</a></p>}
      {note && <p role="alert">{note}</p>}
      {!uid && <p><a href={`/auth/login?next=/project/${project.id}`}>Sign in</a> to ask the owner if you can contribute.</p>}
      {uid && !owner && !mine && (
        <div>
          <textarea aria-label="Message to the owner" maxLength={500} placeholder="Tell the owner what you would like to work on" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pin-primary" onClick={async () => {
            const { error } = await supabase.from("collab_requests").insert({ project_id: project.id, requester_id: uid, message: text.trim() || null });
            if (error) setNote(error.message); else await load();
          }}>Request to collaborate</button>
        </div>
      )}
      {mine?.status === "pending" && <p>Your request is waiting for the owner.</p>}
      {mine?.status === "declined" && <p>The owner declined your request.</p>}
      {mine?.status === "approved" && (ready ? <Ide projectId={project.id} /> : <p>The owner needs to re-enable collaboration before you can edit.</p>)}

      {owner && (
        <>
          {!ready && <p>To let collaborators work on this repository, <a href={`/auth/login?collab=1&next=/project/${project.id}`}>enable collaboration</a>. GitHub will ask for permission to write to your public repositories. Merges always wait for your approval.</p>}
          {reqs.filter((r) => r.status === "pending").map((r) => (
            <div key={r.id} className="pin-collab-row"><span><b>@{names[r.requester_id] || "member"}</b> wants to collaborate{r.message ? `: ${r.message}` : ""}</span>
              <button type="button" onClick={() => act({ action: "respond", requestId: r.id, approve: true })}>Approve</button>
              <button type="button" onClick={() => act({ action: "respond", requestId: r.id, approve: false })}>Decline</button></div>
          ))}
        </>
      )}
      {changes.filter((c) => owner || c.author_id === uid).map((c) => (
        <div key={c.id} className="pin-collab-row"><span><b>{c.title}</b> by @{names[c.author_id] || "member"} ({c.status}) <a href={c.pr_url} target="_blank" rel="noreferrer">Review on GitHub</a></span>
          {owner && c.status === "open" && <>
            <button type="button" onClick={() => { if (window.confirm("Merge these changes into the main code?")) void act({ action: "merge", changeId: c.id }); }}>Approve and merge</button>
            <button type="button" onClick={() => act({ action: "decline", changeId: c.id })}>Decline</button></>}
        </div>
      ))}
    </section>
  );
}
