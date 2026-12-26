import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin, limited, verified } from "@/lib/collab";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const safePath = (value: unknown) => {
  if (typeof value !== "string" || value.length < 1 || value.length > 300 || value.startsWith("/")) return null;
  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) return null;
  if (/^\.github(\/|$)/i.test(value)) return null;
  return value;
};

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("Bad origin.", 403);
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user) return fail("Sign in first.", 401);
  if (!(await verified(user.id))) return fail("Sign in again with GitHub two-factor authentication enabled.", 403);
  if (await limited(`terminal-sync:${user.id}`, 120, 60)) return fail("Workspace sync is rate limited. Please slow down.", 429);
  const body = await request.json().catch(() => null) as { projectId?: string; path?: string; action?: string; content?: string } | null;
  const path = safePath(body?.path);
  if (!body?.projectId || !path || !["read", "write", "delete"].includes(body.action || "")) return fail("Invalid workspace file request.");
  if (body.action === "write" && (typeof body.content !== "string" || Buffer.byteLength(body.content, "utf8") > 200_000)) return fail("Only text files up to 200 KB can be synchronized.");
  const gateway = process.env.TERMINAL_GATEWAY_URL;
  const secret = process.env.TERMINAL_GATEWAY_SECRET;
  if (!gateway || !secret) return fail("The isolated workspace service is not configured.", 503);

  const db = admin();
  const { data: project } = await db.from("projects").select("id, author_id, sharing_mode, collab_status").eq("id", body.projectId).maybeSingle();
  if (!project || (project.sharing_mode !== "open_source" && project.collab_status !== "open")) return fail("This project is not open for collaboration.", 404);
  if (project.author_id !== user.id) {
    const { data: approved } = await db.from("collab_requests").select("id").eq("project_id", project.id).eq("requester_id", user.id).eq("status", "approved").maybeSingle();
    if (!approved) return fail("The owner must approve your collaboration request first.", 403);
  }
  let response: Response;
  try {
    response = await fetch(`${gateway.replace(/\/$/, "")}/v1/workspaces/${encodeURIComponent(project.id)}/files`, {
      method: body.action === "write" ? "PUT" : body.action === "delete" ? "DELETE" : "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ userId: user.id, path, ...(body.action === "write" ? { content: body.content } : {}) }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch { return fail("Could not reach the isolated workspace service.", 502); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return fail(payload.error || "The isolated workspace could not sync this file.", response.status === 404 ? 404 : 502);
  if (body.action === "read" && typeof payload.content !== "string") return fail("The workspace service returned an invalid file.", 502);
  return NextResponse.json(body.action === "read" ? { content: payload.content } : { ok: true }, { headers: { "Cache-Control": "no-store" } });
}
