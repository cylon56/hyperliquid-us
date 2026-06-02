"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveMarket } from "@/app/api/markets/all/route";

type Filter = "all" | "perps" | "spot" | "outcome";

function formatMid(m: LiveMarket): string {
  if (m.mid == null) return "—";
  if (m.product === "outcome") return `${(m.mid * 100).toFixed(1)}%`;
  if (m.mid >= 1000) return `$${m.mid.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (m.mid >= 1) return `$${m.mid.toFixed(3)}`;
  return `$${m.mid.toFixed(6)}`;
}

interface Props {
  onSelect: (market: LiveMarket) => void;
  selected?: string;
}

export function MarketBrowser({ onSelect, selected }: Props) {
  const [markets, setMarkets] = useState<LiveMarket[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    fetch("/api/markets/all", { signal: ac.signal })
      .then((r) => r.json())
      .then((d) => {
        setMarkets(d.markets ?? []);
        setLoading(false);
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setError("Failed to load markets");
        setLoading(false);
      });
    return () => ac.abort();
  }, []);

  const filtered = markets.filter((m) => {
    if (filter !== "all" && m.product !== filter) return false;
    if (search) {
      const q = search.toLowerCase();
      return m.name.toLowerCase().includes(q) || m.coin.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="card p-0 overflow-hidden">
      <div className="p-3 space-y-2 border-b border-border">
        <input
          type="text"
          placeholder="Search markets…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-surface border border-border rounded px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        <div className="flex gap-1">
          {(["all", "perps", "spot", "outcome"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`pill text-xs ${
                filter === f ? "border-accent text-accent" : "border-border text-muted"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-y-auto" style={{ maxHeight: 320 }}>
        {loading && (
          <div className="p-4 text-center text-muted text-sm">Loading all markets…</div>
        )}
        {error && (
          <div className="p-4 text-center text-down text-sm">{error}</div>
        )}
        {!loading && filtered.length === 0 && (
          <div className="p-4 text-center text-muted text-sm">No markets match.</div>
        )}
        {filtered.map((m) => (
          <button
            key={m.coin}
            onClick={() => onSelect(m)}
            className={`w-full flex items-center justify-between px-3 py-2 text-left hover:bg-surface transition-colors border-b border-border/50 last:border-0 ${
              selected === m.coin ? "bg-accent/10" : ""
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{m.name}</div>
              <div className="text-xs text-muted">
                {m.product}
                {m.maxLeverage ? ` · ${m.maxLeverage}x max` : ""}
              </div>
            </div>
            <div className="text-right shrink-0 ml-3">
              <div className="text-sm font-mono">{formatMid(m)}</div>
              {m.szDecimals != null && (
                <div className="text-xs text-muted">{m.szDecimals} dec</div>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
