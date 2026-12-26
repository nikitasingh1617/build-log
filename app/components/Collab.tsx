"use client";
import { useCallback, useEffect, useState } from "react";
import Ide from "./workspace/Ide";
import VsCodeClone from "./VsCodeClone";
import { createClient } from "@/lib/supabase/client";

type Project = { id: string; author_id: string; github_repo_url?: string | null };
type Req = { id: string; requester_id: string; message: string | null; status: string };
type Change = { id: string; author_id: string; title: string; pr_url: string; status: string };

async function call(body: Record<string, unknown>) {
  const res = await fetch("/api/collab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export default function Collab({ project }: { project: Project }) {
  const supabase = createClient();
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [ready, setReady] = useState(true);
  const [readyReason, setReadyReason] = useState("");
  const [readyError, setReadyError] = useState("");
  const [readyLogin, setReadyLogin] = useState("");
  const [reqs, setReqs] = useState<Req[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; danger?: boolean; action: Record<string, unknown> } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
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
    call({ action: "status", projectId: project.id }).then((d) => { setReady(Boolean(d.ready)); setReadyReason(d.reason || ""); setReadyError(d.error || ""); setReadyLogin(d.githubLogin || ""); }).catch((e) => { setReady(false); setReadyReason("check_failed"); setReadyError(e instanceof Error ? e.message : "Could not verify the owner GitHub connection."); });
  }, [supabase, project.id]);
  useEffect(() => { void load(); }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setNote("");
    try { await call({ projectId: project.id, ...body }); await load(); } catch (e) { setNote(e instanceof Error ? e.message : "Failed"); }
  };
  const mine = reqs.find((r) => r.requester_id === uid);
  const confirmAction = async () => {
    if (!confirmation || confirmBusy) return;
    setConfirmBusy(true);
    await act(confirmation.action);
    setConfirmBusy(false);
    setConfirmation(null);
  };
  if (uid === undefined) return null;

  return (
    <section className="pin-collab">
      <div className="pin-collab-hero pin-collab-workspace-card"><div className="pin-collab-workspace-copy"><span className="pin-collab-kicker">PROJECT COLLABORATION</span><h2>{owner ? "Manage collaboration" : "Contribute to this project"}</h2><p>{owner ? "Manage contributor access and review submitted work in one place." : "Request access to contribute, then work from your own development environment."}</p></div></div>
      {note && <p role="alert">{note}</p>}
      {!uid && <p><a href={`/auth/login?next=/project/${project.id}`}>Sign in</a> to ask the owner if you can contribute.</p>}
      {uid && !owner && (!mine || ["declined", "revoked", "left"].includes(mine.status)) && (
        <div>
          <textarea aria-label="Message to the owner" maxLength={500} placeholder="Tell the owner what you would like to work on" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="pin-primary" onClick={async () => {
            await act({ action: "request", message: text });
          }}>{mine ? "Ask to collaborate again" : "Request to collaborate"}</button>
        </div>
      )}
      {mine?.status === "pending" && <p>Your request is waiting for the owner.</p>}
      {mine?.status === "declined" && <p>The owner declined your request.</p>}
      {mine?.status === "revoked" && <p>The owner removed your collaborator access.</p>}
      {mine?.status === "left" && <p>You left this collaboration.</p>}
      {(mine?.status === "pending" || mine?.status === "approved") && !owner && (
        <button type="button" className={mine.status === "approved" ? "pin-collab-action pin-collab-action-danger" : "pin-collab-action pin-collab-action-muted"} onClick={() => setConfirmation({
          title: mine.status === "pending" ? "Cancel collaboration request?" : "Leave this collaboration?",
          message: mine.status === "pending" ? "Your request will be cancelled. You can ask to collaborate again later." : "You will lose access to this project's collaboration workspace. Your submitted contributions will remain available for review.",
          confirmLabel: mine.status === "pending" ? "Cancel request" : "Leave collaboration",
          danger: true,
          action: { action: "leave" },
        })}>{mine.status === "pending" ? "Cancel request" : "Leave collaboration"}</button>
      )}
      {mine?.status === "approved" && (ready ? <><VsCodeClone projectId={project.id} /><details className="pin-legacy-editor"><summary>Prefer to work in the browser? Open the legacy editor</summary><div className="pin-legacy-editor-body"><Ide projectId={project.id} /></div></details></> : <div className="pin-collab-status-help"><b>Workspace temporarily unavailable</b><p>{readyError || "Phoenix could not verify the project owner's GitHub connection."}</p>{readyReason === "collaboration_closed" && <p>The owner can reopen collaboration in the project editor. Your approved request is still saved.</p>}</div>)}

      {owner && (
        <>
          {ready && <div className="pin-collab-connection-ok" role="status"><b>GitHub connection verified</b><p>{readyLogin ? `Connected as @${readyLogin}.` : "The saved GitHub token is valid and can access this repository."} Phoenix checked the account, public-repository write scope and repository access.</p></div>}
          {!ready && <div className="pin-collab-owner-enable"><b>{readyReason === "collaboration_closed" ? "Collaboration is currently closed" : "GitHub connection needs attention"}</b><p>{readyError || "Phoenix could not verify your GitHub connection."} Your existing contributor approvals and review history are preserved.</p>{readyReason === "collaboration_closed" ? <a className="pin-primary" href={`/project/${project.id}/edit`}>Review collaboration setting</a> : <a className="pin-primary" href={`/auth/login?collab=1&next=/project/${project.id}`}>Reconnect GitHub with public repository write access</a>}</div>}
          {reqs.filter((r) => r.status === "pending").map((r) => (
            <div key={r.id} className="pin-collab-row"><span><b>@{names[r.requester_id] || "member"}</b> wants to collaborate{r.message ? `: ${r.message}` : ""}</span>
              <button type="button" className="pin-collab-action pin-collab-action-approve" onClick={() => void act({ action: "respond", requestId: r.id, approve: true })}>Approve</button>
              <button type="button" className="pin-collab-action pin-collab-action-muted" onClick={() => setConfirmation({ title: "Decline this request?", message: `@${names[r.requester_id] || "member"} will be notified that their collaboration request was declined.`, confirmLabel: "Decline request", danger: true, action: { action: "respond", requestId: r.id, approve: false } })}>Decline</button></div>
          ))}
          {reqs.some((r) => r.status === "approved") && <h3>Collaborators</h3>}
          {reqs.filter((r) => r.status === "approved").map((r) => (
            <div key={r.id} className="pin-collab-row"><span><b>@{names[r.requester_id] || "member"}</b> has access</span>
              <button type="button" className="pin-collab-action pin-collab-action-danger" onClick={() => setConfirmation({ title: "Remove collaborator access?", message: `@${names[r.requester_id] || "member"} will lose access to this project's workspace. Work already submitted will stay in the Review Center.`, confirmLabel: "Remove access", danger: true, action: { action: "revoke", requestId: r.id } })}>Remove access</button></div>
          ))}
        </>
      )}
      {owner && <div className="pin-collab-review-entry">
        <div><span className="pin-collab-kicker">OWNER WORKSPACE</span><h3>Contribution reviews</h3><p>See live pull-request status, inspect file changes and record review decisions.</p></div>
        <a href={`/project/${project.id}/reviews`}>Open Review Center <span>↗</span></a>
      </div>}
      {!owner && changes.filter((c) => c.author_id === uid).map((c) => <div key={c.id} className="pin-collab-row"><span><b>{c.title}</b> ({c.status})</span><a href={c.pr_url} target="_blank" rel="noreferrer">View contribution</a></div>)}
      {confirmation && (
        <div className="pin-confirm" role="alertdialog" aria-modal="true" aria-labelledby="collab-confirm-title" aria-describedby="collab-confirm-message" onKeyDown={(event) => { if (event.key === "Escape" && !confirmBusy) setConfirmation(null); }}>
          <div>
            <span className="pin-confirm-eyebrow">PHOENIX · CONFIRM ACTION</span>
            <h3 id="collab-confirm-title">{confirmation.title}</h3>
            <p id="collab-confirm-message">{confirmation.message}</p>
            <footer>
              <button type="button" disabled={confirmBusy} onClick={() => setConfirmation(null)}>Keep as is</button>
              <button type="button" className={confirmation.danger ? "solid danger-solid" : "solid"} disabled={confirmBusy} onClick={() => void confirmAction()}>{confirmBusy ? "Please wait…" : confirmation.confirmLabel}</button>
            </footer>
          </div>
        </div>
      )}
    </section>
  );
}
