"use client";

import { useState } from "react";
import type { Market } from "@/lib/markets";
import { useMid } from "@/hooks/useMarketData";
import { PriceLine } from "./PriceLine";
import { api } from "@/lib/client/api";

// HIP-4 outcome markets (plan §7.3): probability-first, no order book. Price IS the
// probability. YES/NO buy buttons with clear cost / max payout / max loss.
export function OutcomeCard({ market }: { market: Market }) {
  const yes = market.outcome!.yesCoin;
  const { mid, history } = useMid(yes);
  const [stake, setStake] = useState("25");
  const [busy, setBusy] = useState<"YES" | "NO" | null>(null);
  const [result, setResult] = useState<string | null>(null);

  // mid of the YES leg, clamped to [0,1], is the implied probability.
  const pYes = mid != null ? Math.min(1, Math.max(0, mid)) : null;
  const pct = pYes != null ? Math.round(pYes * 100) : null;

  const usd = Number(stake) || 0;

  function payout(side: "YES" | "NO") {
    if (pYes == null || pYes <= 0 || pYes >= 1) return null;
    const price = side === "YES" ? pYes : 1 - pYes;
    const shares = usd / price; // each share settles to $1 if correct
    return { shares, maxPayout: shares, maxLoss: usd };
  }

  async function buy(side: "YES" | "NO") {
    setBusy(side);
    setResult(null);
    try {
      await api("/api/audit/order", {
        method: "POST",
        body: JSON.stringify({
          coin: side === "YES" ? market.outcome!.yesCoin : market.outcome!.noCoin,
          side: "buy",
          size: String(usd),
          status: "filled",
        }),
      });
      const p = payout(side);
      setResult(
        p ? `You own ${p.shares.toFixed(2)} ${side} — settles to $${p.maxPayout.toFixed(2)} if right.` : "Submitted.",
      );
    } catch (e: any) {
      setResult(e?.message ?? "Order failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card space-y-4">
      <div>
        <div className="text-lg font-semibold leading-snug">{market.outcome!.question}</div>
        <div className="label mt-1">
          Resolves {market.outcome!.resolutionDate} · {market.outcome!.settlementSource}
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl bg-bg p-4">
        <div>
          <div className="text-3xl font-bold tabular-nums">{pct != null ? `${pct}%` : "—"}</div>
          <div className="label">chance of YES</div>
        </div>
        <div className="w-40">
          <PriceLine data={history} />
        </div>
      </div>

      <div>
        <label className="label">Amount (USDC)</label>
        <input
          inputMode="decimal"
          value={stake}
          onChange={(e) => setStake(e.target.value)}
          className="mt-1 w-full rounded-xl border bg-bg px-4 py-3 text-lg tabular-nums"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {(["YES", "NO"] as const).map((side) => {
          const p = payout(side);
          return (
            <div key={side} className="rounded-xl border p-3">
              <div className="font-semibold">{side}</div>
              <div className="label mt-1">
                Max payout {p ? `$${p.maxPayout.toFixed(2)}` : "—"}
              </div>
              <div className="label">Max loss ${usd.toFixed(2)}</div>
              <button
                className={`btn mt-2 w-full ${side === "YES" ? "bg-up text-white" : "bg-down text-white"}`}
                onClick={() => buy(side)}
                disabled={busy != null || usd <= 0}
              >
                {busy === side ? "Placing…" : `Buy ${side}`}
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-center text-xs text-muted">
        Fully collateralized. No leverage, no liquidation. Most you can lose is what you put in.
      </p>
      {result && <p className="text-center text-sm text-muted">{result}</p>}
    </div>
  );
}
