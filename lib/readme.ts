// Pulls a short description and a demo link out of a public repository's README.
export async function readReadme(fullName: string) {
  const res = await fetch(`https://api.github.com/repos/${fullName}/readme`, { headers: { Accept: "application/vnd.github.raw+json" } });
  if (!res.ok) return { description: "", demo: "" };
  const text = (await res.text()).replace(/```[\s\S]*?```|<!--[\s\S]*?-->/g, "");

  const paragraph = text.split(/\r?\n\s*\r?\n/)
    .map((block) => block.split(/\r?\n/).filter((line) => !/^\s*([#>|<!=]|[-*+] |\d+\. |\[!|---)/.test(line)).join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>|[*_`]/g, "").trim())
    .find((block) => block.length > 30) || "";

  // Only a line that says it is a demo or live site counts, so badges and docs links are skipped.
  const demo = text.split(/\r?\n/)
    .filter((line) => /\b(live|demo|deployed|website|try it)\b/i.test(line))
    .flatMap((line) => line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").match(/https?:\/\/[^\s)<>"'\]]+/g) ?? [])
    .find((url) => !/shields\.io|github\.com|githubusercontent|youtu|loom\.com|localhost/i.test(url)) || "";

  return { description: paragraph.slice(0, 1000), demo: demo.replace(/[.,]+$/, "") };
}
