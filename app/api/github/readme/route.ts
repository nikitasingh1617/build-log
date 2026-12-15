import { NextResponse } from "next/server";
import { clientIp, limited, tooMany } from "@/lib/collab";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (await limited(`readme:${clientIp(request)}`, 60, 60)) return tooMany();
  const owner = params.get("owner") || "";
  const repo = params.get("repo") || "";
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return NextResponse.json({ error: "Invalid repository." }, { status: 400 });

  const headers: Record<string, string> = { Accept: "application/vnd.github.html+json", "X-GitHub-Api-Version": "2022-11-28" };
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = process.env;
  // App credentials raise GitHub's limit from 60 to 5,000 requests an hour for public data.
  if (id && secret) headers.Authorization = `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;

  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, { headers, next: { revalidate: 3600 } });
  if (res.ok) return NextResponse.json({ html: await res.text() });
  const rateLimited = res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0");
  const error = rateLimited ? "GitHub is limiting requests right now. Try again in a few minutes."
    : res.status === 404 ? "No README was found. The repository may be private, renamed or empty." : "GitHub could not load the README.";
  return NextResponse.json({ error }, { status: rateLimited ? 503 : res.status === 404 ? 404 : 502 });
}
