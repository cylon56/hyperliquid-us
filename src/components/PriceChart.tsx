"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  ColorType,
  CrosshairMode,
  CandlestickSeries as CandlestickSeriesDef,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type Time,
} from "lightweight-charts";
import { DEMO_MODE, GATEWAY } from "@/lib/config";

type Interval = "1m" | "15m" | "1h" | "4h" | "1d";

interface Candle {
  t: number; // open time ms
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

const INTERVALS: { label: string; value: Interval }[] = [
  { label: "1m", value: "1m" },
  { label: "15m", value: "15m" },
  { label: "1h", value: "1h" },
  { label: "4h", value: "4h" },
  { label: "1d", value: "1d" },
];

function generateDemoCandles(coin: string, count = 120): Candle[] {
  const isProb = coin.startsWith("#");
  let price = isProb ? 0.5 : coin === "BTC" ? 65000 : coin === "ETH" ? 3500 : 32;
  const now = Date.now();
  const intervalMs = 60 * 60 * 1000; // 1h
  const candles: Candle[] = [];
  for (let i = count; i >= 0; i--) {
    const volatility = isProb ? 0.015 : price * 0.012;
    const open = price;
    const high = open + Math.random() * volatility;
    const low = open - Math.random() * volatility;
    const close = low + Math.random() * (high - low);
    price = close;
    candles.push({
      t: now - i * intervalMs,
      o: open,
      h: high,
      l: low,
      c: close,
      v: Math.random() * 1000,
    });
  }
  return candles;
}

async function fetchCandles(coin: string, interval: Interval, gatewayHttp: string): Promise<Candle[]> {
  const url = `${gatewayHttp}/candles?coin=${encodeURIComponent(coin)}&interval=${interval}&limit=120`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("candles fetch failed");
  return res.json();
}

export function PriceChart({ coin }: { coin: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const [interval, setInterval] = useState<Interval>("1h");
  const [loading, setLoading] = useState(true);
  const [lastPrice, setLastPrice] = useState<number | null>(null);
  const [priceChange, setPriceChange] = useState<number>(0);

  // Create chart on mount
  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "rgb(var(--fg) / 0.6)",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgb(var(--border) / 0.3)" },
        horzLines: { color: "rgb(var(--border) / 0.3)" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: "rgb(var(--border))",
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderColor: "rgb(var(--border))",
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: true,
      handleScale: true,
    });

    const series = chart.addSeries(CandlestickSeriesDef, {
      upColor: "rgb(var(--up))",
      downColor: "rgb(var(--down))",
      borderUpColor: "rgb(var(--up))",
      borderDownColor: "rgb(var(--down))",
      wickUpColor: "rgb(var(--up))",
      wickDownColor: "rgb(var(--down))",
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      chart.applyOptions({ width, height });
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Load candle data whenever coin or interval changes
  useEffect(() => {
    if (!seriesRef.current) return;
    setLoading(true);

    const load = async () => {
      let candles: Candle[];
      if (DEMO_MODE) {
        candles = generateDemoCandles(coin);
      } else {
        try {
          candles = await fetchCandles(coin, interval, GATEWAY.httpUrl);
        } catch {
          candles = generateDemoCandles(coin);
        }
      }

      const data: CandlestickData<Time>[] = candles.map((c) => ({
        time: (c.t / 1000) as Time,
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }));

      seriesRef.current?.setData(data);
      chartRef.current?.timeScale().fitContent();

      if (candles.length >= 2) {
        const last = candles[candles.length - 1];
        const first = candles[0];
        setLastPrice(last.c);
        setPriceChange(((last.c - first.c) / first.c) * 100);
      }
      setLoading(false);
    };

    load();
  }, [coin, interval]);

  const isOutcome = coin.startsWith("#");
  const formattedPrice = lastPrice === null
    ? "—"
    : isOutcome
    ? `${(lastPrice * 100).toFixed(1)}%`
    : lastPrice > 1000
    ? `$${lastPrice.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
    : `$${lastPrice.toFixed(4)}`;

  const changeColor = priceChange >= 0 ? "text-up" : "text-down";

  return (
    <div className="card space-y-2 p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold">{formattedPrice}</span>
          {!loading && (
            <span className={`text-sm ${changeColor}`}>
              {priceChange >= 0 ? "+" : ""}{priceChange.toFixed(2)}%
            </span>
          )}
          {loading && <span className="text-sm text-muted">Loading…</span>}
        </div>
        <div className="flex gap-1">
          {INTERVALS.map((iv) => (
            <button
              key={iv.value}
              onClick={() => setInterval(iv.value)}
              className={`px-2 py-0.5 rounded text-xs border transition-colors ${
                interval === iv.value
                  ? "border-accent text-accent bg-accent/10"
                  : "border-border text-muted hover:text-fg"
              }`}
            >
              {iv.label}
            </button>
          ))}
        </div>
      </div>
      <div ref={containerRef} className="w-full" style={{ height: 240 }} />
    </div>
  );
}
