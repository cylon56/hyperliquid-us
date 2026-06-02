"use client";

import { useState } from "react";
import Link from "next/link";
import { useAccount, useConnect, useSignTypedData } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { TURNKEY_ENABLED, DEMO_MODE, builderFeePercent } from "@/lib/config";
import { approveBuilderFeeTypedData, approveAgentTypedData } from "@/lib/hyperliquid/actions";
import { api } from "@/lib/client/api";
import { useEligibility } from "@/hooks/useEligibility";
import { PasskeyAuth } from "./PasskeyAuth";

type Step = "connect" | "kyc" | "enable" | "done";

// Deterministic placeholder addresses for demo mode (valid 40-hex).
const DEMO_ADDRESS = "0x00000000000000000000000000000000deadbeef" as const;
const DEMO_AGENT = "0x000000000000000000000000000000000000a6e7" as const;

function StepRow({
  n,
  title,
  desc,
  active,
  done,
  children,
}: {
  n: number;
  title: string;
  desc: string;
  active: boolean;
  done: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`card ${active ? "" : "opacity-60"}`}>
      <div className="flex items-start gap-3">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold"
          style={done ? { background: "rgb(var(--up))", color: "white", borderColor: "transparent" } : {}}
        >
          {done ? "✓" : n}
        </div>
        <div className="flex-1">
          <div className="font-semibold">{title}</div>
          <p className="label mt-0.5">{desc}</p>
          {active && <div className="mt-4">{children}</div>}
        </div>
      </div>
    </div>
  );
}

export function Onboarding() {
  const { address, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { signTypedDataAsync } = useSignTypedData();
  const qc = useQueryClient();
  const { data: status } = useEligibility();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const elig = status?.eligibility;
  const authed = !!status?.authenticated;
  const kycDone = elig ? !elig.needs.kyc && !elig.needs.geo : false;
  const enabled = elig?.canTrade ?? false;

  const step: Step = !authed
    ? "connect"
    : !kycDone
      ? "kyc"
      : !enabled
        ? "enable"
        : "done";

  async function login(addr: `0x${string}`, kind: "EMBEDDED" | "EXTERNAL", subOrgId?: string) {
    await api("/api/auth/session", {
      method: "POST",
      body: JSON.stringify({ address: addr, walletKind: kind, turnkeySubOrgId: subOrgId }),
    });
    await qc.invalidateQueries();
  }

  async function connectExternal(connectorId: string) {
    setErr(null);
    const c = connectors.find((x) => x.id === connectorId) ?? connectors[0];
    if (!c) return setErr("No wallet connector available.");
    connect({ connector: c });
  }

  // After external connect, bind a session once an address is present.
  async function bindExternalSession() {
    if (address) await login(address, "EXTERNAL");
  }

  // Enable trading: sign approveBuilderFee + approveAgent (main wallet), then tell
  // the server to provision authority. The agent key signs orders thereafter.
  async function enableTrading() {
    setBusy("enable");
    setErr(null);
    try {
      // Demo mode: skip on-chain signing, just provision authority server-side.
      if (DEMO_MODE) {
        await api("/api/agent/provision", {
          method: "POST",
          body: JSON.stringify({ agentAddress: DEMO_AGENT, builderApproved: true }),
        });
        await qc.invalidateQueries();
        return;
      }
      if (!address) throw new Error("Connect a wallet first.");
      // 1) Approve builder fee (one-time).
      const bf = approveBuilderFeeTypedData();
      await signTypedDataAsync({
        domain: bf.domain,
        types: bf.types as any,
        primaryType: bf.primaryType,
        message: bf.message as any,
      });

      // 2) Generate an agent (API) key and approve it. The private key would be
      // persisted in the embedded-wallet/secure-storage path; here it is ephemeral.
      const agentPk = generatePrivateKey();
      const agent = privateKeyToAccount(agentPk);
      const aa = approveAgentTypedData({ agentAddress: agent.address });
      await signTypedDataAsync({
        domain: aa.domain,
        types: aa.types as any,
        primaryType: aa.primaryType,
        message: aa.message as any,
      });

      // 3) Record provisioning server-side (gated by APPROVED + geo eligibility).
      await api("/api/agent/provision", {
        method: "POST",
        body: JSON.stringify({ agentAddress: agent.address, builderApproved: true }),
      });
      await qc.invalidateQueries();
    } catch (e: any) {
      setErr(e?.shortMessage ?? e?.message ?? "Failed to enable trading");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <StepRow
        n={1}
        title="Create or connect a wallet"
        desc="Use a passkey (no seed phrase) or connect an existing wallet."
        active={step === "connect"}
        done={authed}
      >
        <div className="space-y-3">
          {DEMO_MODE && (
            <div>
              <button
                className="btn-primary w-full"
                onClick={() => login(DEMO_ADDRESS, "EXTERNAL")}
              >
                Continue in demo mode
              </button>
              <p className="mt-2 text-center text-xs text-muted">
                No wallet, KYC, or signing required. Explore the full flow with sample data.
              </p>
            </div>
          )}
          {TURNKEY_ENABLED && (
            <PasskeyAuth onWallet={(addr, subOrgId) => login(addr, "EMBEDDED", subOrgId)} />
          )}
          <div className="space-y-2">
            <button className="btn-ghost w-full" onClick={() => connectExternal("injected")}>
              Connect a browser wallet
            </button>
            {isConnected && !status?.authenticated && (
              <button className="btn-primary w-full" onClick={bindExternalSession}>
                Continue as {address?.slice(0, 6)}…{address?.slice(-4)}
              </button>
            )}
          </div>
        </div>
      </StepRow>

      <StepRow
        n={2}
        title="Verify your identity"
        desc="A quick ID + selfie check. Required before trading (US compliance)."
        active={step === "kyc"}
        done={kycDone}
      >
        <Link href="/kyc" className="btn-primary inline-block">
          Start verification
        </Link>
        {elig?.reason === "geo_mismatch" && (
          <p className="mt-2 text-xs text-down">
            Your location and ID country don&apos;t match. Trading is paused.
          </p>
        )}
        {elig?.reason === "country_not_allowed" && (
          <p className="mt-2 text-xs text-down">
            Trading isn&apos;t available in your jurisdiction yet.
          </p>
        )}
      </StepRow>

      <StepRow
        n={3}
        title="Enable trading"
        desc={`Approve a session key so you don't sign every trade. Fee: ${builderFeePercent()} per trade, shown on every order.`}
        active={step === "enable"}
        done={enabled}
      >
        <button className="btn-primary w-full" onClick={enableTrading} disabled={busy === "enable"}>
          {busy === "enable" ? "Approve in your wallet…" : "Enable trading"}
        </button>
      </StepRow>

      <StepRow
        n={4}
        title="Start trading"
        desc="Buy and sell in plain language. No order book, no jargon."
        active={step === "done"}
        done={false}
      >
        <Link href="/trade" className="btn-primary inline-block">
          Go to markets
        </Link>
      </StepRow>

      {err && <p className="text-center text-sm text-down">{err}</p>}
    </div>
  );
}
