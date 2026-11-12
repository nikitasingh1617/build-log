import Link from "next/link";
import { Github, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";

export const metadata = {
  title: "Log in or sign up — Build Log",
  description: "Join the NIAT builder community on Build Log.",
};

export default function AuthPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080b16] px-5 py-12 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.20),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(148,163,184,0.18)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.18)_1px,transparent_1px)] [background-size:42px_42px]" />

      <div className="relative w-full max-w-3xl">
        <Link href="/" className="mb-10 inline-flex items-center gap-2 text-sm font-semibold text-slate-300 transition hover:text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 text-lg font-black text-white shadow-lg shadow-violet-900/30">B</span>
          <span>build<span className="bg-gradient-to-r from-violet-400 to-cyan-300 bg-clip-text text-transparent">log</span></span>
          <span className="ml-1 rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-400">NIAT</span>
        </Link>

        <div className="rounded-3xl border border-white/10 bg-[#101626]/90 p-6 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-10">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-300">
              <Sparkles size={23} />
            </div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-violet-300">Build Log · NIAT</p>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Your next chapter starts here.</h1>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-400">
              Share what you build, find collaborators, and grow with the NIAT builder community.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Already a member?</p>
              <h2 className="mt-2 text-xl font-bold">Log in</h2>
              <p className="mt-2 min-h-[48px] text-sm leading-6 text-slate-400">
                Welcome back. Continue to your projects and community.
              </p>
              <Link href="/auth/login" className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white transition hover:border-violet-400/60 hover:bg-violet-500/10">
                <Github size={17} /> Log in with GitHub <ArrowRight size={16} />
              </Link>
            </section>

            <section className="rounded-2xl border border-violet-400/30 bg-gradient-to-b from-violet-500/10 to-cyan-500/[0.04] p-5 sm:p-6">
              <p className="text-xs font-bold uppercase tracking-widest text-violet-300">New to Build Log?</p>
              <h2 className="mt-2 text-xl font-bold">Sign up</h2>
              <p className="mt-2 min-h-[48px] text-sm leading-6 text-slate-400">
                Create your account with GitHub and start showing what you ship.
              </p>
              <Link href="/auth/signup" className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-violet-900/30 transition hover:brightness-110">
                <Github size={17} /> Sign up with GitHub <ArrowRight size={16} />
              </Link>
            </section>
          </div>

          <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-4">
            <ShieldCheck size={19} className="mt-0.5 shrink-0 text-emerald-300" />
            <p className="text-xs leading-5 text-slate-400">
              GitHub securely handles your sign-in. New users are registered automatically; returning users are logged in. Your GitHub authenticator verification is checked as part of the sign-in process.
            </p>
          </div>
          <p className="mt-6 text-center text-xs text-slate-500">
            By continuing, you agree to use Build Log respectfully and keep your GitHub account secure.
          </p>
        </div>
        <p className="mt-6 text-center text-xs text-slate-600">© Build Log · Made for builders at NIAT</p>
      </div>
    </main>
  );
}
