"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEligibility } from "@/hooks/useEligibility";
import { api } from "@/lib/client/api";
import type { Market } from "@/lib/markets";
import type { LiveMarket } from "@/app/api/markets/all/route";
import { TradePanel } from "@/components/TradePanel";
import { OutcomeCard } from "@/components/OutcomeCard";
import { PriceChart } from "@/components/PriceChart";
import { MarketBrowser } from "@/components/MarketBrowser";

function liveToMarket(m: LiveMarket): Market {
  return {
    name: m.name,
    product: m.product,
    coin: m.coin,
    assetId: m.assetId,
  };
}

export default function TradePage() {
  const { data: status, isLoading } = useEligibility();
  const [curated, setCurated] = useState<Market[]>([]);
  const [selected, setSelected] = useState<Market | null>(null);
  const [showBrowser, setShowBrowser] = useState(false);

  const canTrade = status?.eligibility?.canTrade ?? false;

  useEffect(() => {
    if (!canTrade) return;
    api<{ markets: Market[] }>("/api/markets").then((r) => {
      setCurated(r.markets);
      setSelected((s) => s ?? r.markets[0] ?? null);
    });
  }, [canTrade]);

  if (isLoading) {
    return <div className="card text-center text-muted">Loading…</div>;
  }

  if (!canTrade) {
    return (
      <div className="card space-y-3 text-center">
        <h1 className="text-lg font-semibold">Not ready to trade yet</h1>
        <p className="text-muted">{reasonMessage(status?.eligibility?.reason)}</p>
        <Link href="/" className="btn-primary inline-block">
          Finish setup
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Quick-select curated pills + browse button */}
      <div className="flex gap-2 overflow-x-auto pb-1 items-center">
        {curated.map((m) => (
          <button
            key={m.coin}
            onClick={() => { setSelected(m); setShowBrowser(false); }}
            className={`pill shrink-0 ${
              selected?.coin === m.coin && !showBrowser
                ? "border-accent text-accent"
                : "border-border"
            }`}
          >
            {m.name}
          </button>
        ))}
        <button
          onClick={() => setShowBrowser((v) => !v)}
          className={`pill shrink-0 ml-auto ${showBrowser ? "border-accent text-accent" : "border-border text-muted"}`}
        >
          All markets ↓
        </button>
      </div>

      {/* Full market browser (all HyperCore) */}
      {showBrowser && (
        <MarketBrowser
          selected={selected?.coin}
          onSelect={(m) => {
            setSelected(liveToMarket(m));
            setShowBrowser(false);
          }}
        />
      )}

      {/* Price chart */}
      {selected && <PriceChart coin={selected.coin} />}

      {/* Trade panel */}
      {selected ? (
        selected.product === "outcome" ? (
          <OutcomeCard market={selected} />
        ) : (
          <TradePanel market={selected} />
        )
      ) : (
        <div className="card text-center text-muted">No markets available.</div>
      )}

      <Link href="/positions" className="block text-center text-sm text-muted underline">
        View positions
      </Link>
    </div>
  );
}

function reasonMessage(reason?: string): string {
  switch (reason) {
    case "kyc_required":
    case "no_user":
      return "Verify your identity to unlock trading.";
    case "kyc_pending":
      return "Your verification is being reviewed. This is usually quick.";
    case "kyc_rejected":
      return "Verification was not approved.";
    case "revoked":
      return "Your trading access is currently paused.";
    case "country_not_allowed":
      return "Trading isn't available in your jurisdiction yet.";
    case "geo_mismatch":
      return "Your location and ID country don't match. Trading is paused.";
    case "agent_not_provisioned":
    case "builder_not_approved":
      return "Enable trading from the home screen to finish setup.";
    default:
      return "Complete the setup steps to start trading.";
  }
}
