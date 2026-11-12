import { NextResponse } from "next/server";
import { getSiteUrl } from "@/lib/supabase/site-url";

// GitHub OAuth handles both first-time registration and returning-user login.
// Supabase creates the account on the first successful OAuth sign-in.
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const siteUrl = getSiteUrl(request);
  const next = requestUrl.searchParams.get("next");
  const destination = new URL("/auth/login", siteUrl);
  destination.searchParams.set("mode", "signup");
  if (next) destination.searchParams.set("next", next);
  return NextResponse.redirect(destination);
}
