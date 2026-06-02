"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount } from "wagmi";
import { HL, DEMO_MODE } from "@/lib/config";

// User-specific reads run client-side, direct to Hyperliquid (plan §8.6.2): it is
// the user's own data on the user's own connection, never aggregated on our infra.
export default function PositionsPage() {
  const { address, isConnected } = useAccount();
  const [state, setState] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (DEMO_MODE) {
      setState({ marginSummary: { accountValue: "1000.00" }, assetPositions: [] });
      return;
    }
    if (!address) return;
    setLoading(true);
    setErr(null);
    fetch(`${HL.apiUrl}/info`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "clearinghouseState", user: address }),
    })
      .then((r) => r.json())
      .then(setState)
      .catch((e) => setErr(e?.message ?? "Failed to load"))
      .finally(() => setLoading(false));
  }, [address]);

  const positions: any[] = state?.assetPositions ?? [];
  const accountValue = state?.marginSummary?.accountValue;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Your positions</h1>
        <Link href="/trade" className="pill border-border">
          Trade
        </Link>
      </div>

      {!isConnected && !DEMO_MODE && (
        <div className="card text-center text-muted">Connect a wallet to see positions.</div>
      )}
      {loading && <div className="card text-center text-muted">Loading…</div>}
      {err && <div className="card text-center text-down">{err}</div>}

      {(isConnected || DEMO_MODE) && !loading && (
        <>
          <div className="card flex items-center justify-between">
            <span className="label">Account value</span>
            <span className="text-lg font-semibold tabular-nums">
              {accountValue ? `$${Number(accountValue).toLocaleString()}` : "$0.00"}
            </span>
          </div>

          {positions.length === 0 ? (
            <div className="card text-center text-muted">No open positions yet.</div>
          ) : (
            positions.map((p, i) => {
              const pos = p.position ?? p;
              const pnl = Number(pos.unrealizedPnl ?? 0);
              return (
                <div key={i} className="card flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{pos.coin}</div>
                    <div className="label">
                      {Number(pos.szi) >= 0 ? "Long" : "Short"} {Math.abs(Number(pos.szi))}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className="font-semibold tabular-nums"
                      style={{ color: pnl >= 0 ? "rgb(var(--up))" : "rgb(var(--down))" }}
                    >
                      {pnl >= 0 ? "+" : ""}
                      {pnl.toFixed(2)}
                    </div>
                    <div className="label">profit/loss</div>
                  </div>
                </div>
              );
            })
          )}
        </>
      )}
    </div>
  );
}
