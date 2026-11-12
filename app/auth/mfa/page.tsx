
"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, Github, ArrowLeft } from "lucide-react";

function GitHubTwoFactorContent() {
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");

  const unavailable = reason === "verification_unavailable";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080b16] px-5 py-12 text-slate-100">
      <section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111626] p-7 text-center shadow-2xl">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-violet-400/20 bg-violet-500/10 text-violet-300">
          <ShieldCheck size={27} />
        </div>

        <h1 className="mt-5 text-2xl font-black">
          {unavailable
            ? "We couldn't verify your account"
            : "Enable GitHub two-factor authentication"}
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          {unavailable
            ? "Build Log couldn't confirm your GitHub security status. For your protection, sign-in was stopped. Please try again. If this keeps happening, contact the Build Log team."
            : "Build Log requires GitHub two-factor authentication (2FA). Enable 2FA in your GitHub account, then return and sign in again. GitHub will handle the six-digit authenticator code during its own sign-in process."}
        </p>

        {!unavailable && (
          <a
            href="https://github.com/settings/security"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-500"
          >
            <Github size={18} />
            Enable 2FA on GitHub
          </a>
        )}

        <Link
          href="/auth/login"
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-5 py-3 text-sm font-bold text-slate-200 transition hover:bg-white/5"
        >
          <ArrowLeft size={16} />
          Try GitHub sign-in again
        </Link>
      </section>
    </main>
  );
}

export default function GitHubTwoFactorPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#080b16] text-slate-100">
          <p className="text-sm text-slate-400">
            Loading verification...
          </p>
        </main>
      }
    >
      <GitHubTwoFactorContent />
    </Suspense>
  );
}
