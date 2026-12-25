"use client";

import { useEffect, useState } from "react";
import { Flame, Gamepad2, Keyboard, Moon, Play, Sparkles, Sun, Trophy, X, Zap } from "lucide-react";

export default function ArcadePage() {
  const [playing, setPlaying] = useState(false);
  const [light, setLight] = useState(false);

  useEffect(() => {
    const readTheme = () => setLight(document.documentElement.dataset.theme === "light");
    readTheme();
    const observer = new MutationObserver(readTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return (
    <main className="pin-arcade-page">
      <div className="pin-arcade-shell">
        <header className="pin-arcade-topbar">
          <div className="pin-arcade-top-actions">
            <span className="pin-arcade-top-status"><span className="pin-arcade-status-dot" /> PHOENIX GAME ZONE</span>
            <button className="pin-arcade-theme" onClick={() => { const next = light ? "dark" : "light"; document.documentElement.dataset.theme = next; try { localStorage.setItem("build-log-theme", next); } catch {} }} aria-label="Toggle color theme">{light ? <Moon size={15}/> : <Sun size={15}/>}</button>
          </div>
        </header>

        <section className="pin-arcade-hero">
          <div className="pin-arcade-hero-copy">
            <div className="pin-arcade-eyebrow"><Gamepad2 size={14} /> THE ARCADE <span>•</span> YOUR PLAYGROUND</div>
            <h1>Bored? <em>Let&apos;s play.</em></h1>
            <p>Your little corner of Phoenix for games built by you. Pick a challenge, chase a high score, and come back stronger.</p>
            <div className="pin-arcade-hero-meta"><span><Zap size={13} /> INSTANT PLAY</span><span><Trophy size={13} /> BEAT YOUR BEST</span><span><Sparkles size={13} /> MORE GAMES SOON</span></div>
          </div>
          <div className="pin-arcade-hero-art" aria-hidden="true"><div className="pin-arcade-orbit pin-arcade-orbit-one" /><div className="pin-arcade-orbit pin-arcade-orbit-two" /><div className="pin-arcade-flame"><Flame size={66} strokeWidth={1.2} /></div><span className="pin-arcade-art-label">RISE • PLAY • REPEAT</span></div>
        </section>

        <section className="pin-arcade-library">
          <div className="pin-arcade-section-heading"><div><span className="pin-arcade-section-kicker">CHOOSE YOUR CHALLENGE</span><h2>Your games</h2></div><span className="pin-arcade-count">01 <i>/ 01</i></span></div>
          <article className="pin-arcade-game-card">
            <div className="pin-arcade-game-art">
              <div className="pin-arcade-game-art-glow" />
              <div className="pin-arcade-game-emblem"><Flame size={52}/></div>
              <span className="pin-arcade-game-art-tag">PHOENIX ORIGINAL</span>
              <span className="pin-arcade-game-art-title">SKY HUNTER</span>
            </div>
            <div className="pin-arcade-game-info">
              <div className="pin-arcade-game-info-copy"><span className="pin-arcade-game-label">ARCADE · SURVIVAL</span><h3>Phoenix: Sky Hunter</h3><p>Fly through the ancient skies, collect treasures, dodge obstacles and survive the Inferno.</p><div className="pin-arcade-game-tags"><span><Keyboard size={13}/> WASD / ARROWS</span><span><b>P</b> PAUSE</span><span>TOUCH SUPPORT</span></div></div>
              <button className="pin-arcade-play" onClick={() => setPlaying(true)}><Play size={16} fill="currentColor"/> Play game</button>
            </div>
          </article>
          <div className="pin-arcade-coming-soon"><div className="pin-arcade-coming-icon"><Gamepad2 size={19}/></div><div><strong>Your next game goes here</strong><p>Every mini-game you build can have its own spot in this arcade.</p></div><span>COMING SOON</span></div>
          <p className="pin-arcade-footnote">Games run inside Phoenix. Progress stays in this browser unless a game says otherwise.</p>
        </section>
      </div>
      {playing && <div className="pin-arcade-modal" role="dialog" aria-modal="true" aria-label="Phoenix Sky Hunter">
        <div className="pin-arcade-modal-head"><div><span>NOW PLAYING</span><strong><Flame size={16}/> Phoenix: Sky Hunter</strong></div><button onClick={() => setPlaying(false)} aria-label="Close game"><X size={20}/> Close</button></div>
        <iframe title="Phoenix: Sky Hunter" src="/games/phoenix-coin/index.html?embed=1" allow="autoplay" />
      </div>}
    </main>
  );
}
