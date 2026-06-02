"use client";

import { useState } from "react";
import { useTurnkey } from "@turnkey/react-wallet-kit";

// Embedded passkey wallet onboarding (plan §4.2). Rendered only when Turnkey is
// configured (the provider is mounted conditionally in providers.tsx). Uses the
// headless hook so we control the UI. On success we hand the wallet address up to
// the caller to bind a session.
export function PasskeyAuth({
  onWallet,
}: {
  onWallet: (address: `0x${string}`, subOrgId?: string) => void;
}) {
  const tk = useTurnkey() as any;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      // handleLogin is idempotent: existing users log in, new users sign up,
      // creating a sub-organization + embedded Ethereum wallet.
      if (typeof tk.handleLogin === "function") {
        await tk.handleLogin();
      } else if (typeof tk.signUpWithPasskey === "function") {
        await tk.signUpWithPasskey();
      }
      // Resolve the embedded wallet's Ethereum address from the session.
      const wallets = tk.wallets ?? (await tk.fetchWallets?.()) ?? [];
      const account =
        wallets?.[0]?.accounts?.find((a: any) =>
          (a.addressFormat ?? "").includes("ETHEREUM"),
        ) ?? wallets?.[0]?.accounts?.[0];
      const address: string | undefined = account?.address;
      const subOrgId: string | undefined =
        tk.session?.organizationId ?? tk.organizationId;
      if (address) onWallet(address.toLowerCase() as `0x${string}`, subOrgId);
      else setErr("Could not resolve embedded wallet address.");
    } catch (e: any) {
      setErr(e?.message ?? "Passkey sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button className="btn-primary w-full" onClick={go} disabled={busy}>
        {busy ? "Setting up…" : "Continue with a passkey (recommended)"}
      </button>
      <p className="mt-2 text-center text-xs text-muted">
        No seed phrase. Secured by your device biometrics.
      </p>
      {err && <p className="mt-2 text-center text-xs text-down">{err}</p>}
    </div>
  );
}
