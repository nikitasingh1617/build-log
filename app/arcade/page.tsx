"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Flame, Gamepad2, Keyboard, Play, Sparkles, Trophy, X, Zap } from "lucide-react";

const games = [
  { id: "sky", title: "Phoenix: Sky Hunter", genre: "ARCADE · SURVIVAL", description: "Fly through the ancient skies, collect treasures, dodge obstacles and survive the Inferno.", src: "/games/phoenix-coin/index.html?embed=1", keys: "WASD / ARROWS · P TO PAUSE", emblem: "🔥", tag: "PHOENIX ORIGINAL", featured: true },
  { id: "vighnaharta", title: "Vighnaharta Run 2D", genre: "2D RUNNER · ADVENTURE", description: "Run, jump and explore in your own Vighnaharta adventure. Best played in landscape mode.", src: "/games/vighnaharta-run2d/index.html?embed=1", keys: "KEYBOARD / TOUCH · LANDSCAPE", emblem: "🐘", tag: "YOUR ORIGINAL GAME", featured: false },
];

export default function ArcadePage() {
  const [activeGame, setActiveGame] = useState<(typeof games)[number] | null>(null);
  return (
    <main className="pin-arcade-page">
      <div className="pin-arcade-shell">
        <header className="pin-arcade-topbar">
          <Link href="/" className="pin-arcade-back"><ArrowLeft size={15}/> Back to Home</Link>
          <div className="pin-arcade-top-status"><span className="pin-arcade-status-dot"/> PHOENIX GAME ZONE</div>
        </header>
        <section className="pin-arcade-hero">
          <div className="pin-arcade-hero-copy">
            <div className="pin-arcade-eyebrow"><Gamepad2 size={14}/> THE ARCADE <span>•</span> YOUR PLAYGROUND</div>
            <h1>Bored? <em>Let&apos;s play.</em></h1>
            <p>Your games, your rules. Pick a challenge, chase a high score, and come back stronger.</p>
            <div className="pin-arcade-hero-meta"><span><Zap size={13}/> INSTANT PLAY</span><span><Trophy size={13}/> BEAT YOUR BEST</span><span><Sparkles size={13}/> MORE GAMES SOON</span></div>
          </div>
          <div className="pin-arcade-hero-art" aria-hidden="true"><div className="pin-arcade-orbit pin-arcade-orbit-one"/><div className="pin-arcade-orbit pin-arcade-orbit-two"/><div className="pin-arcade-flame"><Flame size={66}/></div><span className="pin-arcade-art-label">RISE • PLAY • REPEAT</span></div>
        </section>
        <section className="pin-arcade-library">
          <div className="pin-arcade-section-heading"><div><span className="pin-arcade-section-kicker">CHOOSE YOUR CHALLENGE</span><h2>Your games</h2></div><span className="pin-arcade-count">02 <i>/ 02</i></span></div>
          <div className="pin-arcade-game-grid">
            {games.map((game) => <article className="pin-arcade-game-card" key={game.id}>
              <div className={`pin-arcade-game-art ${game.id === "vighnaharta" ? "is-vighnaharta" : ""}`}>
                <span className="pin-arcade-game-art-tag">{game.tag}</span><div className="pin-arcade-game-emblem">{game.emblem}</div><span className="pin-arcade-game-art-title">{game.id === "sky" ? "SKY HUNTER" : "VIGHNAHARTA RUN"}</span>
              </div>
              <div className="pin-arcade-game-info">
                <div className="pin-arcade-game-info-copy"><span className="pin-arcade-game-label">{game.genre}</span><h3>{game.title}</h3><p>{game.description}</p><div className="pin-arcade-game-tags"><span><Keyboard size={13}/>{game.keys}</span></div></div>
                <button className="pin-arcade-play" onClick={() => setActiveGame(game)}><Play size={15} fill="currentColor"/> Play game</button>
              </div>
            </article>)}
          </div>
          <div className="pin-arcade-coming-soon"><div className="pin-arcade-coming-icon"><Gamepad2 size={19}/></div><div><strong>Your next game goes here</strong><p>New mini-games you build can be added to this arcade.</p></div><span>COMING SOON</span></div>
          <p className="pin-arcade-footnote">Games open inside Phoenix. Progress stays in this browser unless a game says otherwise.</p>
        </section>
      </div>
      {activeGame && <div className="pin-arcade-modal" role="dialog" aria-modal="true" aria-label={activeGame.title}>
        <div className="pin-arcade-modal-head"><div><span>NOW PLAYING</span><strong>{activeGame.emblem} {activeGame.title}</strong></div><button onClick={() => setActiveGame(null)}><X size={18}/> Close game</button></div>
        <iframe title={activeGame.title} src={activeGame.src} allow="autoplay; fullscreen" />
      </div>}
    </main>
  );
}
