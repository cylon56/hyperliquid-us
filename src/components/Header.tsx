"use client";

import Link from "next/link";
import { useAccount, useDisconnect } from "wagmi";
import { HL_NETWORK } from "@/lib/config";
import { useEligibility } from "@/hooks/useEligibility";

function short(addr?: string) {
  return addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : "";
}

export function Header() {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { data } = useEligibility();
  const status = data?.eligibility?.status;

  return (
    <header className="sticky top-0 z-10 border-b bg-bg/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="text-accent">◆</span>
          <span>hyperliquid-us</span>
          <span className="pill border-border text-muted">{HL_NETWORK}</span>
        </Link>
        <div className="flex items-center gap-2">
          {status && status !== "UNVERIFIED" && (
            <span
              className="pill"
              style={{
                color:
                  status === "APPROVED" ? "rgb(var(--up))" : "rgb(var(--muted))",
              }}
            >
              {status.toLowerCase().replace("_", " ")}
            </span>
          )}
          {isConnected ? (
            <button className="pill border-border" onClick={() => disconnect()}>
              {short(address)}
            </button>
          ) : (
            <Link href="/" className="pill border-border">
              Get started
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
