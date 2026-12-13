import { ArrowUpRight, BookOpen, GitBranch, Star, Users } from "lucide-react";

interface SidebarProps {
  collaboratorCount: number;
}

export default function Sidebar({ collaboratorCount }: SidebarProps) {
  return (
    <aside className="space-y-5">
      {/* Collaboration card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-orange-600 via-amber-700 to-red-800 p-5 text-white shadow-xl shadow-amber-950/20">
        <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full border-[20px] border-white/10" />
        <div className="relative">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/15">
            <Users size={20} />
          </div>
          <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.2em] text-orange-100">
            Build together
          </p>
          <h3 className="mt-2 text-xl font-black leading-tight">
            Great projects don&apos;t happen alone.
          </h3>
          <p className="mt-2 text-xs leading-5 text-amber-100">
            Find teammates, explore ideas and connect with builders across NIAT.
          </p>
          <p className="mt-5 text-3xl font-black">{collaboratorCount}</p>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-100">
            Projects open to collaborators
          </p>
          <a
            href="#discover"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-black text-amber-800 transition hover:bg-orange-100"
          >
            Find a project <ArrowUpRight size={14} />
          </a>
        </div>
      </div>

      {/* Project sharing guide */}
      <div className={`rounded-2xl border border-white/[0.09] bg-[#1b1113] p-5`}>
        <div className="flex items-center gap-2">
          <BookOpen size={17} className="text-orange-300" />
          <h3 className="text-sm font-black">Sharing on Phoenix Innovation Hub</h3>
        </div>
        <div className="mt-5 space-y-4">
          <div className="flex gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-500/15 text-red-300">
              <BookOpen size={16} />
            </div>
            <div>
              <p className="text-xs font-bold">Showcase</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">
                Display your public project and let others explore it.
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
              <GitBranch size={16} />
            </div>
            <div>
              <p className="text-xs font-bold">Open source</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">
                Share code under the actual license attached to your GitHub repository.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Small callout */}
      <div className={`rounded-2xl border border-white/[0.09] bg-white/[0.04] p-4`}>
        <div className="flex items-center gap-2 text-amber-300">
          <Star size={15} />
          <span className="text-xs font-bold">A little reminder</span>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Every great product started as an idea someone decided to build.
        </p>
      </div>
    </aside>
  );
}