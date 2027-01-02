// One cover per project, the same on every page. A project's own thumbnail wins; without one, a photo
// matching the project is fetched (app/api/cover). Drawn artwork is the fallback if that fails.

const palettes: [string, string, string, string][] = [
  ["#2a0f0d", "#8f2a22", "#e0672f", "#f6c66b"],
  ["#171006", "#6e4a16", "#d99b37", "#ffe3a6"],
  ["#07201d", "#0f5e55", "#2fae8f", "#c9f2d9"],
  ["#0b1430", "#27408f", "#5b86e5", "#cfe0ff"],
  ["#1d0b2b", "#5a2382", "#a85cd6", "#f2d4ff"],
  ["#2b0a1c", "#8c1f4f", "#e0527f", "#ffd1dd"],
  ["#0f1a0b", "#3f6b22", "#8fbf3f", "#eaf7c4"],
  ["#071d2b", "#0e5a7d", "#2aa7c9", "#c8f1fb"],
  ["#23140a", "#8a3f12", "#e8862f", "#ffdcb0"],
  ["#111216", "#3a3f4f", "#8b93a8", "#eef0f6"],
];

function random(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<string, string>();

export function generatedCover(seed: string): string {
  const hit = cache.get(seed);
  if (hit) return hit;
  const r = random(seed);
  const n = (min: number, max: number) => Math.round(min + r() * (max - min));
  const [bg, mid, hot, soft] = palettes[n(0, palettes.length - 1)];
  const many = <T,>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i)).join("");
  const motif = n(0, 6);
  let art = "";
  if (motif === 0) { // orbits
    const x = n(220, 580), y = n(80, 370);
    art = many(5, (i) => `<circle cx="${x}" cy="${y}" r="${60 + i * n(42, 62)}" fill="none" stroke="${i % 2 ? hot : soft}" stroke-opacity="${0.55 - i * 0.08}" stroke-width="${n(1, 3)}"/>`)
      + `<circle cx="${x}" cy="${y}" r="${n(36, 62)}" fill="${hot}"/><circle cx="${x + n(90, 150)}" cy="${y - n(20, 90)}" r="${n(10, 22)}" fill="${soft}"/>`;
  } else if (motif === 1) { // ridges
    art = many(4, (i) => {
      const y = 170 + i * 70;
      return `<path d="M0 ${y + n(-40, 40)} C ${n(120, 260)} ${y - n(30, 150)}, ${n(330, 480)} ${y + n(30, 130)}, 800 ${y + n(-70, 40)} V450 H0Z" fill="${i % 2 ? mid : hot}" fill-opacity="${0.38 + i * 0.16}"/>`;
    }) + `<circle cx="${n(120, 680)}" cy="${n(70, 150)}" r="${n(34, 66)}" fill="${soft}" fill-opacity=".9"/>`;
  } else if (motif === 2) { // prisms
    art = many(7, () => {
      const x = n(40, 760), y = n(40, 410), s = n(60, 180);
      return `<path d="M${x} ${y - s} L${x + n(40, s)} ${y + s / 2} L${x - n(40, s)} ${y + s / 3}Z" fill="${r() > 0.5 ? hot : mid}" fill-opacity="${(n(25, 70) / 100).toFixed(2)}" stroke="${soft}" stroke-opacity=".35"/>`;
    });
  } else if (motif === 3) { // skyline
    art = many(12, (i) => {
      const h = n(70, 330);
      return `<rect x="${40 + i * 61}" y="${450 - h}" width="${n(30, 48)}" height="${h}" rx="12" fill="${i % 3 === 0 ? hot : mid}" fill-opacity="${(n(50, 95) / 100).toFixed(2)}"/>`;
    }) + `<circle cx="${n(100, 700)}" cy="${n(60, 130)}" r="${n(22, 44)}" fill="${soft}"/>`;
  } else if (motif === 4) { // constellation
    const points = Array.from({ length: n(11, 17) }, () => [n(50, 750), n(50, 400)]);
    art = `<path d="M${points.map((p) => p.join(" ")).join(" L")}" fill="none" stroke="${soft}" stroke-opacity=".35" stroke-width="1.5"/>`
      + points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? n(14, 26) : n(4, 9)}" fill="${i % 4 === 0 ? hot : soft}"/>`).join("");
  } else if (motif === 5) { // tiles
    art = many(6 * 4, (i) => {
      const x = 76 + (i % 6) * 112, y = 17 + Math.floor(i / 6) * 106;
      if (r() < 0.45) return "";
      return `<rect x="${x}" y="${y}" width="92" height="92" rx="${r() > 0.6 ? 46 : 16}" fill="${[mid, hot, soft][n(0, 2)]}" fill-opacity="${(n(28, 85) / 100).toFixed(2)}"/>`;
    });
  } else { // ribbons
    art = many(6, (i) => `<path d="M-40 ${n(20, 430)} C ${n(150, 300)} ${n(-80, 500)}, ${n(450, 620)} ${n(-60, 520)}, 840 ${n(20, 430)}" fill="none" stroke="${[hot, soft, mid][i % 3]}" stroke-width="${n(6, 34)}" stroke-linecap="round" stroke-opacity="${(n(35, 85) / 100).toFixed(2)}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${mid}"/></linearGradient><radialGradient id="l" cx="${n(10, 90)}%" cy="${n(0, 60)}%" r="70%"><stop offset="0" stop-color="${hot}" stop-opacity=".55"/><stop offset="1" stop-color="${hot}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="url(#g)"/><rect width="800" height="450" fill="url(#l)"/>${art}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  cache.set(seed, uri);
  return uri;
}

export const projectCover = (project: { id: string; thumbnail_url?: string | null }) =>
  project.thumbnail_url || `/api/cover/${project.id}`;
