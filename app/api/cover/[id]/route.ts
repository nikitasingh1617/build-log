import { coverQuery } from "@/lib/cover-topics";
import { generatedCover } from "@/lib/project-cover";

// A photo for a project that has no image of its own. The search is built from the project's words and
// the pick from its id, so one project shows one photo everywhere. Searches are cached for 30 days per
// topic, which keeps well inside the free API limits. Anything that fails falls back to drawn artwork.
const MONTH = 60 * 60 * 24 * 30;
const hash = (text: string) => [...text].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

async function json(url: string, headers: Record<string, string>, revalidate = MONTH) {
  const response = await fetch(url, { headers, next: { revalidate }, signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

async function pexels(query: string, seed: number): Promise<string | null> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return null;
  const data = await json(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=80`, { Authorization: key });
  const photos: { src?: { landscape?: string; large?: string } }[] = data.photos || [];
  const src = photos[seed % (photos.length || 1)]?.src;
  return src?.landscape || src?.large || null;
}

// Keyless fallback: public domain photos only, so no credit line is required per picture.
async function openverse(query: string, seed: number): Promise<string | null> {
  for (const source of ["&source=stocksnap,rawpixel,flickr", ""]) {
    const data = await json(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license=cc0,pdm&category=photograph&page_size=20${source}`, { "User-Agent": "PhoenixHub/1.0 (project covers)" });
    const results: { url?: string; width?: number; height?: number }[] = data.results || [];
    const wide = results.filter((r) => r.url?.startsWith("https://") && (!r.width || !r.height || r.width >= r.height));
    if (wide.length) return wide[seed % wide.length].url!;
  }
  return null;
}

function artwork(id: string) {
  const svg = decodeURIComponent(generatedCover(id).split(",")[1]);
  // Short cache, so a photo can still replace this once the search works again.
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300" } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    // Read as a visitor: only projects that are already public are ever looked up.
    const [project] = await json(`${base}/rest/v1/projects?id=eq.${id}&select=title,tagline,description,tags`, { apikey: anon!, Authorization: `Bearer ${anon}` }, 3600);
    if (!project) return artwork(id);
    const query = coverQuery(project), seed = hash(id);
    const url = (await pexels(query, seed).catch(() => null)) || (await openverse(query, seed));
    if (!url) return artwork(id);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000" } });
  } catch {
    return artwork(id);
  }
}
