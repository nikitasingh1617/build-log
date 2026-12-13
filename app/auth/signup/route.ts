
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const siteUrl = requestUrl.origin;

  const destination = new URL("/auth/login", siteUrl);
  destination.searchParams.set("mode", "signup");

  const next = requestUrl.searchParams.get("next");
  if (next) destination.searchParams.set("next", next);

  return NextResponse.redirect(destination);
}
