"use client";

import { useEffect, useRef, useState } from "react";
import { GATEWAY, DEMO_MODE } from "@/lib/config";

// Plausible starting prices for demo mode (no gateway). Outcome legs (#…) are
// probabilities in [0,1]; everything else is a dollar price.
function demoBasePrice(coin: string): number {
  if (coin.startsWith("#")) return 0.45 + Math.random() * 0.1;
  const map: Record<string, number> = { BTC: 65000, ETH: 3500, HYPE: 32 };
  return map[coin] ?? 100;
}

export interface Mid {
  coin: string;
  mid: number;
  ts: number;
}

// Subscribes to the pooled public-data gateway for a coin's mid price and keeps a
// short rolling history for the Simple-mode price line. Public market data is the
// only feed that runs server-side (plan §8.6.2); user-specific reads/writes stay
// client-direct to Hyperliquid.
export function useMid(coin: string) {
  const [mid, setMid] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!coin) return;
    let closed = false;

    // Demo mode: synthesize a gentle random walk instead of connecting to the gateway.
    if (DEMO_MODE) {
      let price = demoBasePrice(coin);
      const isProb = coin.startsWith("#");
      const tick = () => {
        const drift = (Math.random() - 0.5) * (isProb ? 0.01 : price * 0.002);
        price = isProb ? Math.min(0.99, Math.max(0.01, price + drift)) : Math.max(0.01, price + drift);
        setMid(price);
        setHistory((h) => [...h.slice(-119), price]);
      };
      tick();
      const id = setInterval(tick, 1500);
      return () => {
        closed = true;
        clearInterval(id);
      };
    }

    function connect() {
      let ws: WebSocket;
      try {
        ws = new WebSocket(GATEWAY.wsUrl);
      } catch {
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ op: "sub", channel: "mids", coin }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.channel === "mids" && msg.coin === coin && typeof msg.mid === "number") {
            setMid(msg.mid);
            setHistory((h) => [...h.slice(-119), msg.mid]);
          }
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        if (!closed) setTimeout(connect, 2000);
      };
      ws.onerror = () => ws.close();
    }

    connect();
    return () => {
      closed = true;
      wsRef.current?.close();
    };
  }, [coin]);

  return { mid, history };
}
