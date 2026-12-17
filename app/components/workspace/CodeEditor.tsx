"use client";

import { useEffect, useMemo } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { oneDark } from "@codemirror/theme-one-dark";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";

export function languageFor(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = { ts: "TypeScript", tsx: "TSX", js: "JavaScript", jsx: "JSX", py: "Python", html: "HTML", css: "CSS", scss: "SCSS", json: "JSON", md: "Markdown", yml: "YAML", yaml: "YAML", sql: "SQL", sh: "Shell", rs: "Rust", go: "Go", java: "Java", c: "C", cpp: "C++" };
  return map[ext || ""] || "Plain text";
}

function extensionsFor(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "ts": return [javascript({ typescript: true })];
    case "tsx": return [javascript({ typescript: true, jsx: true })];
    case "js": return [javascript()];
    case "jsx": return [javascript({ jsx: true })];
    case "py": return [python()];
    case "html": case "htm": return [html()];
    case "css": case "scss": return [css()];
    case "json": return [json()];
    case "md": case "mdx": return [markdown()];
    default: return [];
  }
}

export default function CodeEditor({ path, value, onChange, projectId, readOnly = false }: { path: string; value: string; onChange: (v: string) => void; projectId?: string; readOnly?: boolean }) {
  const extensions = useMemo(() => extensionsFor(path), [path]);
  useEffect(() => {
    if (!projectId || readOnly) return;
    const timer = window.setTimeout(() => {
      void fetch("/api/workspace/terminal/sync", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "write", projectId, path, content: value }),
      }).catch(() => undefined);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [projectId, path, value, readOnly]);
  return <div className="pin-ide-editor-wrap">
    <div className="pin-ide-editor-meta"><span>{path}</span><span>{languageFor(path)} · {value.length.toLocaleString()} characters</span></div>
    <div className="pin-codemirror"><CodeMirror value={value} height="100%" theme={oneDark} extensions={extensions} onChange={onChange} editable={!readOnly} basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true, bracketMatching: true, autocompletion: true, indentOnInput: true }} /></div>
  </div>;
}
