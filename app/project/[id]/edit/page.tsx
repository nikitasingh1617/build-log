"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import OpenSourceHelp from "@/app/components/OpenSourceHelp";
import { createClient } from "@/lib/supabase/client";

const fields = [
  ["title", "Project title", 80], ["tagline", "One-line description", 160], ["description", "Description", 3000],
  ["github_repo_url", "Repository link", 300], ["live_demo_url", "Live demo link", 300],
  ["collab_status", "Collaborators", 10], ["video_url", "Demo video link (YouTube, Loom, Drive or MP4)", 300], ["readme_url", "README link", 300],
] as const;

export default function EditProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [row, setRow] = useState<Record<string, string | null> | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [image, setImage] = useState<File | null>(null);
  const [message, setMessage] = useState("Loading…");
  const [busy, setBusy] = useState(false);
  const [repoInfo, setRepoInfo] = useState<{ full_name: string; default_branch: string; license: { name: string; spdx_id: string } | null } | null>(null);
  const [openSource, setOpenSource] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
      if (error || !data || data.author_id !== user?.id) return setMessage(error?.message || "Only the project owner can edit this project.");
      setRow(data);
      setForm(Object.fromEntries(fields.map(([key]) => [key, data[key] || ""])));
      setMessage("");
      setOpenSource(data.sharing_mode === "open_source");
      const name = data.github_repo_url?.match(/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
      if (name) await fetch(`https://api.github.com/repos/${name}`).then((res) => (res.ok ? res.json() : null)).then(setRepoInfo).catch(() => undefined);
    })();
  }, [id]);

  // Columns added by a migration are only offered once they exist.
  const shown = fields.filter(([key]) => row && key in row);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!row) return;
    const bad = shown.find(([key]) => key.endsWith("_url") && form[key].trim() && !/^https?:\/\//i.test(form[key].trim()));
    if (bad) return setMessage(`${bad[1]} must start with https://`);
    if (image && (!image.type.startsWith("image/") || image.size > 5 * 1024 * 1024)) return setMessage("Choose an image under 5 MB.");
    setBusy(true);
    setMessage("");
    const supabase = createClient();
    const changes: Record<string, string | null> = Object.fromEntries(shown.map(([key]) => [key, form[key].trim() || (key === "title" || key === "description" ? "" : null)]));
    // Only touch the sharing mode when the owner changed it.
    if (openSource !== (row.sharing_mode === "open_source")) {
      changes.sharing_mode = openSource ? "open_source" : "showcase";
      if (openSource && repoInfo?.license) {
        changes.github_license_name = repoInfo.license.name;
        changes.github_license_spdx_id = repoInfo.license.spdx_id;
      }
    }
    if (image) {
      const path = `${row.author_id}/${crypto.randomUUID()}.${image.name.split(".").pop()?.toLowerCase() || "jpg"}`;
      const { error } = await supabase.storage.from("project-images").upload(path, image, { contentType: image.type });
      if (error) { setBusy(false); return setMessage(error.message); }
      changes.thumbnail_url = supabase.storage.from("project-images").getPublicUrl(path).data.publicUrl;
    }
    const { error } = await supabase.from("projects").update(changes).eq("id", id).select("id").single();
    if (error) { setBusy(false); return setMessage(error.message); }
    router.push(`/project/${id}`);
  }

  return (
    <main className="pin-page"><section className="pin-page-inner">
      <h1 className="pin-heading">Edit project</h1>
      {message && <p role="status" className="pin-state">{message}</p>}
      {row && (
        <form className="pin-panel pin-form" onSubmit={save}>
          {shown.map(([key, label, max]) => (
            <label key={key}>{label}
              {key === "collab_status"
                ? <select value={form[key] === "open" ? "open" : "closed"} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
                    <option value="open">Open to collaborators</option>
                    <option value="closed">Not looking for collaborators</option>
                  </select>
                : key === "description"
                ? <textarea rows={6} maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                : <input required={key === "title"} maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
            </label>
          ))}
          <label>Sharing
            <select value={openSource ? "open_source" : "showcase"} onChange={(e) => setOpenSource(e.target.value === "open_source")}>
              <option value="showcase">Showcase</option>
              <option value="open_source" disabled={!repoInfo?.license && row.sharing_mode !== "open_source"}>Open source{!repoInfo?.license ? " (needs a license)" : ""}</option>
            </select>
          </label>
          {repoInfo && !repoInfo.license && <OpenSourceHelp fullName={repoInfo.full_name} branch={repoInfo.default_branch} onLicensed={(license) => { setRepoInfo({ ...repoInfo, license }); setOpenSource(true); }} />}
          <label>New cover image<input type="file" accept="image/*" onChange={(e) => setImage(e.target.files?.[0] || null)} /></label>
          <button className="pin-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
          <Link href={`/project/${id}`}>Cancel</Link>
        </form>
      )}
    </section></main>
  );
}
