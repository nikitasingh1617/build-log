"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Mode = "loading" | "enroll" | "verify";

export default function MfaPage() {
  const supabase = useMemo(() => createClient(), []);
  const started = useRef(false);

  const [mode, setMode] = useState<Mode>("loading");
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const init = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        // Not signed in with GitHub at all -> back to the homepage.
        if (!user) {
          window.location.replace("/");
          return;
        }

        const { data: aal } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

        // Already verified in this session.
        if (aal?.currentLevel === "aal2") {
          window.location.replace("/");
          return;
        }

        const { data: factors, error: listError } =
          await supabase.auth.mfa.listFactors();
        if (listError) throw listError;

        // The user already set up an authenticator app: just ask for the code.
        const verifiedFactor = factors?.totp?.[0];
        if (verifiedFactor) {
          setFactorId(verifiedFactor.id);
          setMode("verify");
          return;
        }

        // First time: remove half-finished setups, then start a fresh one.
        for (const f of factors?.all ?? []) {
          if (f.status === "unverified") {
            await supabase.auth.mfa.unenroll({ factorId: f.id });
          }
        }

        const { data: enrolled, error: enrollError } =
          await supabase.auth.mfa.enroll({
            factorType: "totp",
            issuer: "Build Log",
            friendlyName: `Build Log ${Date.now()}`,
          });
        if (enrollError) throw enrollError;

        setFactorId(enrolled.id);
        setQrCode(enrolled.totp.qr_code);
        setSecret(enrolled.totp.secret);
        setMode("enroll");
      } catch (err: any) {
        console.error("MFA setup failed:", err);
        setError(err?.message || "Could not start verification. Please try again.");
        setMode("verify");
      }
    };

    init();
  }, [supabase]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;

    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    if (!factorId) {
      setError("Verification is not ready yet. Please reload the page.");
      return;
    }

    setBusy(true);
    setError("");

    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code,
    });

    if (verifyError) {
      setBusy(false);
      setCode("");
      setError(verifyError.message || "That code was not correct. Try again.");
      return;
    }

    // Full reload so the server sees the upgraded (aal2) session cookies.
    window.location.replace("/");
  };

  const handleCancel = async () => {
    await supabase.auth.signOut({ scope: "local" });
    window.location.replace("/");
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b0b10] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-6 shadow-xl">
        <h1 className="text-2xl font-extrabold">Verify it&apos;s you</h1>

        {mode === "loading" && (
          <p className="mt-4 text-sm text-white/70">Checking your session...</p>
        )}

        {mode === "enroll" && (
          <div className="mt-4 space-y-4 text-sm text-white/80">
            <p>
              Set up two-step verification. Scan this QR code with an
              authenticator app (Google Authenticator, Authy, Microsoft
              Authenticator, 1Password...), then enter the 6-digit code.
            </p>
            {qrCode && (
              <img
                src={qrCode}
                alt="QR code for your authenticator app"
                className="mx-auto h-48 w-48 rounded-xl bg-white p-2"
              />
            )}
            {secret && (
              <p className="break-all rounded-xl bg-black/40 p-3 font-mono text-xs">
                Can&apos;t scan? Enter this key manually: {secret}
              </p>
            )}
          </div>
        )}

        {mode === "verify" && !error && (
          <p className="mt-4 text-sm text-white/70">
            Enter the 6-digit code from your authenticator app to finish
            signing in.
          </p>
        )}

        {mode !== "loading" && (
          <form onSubmit={handleVerify} className="mt-5 space-y-3">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              aria-label="6-digit code"
              className="w-full rounded-xl border border-white/20 bg-black/40 px-4 py-3 text-center text-2xl tracking-[0.4em] text-white outline-none focus:border-white/60"
            />
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="w-full rounded-xl bg-white px-4 py-3 text-sm font-bold text-black disabled:opacity-50"
            >
              {busy ? "Verifying..." : "Verify and continue"}
            </button>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300"
          >
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleCancel}
          className="mt-5 w-full text-center text-xs font-semibold text-white/60 underline"
        >
          Cancel and sign out
        </button>
      </div>
    </main>
  );
}
