"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Flame, Gamepad2, Keyboard, Play,
  Sparkles, Trophy, X, Zap, Search,
} from "lucide-react";

const games = [
  {
    id: "sky",
    title: "Phoenix: Sky Hunter",
    genre: "ARCADE · SURVIVAL",
    category: "Action",
    description: "Take flight, gather fire coins, dodge danger and build your highest score.",
    src: "/games/phoenix-coin/index.html?embed=1",
    keys: "ARROWS / WASD",
    emblem: "🔥",
    art: "sky",
    tag: "PHOENIX ORIGINAL",
    featured: true,
    players: "1 PLAYER",
  },
  {
    id: "vighnaharta",
    title: "Vighnaharta Run 2D",
    genre: "RUNNER · ADVENTURE",
    category: "Action",
    description: "A colourful side-scrolling adventure with obstacles, coins and unlockables.",
    src: "/games/vighnaharta-run2d/index.html?embed=1",
    keys: "KEYBOARD / TOUCH",
    emblem: "🐘",
    art: "run",
    tag: "ORIGINAL ADVENTURE",
    players: "1 PLAYER",
  },
  {
    id: "memory",
    title: "Memory Match",
    genre: "BRAIN · PUZZLE",
    category: "Puzzle",
    description: "Flip the cards, find every matching pair and beat the clock with fewer moves.",
    src: "/games/phoenix-memory/index.html",
    keys: "TAP / CLICK",
    emblem: "🧠",
    art: "memory",
    tag: "QUICK PLAY",
    players: "1 PLAYER",
  },
  {
    id: "reflex",
    title: "Reflex Rush",
    genre: "REACTION · SKILL",
    category: "Skill",
    description: "Wait for the signal, hit at the perfect moment and test your reaction speed.",
    src: "/games/phoenix-reflex/index.html",
    keys: "TAP / CLICK",
    emblem: "⚡",
    art: "reflex",
    tag: "SPEED TEST",
    players: "1 PLAYER",
  },
  {
    id: "2048",
    title: "Phoenix 2048",
    genre: "NUMBER · STRATEGY",
    category: "Puzzle",
    description: "Slide, combine and climb toward the 2048 tile without filling the board.",
    src: "/games/phoenix-2048/index.html",
    keys: "ARROWS / SWIPE",
    emblem: "🔢",
    art: "tiles",
    tag: "CLASSIC PUZZLE",
    players: "1 PLAYER",
  },
];

const categories = ["All games", "Action", "Puzzle", "Skill"];

export default function ArcadePage() {
  const [activeGame, setActiveGame] = useState<(typeof games)[number] | null>(null);
  const [category, setCategory] = useState("All games");
  const [search, setSearch] = useState("");
  const filteredGames = useMemo(() => games.filter((game) => {
    const categoryMatch = category === "All games" || game.category === category;
    const searchMatch = `${game.title} ${game.genre} ${game.description}`.toLowerCase().includes(search.toLowerCase());
    return categoryMatch && searchMatch;
  }), [category, search]);

  return (
    <main className="phoenix-arcade-v2">
      <div className="phoenix-arcade-v2-shell">
        <header className="phoenix-arcade-v2-topbar">
          <Link href="/" className="phoenix-arcade-v2-back"><ArrowLeft size={15} /> Phoenix Hub</Link>
          <div className="phoenix-arcade-v2-live"><span /> PHOENIX ARCADE</div>
        </header>

        <section className="phoenix-arcade-v2-hero">
          <div className="phoenix-arcade-v2-hero-copy">
            <div className="phoenix-arcade-v2-kicker"><Gamepad2 size={14} /> YOUR NEXT HIGH SCORE STARTS HERE</div>
            <h1>Play something <em>legendary.</em></h1>
            <p>Original adventures, quick-fire challenges and brain-teasing mini games. Pick a game and jump straight in.</p>
            <div className="phoenix-arcade-v2-stats">
              <span><Gamepad2 size={14} /><b>{games.length}</b> PLAYABLE GAMES</span>
              <span><Zap size={14} /> INSTANT PLAY</span>
              <span><Trophy size={14} /> CHASE YOUR BEST</span>
            </div>
          </div>
          <div className="phoenix-arcade-v2-hero-mark" aria-hidden="true">
            <div className="phoenix-arcade-v2-ring ring-a" />
            <div className="phoenix-arcade-v2-ring ring-b" />
            <div className="phoenix-arcade-v2-phoenix">🔥</div>
            <span>RISE · PLAY · REPEAT</span>
          </div>
        </section>

        <section className="phoenix-arcade-v2-library">
          <div className="phoenix-arcade-v2-library-head">
            <div><span className="phoenix-arcade-v2-overline">THE GAME LIBRARY</span><h2>Choose your game</h2></div>
            <label className="phoenix-arcade-v2-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a game..." aria-label="Find a game" /></label>
          </div>
          <div className="phoenix-arcade-v2-filters" role="group" aria-label="Filter games">
            {categories.map((item) => <button key={item} className={category === item ? "is-active" : ""} onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <div className="phoenix-arcade-v2-grid">
            {filteredGames.map((game) => (
              <article className={`phoenix-arcade-v2-card art-${game.art}`} key={game.id}>
                <div className="phoenix-arcade-v2-art">
                  <span className="phoenix-arcade-v2-art-tag">{game.tag}</span>
                  <div className="phoenix-arcade-v2-art-emblem">{game.emblem}</div>
                  <div className="phoenix-arcade-v2-art-name">{game.title}</div>
                  {game.featured && <span className="phoenix-arcade-v2-featured"><Sparkles size={11} /> FEATURED</span>}
                </div>
                <div className="phoenix-arcade-v2-card-body">
                  <div className="phoenix-arcade-v2-card-meta"><span>{game.genre}</span><span>{game.players}</span></div>
                  <h3>{game.title}</h3>
                  <p>{game.description}</p>
                  <div className="phoenix-arcade-v2-card-bottom">
                    <span><Keyboard size={13} /> {game.keys}</span>
                    <button onClick={() => setActiveGame(game)}><Play size={14} fill="currentColor" /> Play</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {filteredGames.length === 0 && <div className="phoenix-arcade-v2-empty">No games match that search. Try another title or category.</div>}
          <div className="phoenix-arcade-v2-note"><span><Flame size={14} /> BUILT FOR THE PHOENIX COMMUNITY</span><span>More games can be added to this library as they are released.</span></div>
        </section>
      </div>

      {activeGame && (
        <div className="phoenix-arcade-v2-modal" role="dialog" aria-modal="true" aria-label={activeGame.title}>
          <header className="phoenix-arcade-v2-modal-head">
            <div className="phoenix-arcade-v2-modal-title"><span>NOW PLAYING</span><strong>{activeGame.emblem} {activeGame.title}</strong></div>
            <button onClick={() => setActiveGame(null)} aria-label="Close game"><X size={17} /> Back to arcade</button>
          </header>
          <iframe title={activeGame.title} src={activeGame.src} allow="autoplay; fullscreen" />
        </div>
      )}
    </main>
  );
}
