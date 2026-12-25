import Link from "next/link";
import { ArrowLeft, Gamepad2, Flame } from "lucide-react";

export default function ArcadePage() {
  return (
    <main className="pin-arcade-page">
      <div className="pin-arcade-shell">
        <Link href="/" className="pin-arcade-back"><ArrowLeft size={16} /> Back to Phoenix</Link>
        <header className="pin-arcade-header">
          <div className="pin-arcade-mark"><Gamepad2 size={25} /></div>
          <div><span className="pin-arcade-kicker">A LITTLE BREAK FROM BUILDING</span><h1>Phoenix Arcade</h1><p>Your mini-game corner. More games made by you can land here.</p></div>
        </header>
        <section className="pin-arcade-feature">
          <div className="pin-arcade-game-copy">
            <span className="pin-arcade-tag"><Flame size={13} /> FEATURED GAME</span>
            <h2>Phoenix: Sky Hunter</h2>
            <p>Fly through the ancient skies, collect treasures, dodge obstacles and survive the Inferno.</p>
            <div className="pin-arcade-controls"><span>⌨ WASD / Arrow keys to fly</span><span>P to pause</span><span>Touch and drag on mobile</span></div>
          </div>
          <div className="pin-arcade-frame-wrap">
            <iframe title="Phoenix: Sky Hunter game" src="/games/phoenix-coin/index.html" allow="autoplay" loading="eager" />
          </div>
        </section>
        <p className="pin-arcade-footnote">Games run inside Phoenix. Your game progress is local to this browser unless a game says otherwise.</p>
      </div>
    </main>
  );
}
