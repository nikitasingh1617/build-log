import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin } from "@/lib/collab";
import { isOn, remove, seed } from "@/lib/demo/seed";

export const maxDuration = 60;

// Only the accounts named in DEMO_ADMINS (comma separated emails, usernames or user ids) may use this.
async function gate(request: Request) {
  const list = (process.env.DEMO_ADMINS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return null;
  const db = await createClient();
  const user = (await db.auth.getUser()).data.user;
  if (!user) return null;
  const { data } = await db.from("profiles").select("username").eq("id", user.id).maybeSingle();
  return [user.id, user.email, data?.username].some((v) => v && list.includes(v.toLowerCase())) ? user.id : null;
}

async function handle(request: Request, action: "read" | "on" | "off") {
  const id = await gate(request);
  if (!id) return NextResponse.json({ allowed: false });
  try {
    const db = admin();
    if (action === "on") {
      // A half-filled demo is worse than none, so a failure takes everything back out.
      try { await seed(db, id); } catch (e) { await remove(db).catch(() => {}); throw e; }
    }
    if (action === "off") await remove(db);
    return NextResponse.json({ allowed: true, on: action === "read" ? await isOn(db) : action === "on" });
  } catch (e) {
    console.error("Demo data:", e);
    return NextResponse.json({ allowed: true, error: (e as Error).message }, { status: 500 });
  }
}

export const GET = (request: Request) => handle(request, "read");
export const POST = (request: Request) => handle(request, "on");
export const DELETE = (request: Request) => handle(request, "off");
