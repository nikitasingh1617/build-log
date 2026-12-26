import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { admin, clientIp, limited, tooMany } from "@/lib/collab";
import { githubUser, syncHandle } from "@/lib/handles";

export const dynamic = "force-dynamic";

// Refreshes the signed-in person's username.
export async function POST() {
  const user = (await (await createClient()).auth.getUser()).data.user;
  if (!user || await limited(`handle:${user.id}`, 1, 60)) return NextResponse.json({ username: null });
  return NextResponse.json({ username: await syncHandle(user.id) });
}

// Finds a builder by an old or a new GitHub username.
export async function GET(request: Request) {
  if (await limited(`resolve:${clientIp(request)}`, 20, 60)) return tooMany();
  const login = new URL(request.url).searchParams.get("login") || "";
  if (!/^[a-zA-Z0-9_-]{1,60}$/.test(login)) return NextResponse.json({ username: null }, { status: 400 });
  const found = await githubUser(`/users/${login}`);
  const { data: userId } = await admin().rpc("user_for_github", { p_github_id: found ? String(found.id) : null, p_handle: login });
  return NextResponse.json({ username: userId ? await syncHandle(userId) : null });
}
