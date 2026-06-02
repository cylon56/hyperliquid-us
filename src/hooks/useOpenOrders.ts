"use client";

import { useEffect, useState, useCallback } from "react";
import { HL, DEMO_MODE } from "@/lib/config";

export interface OpenOrder {
  coin: string;
  side: string;
  limitPx: string;
  sz: string;
  oid: number;
  timestamp: number;
  origSz: string;
  cloid?: string;
}

// Fetches open orders for a user directly from HL info API.
// Refreshes every 5 seconds.
export function useOpenOrders(address?: string) {
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (DEMO_MODE) {
      setOrders([]);
      return;
    }
    if (!address) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`${HL.apiUrl}/info`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "openOrders", user: address }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setOrders(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message ?? "Failed to load open orders");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [address, tick]);

  // Auto-refresh every 5s
  useEffect(() => {
    if (DEMO_MODE || !address) return;
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, [address]);

  return { orders, loading, error, refresh };
}
