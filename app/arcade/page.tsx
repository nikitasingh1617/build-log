import Link from "next/link";
import { ArrowLeft, Flame, Gamepad2, Keyboard, Sparkles, Trophy, Zap } from "lucide-react";

export default function ArcadePage() {
  return (
    <main className="pin-arcade-page">
      <div className="pin-arcade-shell">
        <header className="pin-arcade-topbar">
          <Link href="/" className="pin-arcade-back"><ArrowLeft size={15} /> Back to Home</Link>
          <div className="pin-arcade-top-status"><span className="pin-arcade-status-dot" /> PHOENIX GAME ZONE</div>
        </header>

        <section className="pin-arcade-hero">
          <div className="pin-arcade-hero-copy">
            <div className="pin-arcade-eyebrow"><Gamepad2 size={14} /> THE ARCADE <span>•</span> YOUR PLAYGROUND</div>
            <h1>Take a <em>break.</em><br />Make it legendary.</h1>
            <p>Your little corner of Phoenix for games built by you. Jump in, chase a high score, and come back stronger.</p>
            <div className="pin-arcade-hero-meta">
              <span><Zap size={13} /> INSTANT PLAY</span>
              <span><Trophy size={13} /> BEAT YOUR BEST</span>
              <span><Sparkles size={13} /> MORE GAMES SOON</span>
            </div>
          </div>
          <div className="pin-arcade-hero-art" aria-hidden="true">
            <div className="pin-arcade-orbit pin-arcade-orbit-one" />
            <div className="pin-arcade-orbit pin-arcade-orbit-two" />
            <div className="pin-arcade-flame"><Flame size={76} strokeWidth={1.2} /></div>
            <span className="pin-arcade-art-label">RISE • PLAY • REPEAT</span>
          </div>
        </section>

        <section className="pin-arcade-library">
          <div className="pin-arcade-section-heading">
            <div><span className="pin-arcade-section-kicker">CHOOSE YOUR CHALLENGE</span><h2>Featured game</h2></div>
            <span className="pin-arcade-count">01 <i>/ 01</i></span>
          </div>

          <article className="pin-arcade-game-card">
            <div className="pin-arcade-game-bar">
              <div className="pin-arcade-game-title"><span className="pin-arcade-game-icon"><Flame size={18} /></span><div><span className="pin-arcade-game-label">PHOENIX ORIGINAL</span><h3>Sky Hunter</h3></div></div>
              <span className="pin-arcade-feature-pill"><span /> FEATURED</span>
            </div>
            <div className="pin-arcade-frame-wrap">
              <iframe title="Phoenix: Sky Hunter" src="/games/phoenix-coin/index.html?embed=1" allow="autoplay" loading="eager" scrolling="no" />
            </div>
            <div className="pin-arcade-game-footer">
              <p>Fly through the ancient skies, collect treasures, dodge obstacles and survive the Inferno.</p>
              <div className="pin-arcade-controls"><span><Keyboard size={14} /> WASD / ARROWS</span><span><b>P</b> PAUSE</span><span>TOUCH + DRAG ON MOBILE</span></div>
            </div>
          </article>
          <div className="pin-arcade-coming-soon"><div className="pin-arcade-coming-icon"><Gamepad2 size={19} /></div><div><strong>Your next game goes here</strong><p>Every mini-game you build can have its own spot in this arcade.</p></div><span>COMING SOON</span></div>
          <p className="pin-arcade-footnote">Games run inside Phoenix. Progress is stored in this browser unless a game says otherwise.</p>
        </section>
      </div>
    </main>
  );
}
