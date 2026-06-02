"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAccount, useWalletClient } from "wagmi";
import { HL, DEMO_MODE } from "@/lib/config";
import { useOpenOrders } from "@/hooks/useOpenOrders";
import type { HlSigner } from "@/lib/hyperliquid/order";

// User-specific reads run client-side, direct to Hyperliquid (plan §8.6.2): it is
// the user's own data on the user's own connection, never aggregated on our infra.
export default function PositionsPage() {
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const [state, setState] = useState<any | null>(null);
  const [spotState, setSpotState] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [closingCoin, setClosingCoin] = useState<string | null>(null);
  const [cancellingOid, setCancellingOid] = useState<number | null>(null);
  const [actionResult, setActionResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const { orders: openOrders, loading: ordersLoading, refresh: refreshOrders } = useOpenOrders(address);

  const fetchState = useCallback(() => {
    if (DEMO_MODE) {
      setState({ marginSummary: { accountValue: "1000.00" }, assetPositions: [] });
      setSpotState({ balances: [] });
      return;
    }
    if (!address) return;
    setLoading(true);
    setErr(null);
    Promise.all([
      fetch(`${HL.apiUrl}/info`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "clearinghouseState", user: address }),
      }).then((r) => r.json()),
      fetch(`${HL.apiUrl}/info`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "spotClearinghouseState", user: address }),
      }).then((r) => r.json()),
    ])
      .then(([perpsData, spotData]) => {
        setState(perpsData);
        setSpotState(spotData);
      })
      .catch((e) => setErr(e?.message ?? "Failed to load"))
      .finally(() => setLoading(false));
  }, [address]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  async function cancelOrder(coin: string, oid: number) {
    setActionResult(null);
    setCancellingOid(oid);
    try {
      if (DEMO_MODE) {
        await new Promise((r) => setTimeout(r, 500));
        setActionResult({ ok: true, msg: "Order cancelled (demo)." });
        refreshOrders();
        return;
      }
      if (!walletClient) throw new Error("Wallet not ready.");
      let sdk: any;
      try {
        sdk = await import("@nktkas/hyperliquid");
      } catch {
        throw new Error("SDK not available.");
      }
      const signer: HlSigner = {
        address: walletClient.account.address,
        signTypedData: (args) => walletClient.signTypedData(args as any),
      };
      const transport = new sdk.HttpTransport({ isTestnet: HL.network === "testnet" });
      const client = new sdk.ExchangeClient({ wallet: signer as any, transport });
      await client.cancel({ cancels: [{ coin, oid }] });
      setActionResult({ ok: true, msg: `Order #${oid} cancelled.` });
      refreshOrders();
    } catch (e: any) {
      setActionResult({ ok: false, msg: e?.message ?? "Cancel failed." });
    } finally {
      setCancellingOid(null);
    }
  }

  async function closePosition(pos: any) {
    setActionResult(null);
    const coin = pos.coin;
    setClosingCoin(coin);
    try {
      const szi = Number(pos.szi);
      if (szi === 0) throw new Error("No open size.");
      const isBuy = szi < 0; // close short = buy
      const size = Math.abs(szi);

      // Get current mid price from HL
      let fillPrice: number;
      if (DEMO_MODE) {
        const map: Record<string, number> = { BTC: 65000, ETH: 3500, HYPE: 32 };
        fillPrice = (map[coin] ?? 100) * (isBuy ? 1.01 : 0.99);
      } else {
        const mids = await fetch(`${HL.apiUrl}/info`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "allMids" }),
        }).then((r) => r.json());
        const mid = Number(mids[coin] ?? 0);
        if (mid <= 0) throw new Error("Cannot get current price.");
        fillPrice = isBuy ? mid * 1.01 : mid * 0.99;
      }

      if (DEMO_MODE) {
        await new Promise((r) => setTimeout(r, 800));
        setActionResult({ ok: true, msg: `Position closed (demo): ${coin}` });
        fetchState();
        return;
      }

      if (!walletClient) throw new Error("Wallet not ready.");
      const { placeOrder } = await import("@/lib/hyperliquid/order");
      const signer: HlSigner = {
        address: walletClient.account.address,
        signTypedData: (args) => walletClient.signTypedData(args as any),
      };

      // Find assetId — perps use numeric index from HL meta
      // For now use position's coin index from state
      const positions: any[] = state?.assetPositions ?? [];
      const posIdx = positions.findIndex((p) => (p.position ?? p).coin === coin);
      // HL perp asset IDs are sequential; use position index as fallback
      const assetId = posIdx >= 0 ? posIdx : 0;

      await placeOrder(signer, {
        coin,
        assetId,
        isBuy,
        size: size.toFixed(4),
        price: fillPrice.toFixed(6),
        reduceOnly: true,
        isSpot: false,
        tif: "Ioc",
      });

      setActionResult({ ok: true, msg: `Close order placed for ${coin}.` });
      fetchState();
      refreshOrders();
    } catch (e: any) {
      setActionResult({ ok: false, msg: e?.message ?? "Close failed." });
    } finally {
      setClosingCoin(null);
    }
  }

  const positions: any[] = state?.assetPositions ?? [];
  const accountValue = state?.marginSummary?.accountValue;
  const spotBalances: any[] = spotState?.balances ?? [];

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

      {actionResult && (
        <p
          className="text-center text-sm"
          style={{ color: actionResult.ok ? "rgb(var(--up))" : "rgb(var(--down))" }}
        >
          {actionResult.msg}
        </p>
      )}

      {(isConnected || DEMO_MODE) && !loading && (
        <>
          {/* Account value */}
          <div className="card flex items-center justify-between">
            <span className="label">Account value</span>
            <span className="text-lg font-semibold tabular-nums">
              {accountValue ? `$${Number(accountValue).toLocaleString()}` : "$0.00"}
            </span>
          </div>

          {/* Perp positions */}
          <h2 className="text-sm font-semibold text-muted">Perp Positions</h2>
          {positions.length === 0 ? (
            <div className="card text-center text-muted">No open positions yet.</div>
          ) : (
            positions.map((p, i) => {
              const pos = p.position ?? p;
              const pnl = Number(pos.unrealizedPnl ?? 0);
              const szi = Number(pos.szi ?? 0);
              const entryPx = pos.entryPx ? Number(pos.entryPx) : null;
              const liqPx = pos.liquidationPx ? Number(pos.liquidationPx) : null;
              const leverage = pos.leverage?.value ? `${pos.leverage.value}x` : null;
              return (
                <div key={i} className="card space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{pos.coin}</div>
                      <div className="label">
                        {szi >= 0 ? "Long" : "Short"} {Math.abs(szi).toFixed(4)}
                        {leverage && <span className="ml-1 text-xs">{leverage}</span>}
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className="font-semibold tabular-nums"
                        style={{ color: pnl >= 0 ? "rgb(var(--up))" : "rgb(var(--down))" }}
                      >
                        {pnl >= 0 ? "+" : ""}
                        {pnl.toFixed(2)} USDC
                      </div>
                      <div className="label">unrealized PnL</div>
                    </div>
                  </div>
                  <div className="flex gap-4 text-xs text-muted">
                    {entryPx !== null && (
                      <span>Entry: <span className="tabular-nums text-foreground">${entryPx.toFixed(4)}</span></span>
                    )}
                    {liqPx !== null && (
                      <span>Liq: <span className="tabular-nums text-down">${liqPx.toFixed(4)}</span></span>
                    )}
                  </div>
                  <button
                    className="btn-ghost w-full text-sm text-down"
                    onClick={() => closePosition(pos)}
                    disabled={closingCoin === pos.coin}
                  >
                    {closingCoin === pos.coin ? "Closing…" : "Close position"}
                  </button>
                </div>
              );
            })
          )}

          {/* Open orders */}
          <h2 className="text-sm font-semibold text-muted">Open Orders</h2>
          {ordersLoading && <div className="card text-center text-muted">Loading orders…</div>}
          {!ordersLoading && openOrders.length === 0 && (
            <div className="card text-center text-muted">No open orders.</div>
          )}
          {openOrders.map((o) => (
            <div key={o.oid} className="card flex items-center justify-between">
              <div>
                <div className="font-semibold">
                  {o.side === "B" ? "Buy" : "Sell"} {o.coin}
                </div>
                <div className="label tabular-nums">
                  {o.sz} @ ${Number(o.limitPx).toFixed(4)}
                </div>
              </div>
              <button
                className="pill border-border text-sm text-down"
                onClick={() => cancelOrder(o.coin, o.oid)}
                disabled={cancellingOid === o.oid}
              >
                {cancellingOid === o.oid ? "Cancelling…" : "Cancel"}
              </button>
            </div>
          ))}

          {/* Spot balances */}
          {spotBalances.length > 0 && (
            <>
              <h2 className="text-sm font-semibold text-muted">Spot Balances</h2>
              {spotBalances.map((b: any, i: number) => (
                <div key={i} className="card flex items-center justify-between">
                  <div className="font-semibold">{b.coin}</div>
                  <div className="text-right">
                    <div className="tabular-nums">{Number(b.total ?? b.hold ?? 0).toFixed(6)}</div>
                    {b.hold && Number(b.hold) > 0 && (
                      <div className="label tabular-nums">{Number(b.hold).toFixed(6)} on hold</div>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
