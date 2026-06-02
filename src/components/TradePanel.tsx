"use client";

import { useState, useMemo } from "react";
import { useAccount, useWalletClient } from "wagmi";
import type { Market } from "@/lib/markets";
import { useMid } from "@/hooks/useMarketData";
import { PriceLine } from "./PriceLine";
import { builderFeePercent, DEMO_MODE } from "@/lib/config";
import { builderFeeApplies } from "@/lib/hyperliquid/actions";
import { api } from "@/lib/client/api";
import type { HlSigner } from "@/lib/hyperliquid/order";

type OrderType = "market" | "limit";
type SizeMode = "usdc" | "coin";
type SlippagePreset = "0.5" | "1" | "2" | "custom";

export function TradePanel({ market }: { market: Market }) {
  const { mid, history } = useMid(market.coin);
  const { address } = useAccount();
  const { data: walletClient } = useWalletClient();

  const isPerps = market.product === "perps";
  const isSpot = market.product === "spot";

  // Order type
  const [orderType, setOrderType] = useState<OrderType>("market");

  // Side
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const isBuy = side === "buy";

  // Size
  const [sizeMode, setSizeMode] = useState<SizeMode>("usdc");
  const [sizeInput, setSizeInput] = useState("100");

  // Limit price
  const [limitPriceInput, setLimitPriceInput] = useState("");

  // Leverage (perps only)
  const [leverage, setLeverage] = useState(1);

  // Reduce-only (perps only)
  const [reduceOnly, setReduceOnly] = useState(false);

  // Slippage (market orders)
  const [slippagePreset, setSlippagePreset] = useState<SlippagePreset>("1");
  const [customSlippage, setCustomSlippage] = useState("1");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const slippagePct = useMemo(() => {
    if (orderType !== "market") return 0;
    if (slippagePreset === "custom") return Number(customSlippage) || 1;
    return Number(slippagePreset);
  }, [orderType, slippagePreset, customSlippage]);

  // Compute size in coin units and fill price
  const midNum = mid ?? 0;

  const sizeInCoin = useMemo(() => {
    if (!sizeInput || Number(sizeInput) <= 0) return 0;
    if (sizeMode === "usdc") {
      return midNum > 0 ? Number(sizeInput) / midNum : 0;
    }
    return Number(sizeInput);
  }, [sizeInput, sizeMode, midNum]);

  const sizeInUsdc = useMemo(() => {
    if (sizeMode === "usdc") return Number(sizeInput) || 0;
    return sizeInCoin * midNum;
  }, [sizeInput, sizeMode, sizeInCoin, midNum]);

  const estFillPrice = useMemo(() => {
    if (orderType === "limit") return Number(limitPriceInput) || midNum;
    if (midNum <= 0) return 0;
    const slip = slippagePct / 100;
    return isBuy ? midNum * (1 + slip) : midNum * (1 - slip);
  }, [orderType, limitPriceInput, midNum, slippagePct, isBuy]);

  const szDecimals = market.szDecimals ?? 4;
  const roundedSize = useMemo(() => {
    const factor = Math.pow(10, szDecimals);
    return Math.floor(sizeInCoin * factor) / factor;
  }, [sizeInCoin, szDecimals]);

  const feeShown = builderFeeApplies({ isSpot, isOutcome: market.product === "outcome", isBuy });
  const feeRate = Number(builderFeePercent().replace("%", "")) / 100;
  const feeUsdc = feeShown ? sizeInUsdc * feeRate : 0;

  // Pre-fill limit price when switching to limit
  function handleOrderTypeChange(t: OrderType) {
    setOrderType(t);
    if (t === "limit" && !limitPriceInput && midNum > 0) {
      setLimitPriceInput(midNum.toFixed(2));
    }
  }

  async function submit() {
    if (!address) { setResult({ ok: false, msg: "Connect a wallet first." }); return; }
    if (roundedSize <= 0) { setResult({ ok: false, msg: "Enter a valid size." }); return; }

    setSubmitting(true);
    setResult(null);

    try {
      const price =
        orderType === "limit"
          ? String(Number(limitPriceInput).toFixed(6))
          : String(estFillPrice.toFixed(6));

      const tif = orderType === "limit" ? "Gtc" : "Ioc";

      if (DEMO_MODE) {
        await new Promise((r) => setTimeout(r, 800));
      } else {
        if (!walletClient) throw new Error("Wallet not ready.");
        const signer: HlSigner = {
          address: walletClient.account.address,
          signTypedData: (args) => walletClient.signTypedData(args as any),
        };
        const { placeOrder } = await import("@/lib/hyperliquid/order");
        await placeOrder(signer, {
          coin: market.coin,
          assetId: market.assetId,
          isBuy,
          size: String(roundedSize),
          price,
          reduceOnly: isPerps ? reduceOnly : false,
          isSpot,
          isOutcome: market.product === "outcome",
          tif,
        });
      }

      // Audit trail
      await api("/api/audit/order", {
        method: "POST",
        body: JSON.stringify({
          coin: market.coin,
          side,
          size: String(roundedSize),
          price,
          status: "submitted",
        }),
      }).catch(() => {/* non-fatal */});

      setResult({
        ok: true,
        msg: `${isBuy ? "Buy" : "Sell"} order placed: ${roundedSize.toFixed(szDecimals)} ${market.coin} @ $${Number(price).toFixed(2)}`,
      });
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message ?? "Order failed" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card space-y-4">
      {/* Header */}
      <div className="flex items-baseline justify-between">
        <div>
          <div className="text-lg font-semibold">{market.name}</div>
          <div className="label">{market.subtitle ?? market.product}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold tabular-nums">
            {midNum > 0 ? `$${midNum.toLocaleString(undefined, { maximumFractionDigits: 4 })}` : "—"}
          </div>
          <div className="label">price</div>
        </div>
      </div>

      <PriceLine data={history} />

      {/* Order type toggle */}
      <div className="flex gap-2">
        {(["market", "limit"] as OrderType[]).map((t) => (
          <button
            key={t}
            className={`flex-1 pill ${orderType === t ? "bg-surface border-border font-semibold" : "btn-ghost"}`}
            onClick={() => handleOrderTypeChange(t)}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Buy/Sell toggle */}
      <div className="grid grid-cols-2 gap-2">
        <button
          className={`btn ${isBuy ? "bg-up text-white" : "btn-ghost"}`}
          onClick={() => setSide("buy")}
        >
          Buy
        </button>
        <button
          className={`btn ${!isBuy ? "bg-down text-white" : "btn-ghost"}`}
          onClick={() => setSide("sell")}
        >
          Sell
        </button>
      </div>

      {/* Limit price input */}
      {orderType === "limit" && (
        <div>
          <label className="label">Limit price (USD)</label>
          <input
            inputMode="decimal"
            value={limitPriceInput}
            onChange={(e) => setLimitPriceInput(e.target.value)}
            placeholder={midNum > 0 ? midNum.toFixed(2) : "0.00"}
            className="mt-1 w-full rounded-xl border bg-bg px-4 py-3 text-lg tabular-nums"
          />
        </div>
      )}

      {/* Size input with mode toggle */}
      <div>
        <div className="flex items-center justify-between">
          <label className="label">{sizeMode === "usdc" ? "You pay (USDC)" : `Size (${market.coin})`}</label>
          <button
            className="pill border-border text-xs"
            onClick={() => setSizeMode(sizeMode === "usdc" ? "coin" : "usdc")}
          >
            Switch to {sizeMode === "usdc" ? market.coin : "USDC"}
          </button>
        </div>
        <input
          inputMode="decimal"
          value={sizeInput}
          onChange={(e) => setSizeInput(e.target.value)}
          className="mt-1 w-full rounded-xl border bg-bg px-4 py-3 text-lg tabular-nums"
        />
        {/* Show converted value */}
        {midNum > 0 && (
          <div className="mt-1 text-right text-xs text-muted">
            {sizeMode === "usdc"
              ? `≈ ${sizeInCoin.toFixed(szDecimals)} ${market.coin}`
              : `≈ $${sizeInUsdc.toFixed(2)} USDC`}
          </div>
        )}
      </div>

      {/* Slippage selector (market orders only) */}
      {orderType === "market" && (
        <div>
          <label className="label">Slippage tolerance</label>
          <div className="mt-1 flex gap-2">
            {(["0.5", "1", "2"] as SlippagePreset[]).map((p) => (
              <button
                key={p}
                className={`pill ${slippagePreset === p ? "bg-surface border-border font-semibold" : "btn-ghost"}`}
                onClick={() => setSlippagePreset(p)}
              >
                {p}%
              </button>
            ))}
            <button
              className={`pill ${slippagePreset === "custom" ? "bg-surface border-border font-semibold" : "btn-ghost"}`}
              onClick={() => setSlippagePreset("custom")}
            >
              Custom
            </button>
          </div>
          {slippagePreset === "custom" && (
            <input
              inputMode="decimal"
              value={customSlippage}
              onChange={(e) => setCustomSlippage(e.target.value)}
              placeholder="1.0"
              className="mt-2 w-full rounded-xl border bg-bg px-4 py-2 tabular-nums"
            />
          )}
        </div>
      )}

      {/* Leverage slider (perps only) */}
      {isPerps && (
        <div>
          <div className="flex items-center justify-between">
            <label className="label">Leverage</label>
            <span className="text-sm font-semibold tabular-nums">{leverage}x</span>
          </div>
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={leverage}
            onChange={(e) => setLeverage(Number(e.target.value))}
            className="mt-2 w-full"
          />
          <div className="flex justify-between text-xs text-muted">
            <span>1x</span>
            <span>50x</span>
          </div>
        </div>
      )}

      {/* Reduce-only (perps only) */}
      {isPerps && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={reduceOnly}
            onChange={(e) => setReduceOnly(e.target.checked)}
            className="h-4 w-4 rounded border"
          />
          <span>Reduce only</span>
        </label>
      )}

      {/* Order summary */}
      <div className="space-y-1 rounded-xl bg-bg p-3 text-sm">
        {orderType === "market" ? (
          <>
            <Row label="Est. fill price" value={estFillPrice > 0 ? `$${estFillPrice.toFixed(4)}` : "—"} />
            <Row label="Est. size" value={`${roundedSize.toFixed(szDecimals)} ${market.coin}`} />
            <Row label="Slippage" value={`${slippagePct}%`} />
          </>
        ) : (
          <>
            <Row label="Limit price" value={limitPriceInput ? `$${Number(limitPriceInput).toFixed(4)}` : "—"} />
            <Row
              label={isBuy ? "Total cost" : "Total proceeds"}
              value={roundedSize > 0 && limitPriceInput ? `$${(roundedSize * Number(limitPriceInput)).toFixed(2)}` : "—"}
            />
          </>
        )}
        <Row
          label={`Builder fee (${builderFeePercent()})`}
          value={feeShown ? `$${feeUsdc.toFixed(4)}` : "No fee"}
        />
        {isPerps && <Row label="Leverage" value={`${leverage}x`} />}
      </div>

      <button
        className="btn-primary w-full"
        onClick={submit}
        disabled={submitting || (Number(sizeInput) || 0) <= 0}
      >
        {submitting ? "Placing…" : `${isBuy ? "Buy" : "Sell"} ${market.coin}`}
      </button>

      {result && (
        <p
          className="text-center text-sm"
          style={{ color: result.ok ? "rgb(var(--up))" : "rgb(var(--down))" }}
        >
          {result.msg}
        </p>
      )}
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
