import Link from "next/link";
import { Github, ArrowRight, ShieldCheck, Sparkles } from "lucide-react";

export const metadata = {
  title: "Log in or sign up — Phoenix Innovation Hub",
  description: "Join the NIAT builder community on Phoenix Innovation Hub.",
};

export default function AuthPage() {
  return (
    <main className="relative flex h-dvh min-h-0 items-center justify-center overflow-hidden bg-[#100b0c] px-5 py-4 text-white sm:py-5">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(220,38,38,0.20),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(148,163,184,0.18)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.18)_1px,transparent_1px)] [background-size:42px_42px]" />

      <div className="relative my-auto max-h-full w-full max-w-3xl overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Link href="/" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-slate-300 transition hover:text-white sm:mb-6">
          <img src="/phoenix-mark.webp" alt="Phoenix bird" className="h-9 w-8 rounded-lg bg-black object-contain" />
          <span>Phoenix <span className="bg-gradient-to-r from-red-400 to-amber-300 bg-clip-text text-transparent">Innovation Hub</span></span>
          <span className="ml-1 rounded-full border border-white/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-400">NIAT</span>
        </Link>

        <div className="rounded-3xl border border-white/10 bg-[#1b1113]/90 p-5 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-8">
          <div className="mb-5 text-center sm:mb-6">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/15 text-red-300">
              <Sparkles size={21} />
            </div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.22em] text-red-300">Phoenix Innovation Hub · NIAT</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-4xl">Your next chapter starts here.</h1>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-5 text-slate-400">
              Share what you build, find collaborators, and grow with the NIAT builder community.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Already a member?</p>
              <h2 className="mt-2 text-xl font-bold">Log in</h2>
              <p className="mt-2 text-sm leading-5 text-slate-400">
                Welcome back. Continue to your projects and community.
              </p>
              <Link href="/auth/login" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white transition hover:border-red-400/60 hover:bg-red-500/10">
                <Github size={17} /> Log in with GitHub <ArrowRight size={16} />
              </Link>
            </section>

            <section className="rounded-2xl border border-red-400/30 bg-gradient-to-b from-red-500/10 to-orange-500/[0.04] p-4 sm:p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-red-300">New to Phoenix Innovation Hub?</p>
              <h2 className="mt-2 text-xl font-bold">Sign up</h2>
              <p className="mt-2 text-sm leading-5 text-slate-400">
                Create your account with GitHub and start showing what you ship.
              </p>
              <Link href="/auth/signup" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-red-900/30 transition hover:brightness-110">
                <Github size={17} /> Sign up with GitHub <ArrowRight size={16} />
              </Link>
            </section>
          </div>

          <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3 sm:mt-5 sm:p-4">
            <ShieldCheck size={19} className="mt-0.5 shrink-0 text-emerald-300" />
            <p className="text-xs leading-5 text-slate-400">
              GitHub securely handles your sign-in. New users are registered automatically; returning users are logged in. Your GitHub authenticator verification is checked as part of the sign-in process.
            </p>
          </div>
          <p className="mt-4 text-center text-xs text-slate-500">
            By continuing, you agree to use Phoenix Innovation Hub respectfully and keep your GitHub account secure.
          </p>
        </div>
        <p className="mt-4 text-center text-xs text-slate-600">© Phoenix Innovation Hub · Made for builders at NIAT</p>
      </div>
    </main>
  );
}
