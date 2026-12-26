"use client";
import { useState } from "react";

export type License = { name: string; spdx_id: string };

// Sends the owner to GitHub to add a license, then confirms GitHub can see it.
export default function OpenSourceHelp({ fullName, branch, onLicensed }: { fullName: string; branch: string; onLicensed: (license: License) => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function check() {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch(`https://api.github.com/repos/${fullName}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const license = (await res.json()).license;
      if (license) onLicensed({ name: license.name, spdx_id: license.spdx_id });
      else setNote("GitHub doesn't show a license yet. Make sure you committed it to the default branch, wait a minute and check again.");
    } catch {
      setNote("Could not reach GitHub. Please try again in a few minutes.");
    }
    setBusy(false);
  }

  return (
    <div className="pin-panel" style={{ marginTop: 12 }}>
      <b>To publish as open source, add a license on GitHub</b>
      <ol style={{ listStyle: "decimal", paddingLeft: 20, margin: "8px 0" }}>
        <li>Open the new license file with the button below.</li>
        <li>Click <b>Choose a license template</b> and pick one (MIT is a simple, permissive choice).</li>
        <li>Click <b>Review and submit</b>, then <b>Commit changes</b> directly to <b>{branch}</b>.</li>
        <li>Come back here and check again.</li>
      </ol>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <a className="pin-primary" href={`https://github.com/${fullName}/new/${encodeURIComponent(branch)}?filename=LICENSE`} target="_blank" rel="noreferrer">Add license on GitHub ↗</a>
        <button type="button" disabled={busy} onClick={() => void check()}>{busy ? "Checking…" : "I added it, check again"}</button>
      </div>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
