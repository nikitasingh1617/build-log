"use client";
import { useEffect, useRef } from "react";

// `html` is GitHub's own rendered and sanitised README (application/vnd.github.html+json).
export default function ReadmeView({ html, repoUrl }: { html: string; repoUrl: string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    root.innerHTML = html;
    // GitHub already sanitises this HTML; strip anything executable again as a second layer.
    root.querySelectorAll("script,iframe,object,embed,style,form,link,meta,base").forEach((node) => node.remove());
    root.querySelectorAll("*").forEach((node) => {
      for (const attr of [...node.attributes]) {
        if (/^on/i.test(attr.name) || (/^(href|src|xlink:href|action|formaction)$/i.test(attr.name) && /^\s*(javascript|data|vbscript):/i.test(attr.value))) node.removeAttribute(attr.name);
      }
    });
    const base = repoUrl.replace(/\.git$|\/$/g, "");

    // Repository-relative paths must point back to GitHub, not to this site.
    root.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href") || "";
      if (href.startsWith("#")) {
        a.addEventListener("click", (event) => {
          event.preventDefault();
          const id = href.slice(1);
          root.querySelector(`[id="user-content-${CSS.escape(id)}"], [id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
        });
        return;
      }
      a.setAttribute("href", new URL(href.replace(/^\//, ""), `${base}/blob/HEAD/`).href);
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noreferrer");
    });
    root.querySelectorAll("img[src]").forEach((img) => {
      img.setAttribute("src", new URL((img.getAttribute("src") || "").replace(/^\//, ""), `${base}/raw/HEAD/`).href);
    });

    root.querySelectorAll("pre").forEach((pre) => {
      const wrap = document.createElement("div");
      wrap.className = "pin-code";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Copy";
      button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(pre.textContent || "");
          button.textContent = "Copied";
        } catch {
          button.textContent = "Copy failed";
        }
        setTimeout(() => (button.textContent = "Copy"), 1500);
      });
      pre.replaceWith(wrap);
      wrap.append(pre, button);
    });
  }, [html, repoUrl]);

  return <div ref={box} className="pin-readme" />;
}
