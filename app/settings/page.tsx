"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { applyTheme, useTheme } from "@/lib/theme";
import { ArrowUpRight, Check, LogOut, Moon, Sun } from "lucide-react";
import { forgetPush } from "@/lib/push-client";
import NotificationPreferences from "../components/NotificationPreferences";

const fields = [["full_name", "Full name"], ["campus", "Campus"], ["bio", "Bio"]] as const;
type Profile = { id: string; username: string } & Partial<Record<(typeof fields)[number][0], string | null>>;

export default function SettingsPage() {
  const theme = useTheme();
  const router = useRouter();
  const [state, setState] = useState<"loading" | "guest" | "ready">("loading");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return setState("guest");
      setEmail(user.email || "");
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (error) setMessage(error.message);
      if (data) {
        setProfile(data as Profile);
        setForm(Object.fromEntries(fields.map(([key]) => [key, data[key] || ""])));
      }
      setState("ready");
    });
  }, []);

  // Only offer columns that exist on this database's profile row.
  const editable = fields.filter(([key]) => profile && key in profile);

  async function save() {
    if (!profile) return;
    setBusy(true);
    setMessage("");
    const changes = Object.fromEntries(editable.map(([key]) => [key, form[key].trim() || null]));
    const { error } = await createClient().from("profiles").update(changes).eq("id", profile.id).select("id").single();
    setMessage(error ? error.message : "Profile saved.");
    setBusy(false);
  }

  async function signOut(scope: "local" | "global") {
    setBusy(true);
    await forgetPush();
    const { error } = await createClient().auth.signOut({ scope });
    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <main className="pin-page"><section className="pin-page-inner">
      <h1 className="pin-heading">Settings</h1>
      <p className="pin-lede">Manage your appearance, profile and sessions.</p>
      {message && <p role="status" className="pin-state">{message}</p>}

      <section className="pin-panel pin-settings-panel">
        <div className="pin-panel-head"><div><h2>Appearance</h2><p>Applies to every page.</p></div></div>
        <div className="pin-theme-options">
          {([["dark", "Obsidian", Moon], ["light", "Ivory", Sun]] as const).map(([value, label, Icon]) => (
            <button type="button" key={value} aria-pressed={theme === value} className={theme === value ? "selected" : ""} onClick={() => applyTheme(value)}>
              <Icon size={19} /><strong>{label}</strong><small>{value === "dark" ? "Dark" : "Light"} appearance</small>{theme === value && <Check size={16} />}
            </button>
          ))}
        </div>
      </section>

      <NotificationPreferences />

      <section className="pin-panel pin-settings-panel">
        <div className="pin-panel-head"><div><h2>Profile</h2><p>The public details other builders see.</p></div></div>
        {state === "loading" ? <p className="pin-state">Loading your profile…</p>
          : state === "guest" ? <Link className="pin-settings-link" href="/auth">Sign in to edit your profile <ArrowUpRight size={16} /></Link>
          : !profile ? <p className="pin-state">No profile was found for this account.</p>
          : <div className="pin-form">
              {editable.map(([key, label]) => (
                <label key={key}>{label}
                  {key === "bio"
                    ? <textarea rows={3} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                    : <input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
                </label>
              ))}
              <button type="button" className="pin-primary" onClick={save} disabled={busy}>Save profile</button>
              <Link className="pin-settings-link" href={`/profile/${encodeURIComponent(profile.username)}`}>View public profile <ArrowUpRight size={16} /></Link>
            </div>}
      </section>

      {state === "ready" && (
        <section className="pin-panel pin-settings-panel">
          <div className="pin-panel-head"><div><h2>Account</h2><p>{email ? `Signed in as ${email}` : "Signed in with GitHub"}</p></div></div>
          <button type="button" className="pin-logout" onClick={() => signOut("local")} disabled={busy}><LogOut size={17} />Sign out on this device</button>
          <button type="button" className="pin-logout" onClick={() => signOut("global")} disabled={busy}><LogOut size={17} />Sign out on all devices</button>
        </section>
      )}
    </section></main>
  );
}
