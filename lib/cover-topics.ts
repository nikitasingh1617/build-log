// Turns a project's own words into a photo search, so a fetched cover matches what the project is about.
// Each entry is [pattern, search phrase]. The highest scoring pattern wins: title counts most, then tags.

const topics: [RegExp, string][] = [
  [/\b(recruit\w*|hiring|hire|resume|candidate|job board|jobs?|interview\w*|talent|career)\b/g, "job interview meeting"],
  [/\b(scam|phishing|fraud|security|cyber\w*|encrypt\w*|password|vault|privacy|firewall)\b/g, "cyber security lock"],
  [/\b(airfare|flights?|airline|airport|travel|trips?|itinerar\w*|tourism|hotel)\b/g, "airplane travel"],
  [/\b(voice|speech|audio|transcri\w*|keyboard|dictation|podcast)\b/g, "microphone recording"],
  [/\b(translat\w*|languages? learning|multilingual|hindi|english)\b/g, "books languages"],
  [/\b(car|racing|rally|driving|vehicle|traffic|transport)\b/g, "car on road"],
  [/\b(games?|gaming|arcade|unity|godot|unreal|multiplayer)\b/g, "video game controller"],
  [/\b(robot\w*|drone|automation)\b/g, "robot technology"],
  [/\b(arduino|raspberry|iot|embedded|sensor|circuit|electronics|hardware)\b/g, "circuit board electronics"],
  [/\b(health\w*|medical|doctor|patient|clinic|hospital)\b/g, "doctor stethoscope"],
  [/\b(fitness|workout|gym|running|yoga|sports?)\b/g, "fitness training"],
  [/\b(food|recipe|cook\w*|restaurant|kitchen|meal)\b/g, "cooking food kitchen"],
  [/\b(farm\w*|agri\w*|crop|soil|plant|garden)\b/g, "farm field crops"],
  [/\b(weather|climate|environment|carbon|energy|solar|sustainab\w*)\b/g, "solar panels landscape"],
  [/\b(financ\w*|money|budget|expense|payment|bank|invoice|trading|stocks?|crypto\w*|price)\b/g, "finance calculator money"],
  [/\b(shop\w*|store|e-?commerce|marketplace|cart|retail)\b/g, "online shopping"],
  [/\b(music|song|playlist|guitar|beats?)\b/g, "music studio headphones"],
  [/\b(video|film|movie|stream\w*|camera|photo\w*|reels?|animation|anime)\b/g, "film camera"],
  [/\b(story|stories|writing|blog|novel|journal|notes?|document\w*)\b/g, "notebook writing desk"],
  [/\b(learn\w*|educat\w*|course|student|quiz|school|college|study|tutor\w*)\b/g, "students studying library"],
  [/\b(chat\w*|messag\w*|social|community|forum|inbox)\b/g, "friends using smartphones"],
  [/\b(kanban|tasks?|todo|planner|planning|project management|board|productivity|calendar|workflow)\b/g, "sticky notes planning wall"],
  [/\b(editor|ide|compiler|developer|code|coding|devtools?|terminal|git\w*|api|sdk|framework|librar\w+)\b/g, "programming code screen"],
  [/\b(ai|ml|machine learning|neural|llm|gpt|chatbot|agent|vision|model)\b/g, "artificial intelligence technology"],
  [/\b(data|analytics|dashboard|charts?|statistics|visuali[sz]\w*|index)\b/g, "data charts screen"],
  [/\b(map\w*|location|gps|city|navigation)\b/g, "city map aerial"],
  [/\b(events?|hackathon|conference|ticket\w*|booking)\b/g, "conference audience"],
  [/\b(design|ui|ux|art|drawing|creative|figma|graphics?)\b/g, "designer workspace sketches"],
  [/\b(pets?|dog|cat|animal)\b/g, "pet dog"],
  [/\b(house|home|rent\w*|real estate|property)\b/g, "modern house interior"],
  [/\b(android|ios|mobile|flutter|react native|app)\b/g, "smartphone in hand"],
  [/\b(web\w*|site|portfolio|browser|frontend|backend|full.?stack)\b/g, "laptop website desk"],
];

export function coverQuery(project: { title?: string | null; tagline?: string | null; description?: string | null; tags?: string[] | null }) {
  const parts: [string, number][] = [
    [project.title || "", 5], [(project.tags || []).join(" "), 3],
    [project.tagline || "", 2], [project.description || "", 1],
  ];
  let best = "laptop desk workspace", score = 0;
  topics.forEach(([pattern, query], order) => {
    // Earlier topics are more specific, so they win ties and count a little more than general ones.
    const weight = order >= 22 ? 1 : 2;
    const total = parts.reduce((sum, [text, value]) => sum + new Set(text.toLowerCase().match(pattern)).size * value * weight, 0);
    if (total > score) { best = query; score = total; }
  });
  return best;
}
