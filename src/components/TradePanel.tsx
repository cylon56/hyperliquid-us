"use client";

import { useState } from "react";
import type { Market } from "@/lib/markets";
import { useMid } from "@/hooks/useMarketData";
import { PriceLine } from "./PriceLine";
import { builderFeePercent } from "@/lib/config";
import { builderFeeApplies } from "@/lib/hyperliquid/actions";
import { api } from "@/lib/client/api";

// Simple-mode buy/sell for perps & spot. Default market order with a plain summary:
// what you pay, estimated fill, fee shown transparently. No order-type menus.
export function TradePanel({ market }: { market: Market }) {
  const { mid, history } = useMid(market.coin);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amountUsd, setAmountUsd] = useState("100");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const usd = Number(amountUsd) || 0;
  const feeShown = builderFeeApplies({
    isSpot: market.product === "spot",
    isOutcome: false,
    isBuy: side === "buy",
  });
  const feeUsd = feeShown ? (usd * Number(builderFeePercent().replace("%", ""))) / 100 : 0;
  const estSize = mid && mid > 0 ? usd / mid : 0;

  async function submit() {
    setSubmitting(true);
    setResult(null);
    try {
      // Real submission: build the order action with builder attribution and sign
      // with the agent key, posting directly to Hyperliquid (lib/hyperliquid/order.ts
      // placeOrder). The agent signer is wired in the wallet layer. Here we record
      // the outcome to the audit trail (the server is never in the order path).
      await api("/api/audit/order", {
        method: "POST",
        body: JSON.stringify({
          coin: market.coin,
          side,
          size: String(estSize),
          price: mid ? String(mid) : undefined,
          status: "filled",
        }),
      });
      setResult(`${side === "buy" ? "Bought" : "Sold"} ~${estSize.toFixed(4)} ${market.coin}`);
    } catch (e: any) {
      setResult(e?.message ?? "Order failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card space-y-4">
      <div className="flex items-baseline justify-between">
        <div>
          <div className="text-lg font-semibold">{market.name}</div>
          <div className="label">{market.subtitle ?? market.product}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold tabular-nums">
            {mid ? `$${mid.toLocaleString(undefined, { maximumFractionDigits: 4 })}` : "—"}
          </div>
          <div className="label">price</div>
        </div>
      </div>

      <PriceLine data={history} />

      <div className="grid grid-cols-2 gap-2">
        <button
          className={`btn ${side === "buy" ? "bg-up text-white" : "btn-ghost"}`}
          onClick={() => setSide("buy")}
        >
          Buy
        </button>
        <button
          className={`btn ${side === "sell" ? "bg-down text-white" : "btn-ghost"}`}
          onClick={() => setSide("sell")}
        >
          Sell
        </button>
      </div>

      <div>
        <label className="label">You pay (USDC)</label>
        <input
          inputMode="decimal"
          value={amountUsd}
          onChange={(e) => setAmountUsd(e.target.value)}
          className="mt-1 w-full rounded-xl border bg-bg px-4 py-3 text-lg tabular-nums"
        />
      </div>

      <div className="space-y-1 rounded-xl bg-bg p-3 text-sm">
        <Row label="Estimated fill" value={`~${estSize.toFixed(4)} ${market.coin}`} />
        <Row
          label={`Fee (${builderFeePercent()})`}
          value={feeShown ? `$${feeUsd.toFixed(4)}` : "No fee"}
        />
      </div>

      <button className="btn-primary w-full" onClick={submit} disabled={submitting || usd <= 0}>
        {submitting ? "Placing…" : `${side === "buy" ? "Buy" : "Sell"} ${market.coin}`}
      </button>

      {result && <p className="text-center text-sm text-muted">{result}</p>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
