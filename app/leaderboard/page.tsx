"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrowUpRight, Crown, Medal, Trophy } from "lucide-react";

type Maker = { id: string; username: string; display_name: string | null; avatar_url: string | null; rep_points: number | null };

export default function LeaderboardPage() {
  const [makers, setMakers] = useState<Maker[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.from("profiles").select("id, username, full_name, avatar_url, rep_points")
      .order("rep_points", { ascending: false, nullsFirst: false }).limit(50)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError("The leaderboard is temporarily unavailable.");
        else setMakers((data || []) as Maker[]);
        setLoading(false);
      });
    return () => { active = false; };
  }, []);
  return <main className="pin-page"><section className="pin-page-inner">
    <div className="pin-eyebrow"><Trophy size={15}/> COMMUNITY RANKINGS</div>
    <h1 className="pin-heading">The <span>Leaderboard.</span></h1>
    <p className="pin-lede">Recognising the makers who turn ideas into momentum across Phoenix Innovation Network.</p>
    <div className="pin-panel">
      <div className="pin-panel-head"><div><h2>Top builders</h2><p>Ranked by reputation points</p></div><span className="pin-live">LIVE DATA</span></div>
      {loading ? <p className="pin-state">Loading builders…</p> : error ? <p className="pin-state">{error}</p> : makers.length === 0 ? <p className="pin-state">No builders have earned reputation points yet. Be the first to contribute.</p> :
      <div className="pin-ranking">{makers.map((maker, index) => <Link className="pin-rank-row" href={`/profile/${encodeURIComponent(maker.username)}`} key={maker.id}>
        <span className={`pin-rank-number ${index < 3 ? "top" : ""}`}>{index === 0 ? <Crown size={17}/> : index === 1 ? <Medal size={17}/> : index === 2 ? <Medal size={17}/> : String(index + 1).padStart(2,"0")}</span>
        <span className="pin-avatar">{maker.avatar_url ? <img src={maker.avatar_url} alt=""/> : (maker.full_name || maker.username).slice(0,1).toUpperCase()}</span>
        <span className="pin-rank-name"><strong>{maker.full_name || maker.username}</strong><small>@{maker.username}</small></span>
        <strong className="pin-points">{(maker.rep_points || 0).toLocaleString()} <small>PTS</small></strong><ArrowUpRight size={16} className="pin-rank-arrow"/>
      </Link>)}</div>}
    </div>
    <p className="pin-footnote">Reputation reflects the points recorded on each public builder profile.</p>
  </section></main>;
}
