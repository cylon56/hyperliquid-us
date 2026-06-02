import { NextResponse } from "next/server";
import { HL } from "@/lib/config";

export const dynamic = "force-dynamic";
// Cache for 60 s at the CDN / Next.js data cache layer — meta doesn't change often.
export const revalidate = 60;

interface HlPerpMeta {
  universe: Array<{ name: string; szDecimals: number; maxLeverage: number; onlyIsolated?: boolean }>;
}

interface HlSpotMeta {
  universe: Array<{ name: string; tokens: number[] }>;
  tokens: Array<{ name: string; szDecimals: number; tokenId: string; index: number }>;
}

export interface LiveMarket {
  coin: string;
  name: string;
  product: "perps" | "spot" | "outcome";
  assetId: number;
  mid?: number;
  szDecimals?: number;
  maxLeverage?: number;
}

async function hlInfo(body: Record<string, unknown>) {
  const r = await fetch(HL.apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    next: { revalidate: 60 },
  });
  if (!r.ok) throw new Error(`HL info ${r.status}`);
  return r.json();
}

export async function GET() {
  try {
    const [perpRes, spotRes, midsRes] = await Promise.all([
      hlInfo({ type: "meta" }) as Promise<HlPerpMeta>,
      hlInfo({ type: "spotMeta" }) as Promise<HlSpotMeta>,
      hlInfo({ type: "allMids" }) as Promise<Record<string, string>>,
    ]);

    const markets: LiveMarket[] = [];

    // Perps: assetId = index in universe array
    for (let i = 0; i < perpRes.universe.length; i++) {
      const u = perpRes.universe[i];
      const coin = u.name;
      // Skip outcome markets which appear in perps universe as #N coins
      if (coin.startsWith("#")) continue;
      markets.push({
        coin,
        name: coin,
        product: "perps",
        assetId: i,
        mid: midsRes[coin] ? Number(midsRes[coin]) : undefined,
        szDecimals: u.szDecimals,
        maxLeverage: u.maxLeverage,
      });
    }

    // Spot: assetId = 10000 + index in universe
    for (let i = 0; i < spotRes.universe.length; i++) {
      const u = spotRes.universe[i];
      // Spot coin format: "TOKEN/USDC" or just "TOKEN" — normalize to base token
      const coin = u.name.includes("/") ? u.name.split("/")[0] : u.name;
      const spotCoin = `@${i}`; // HL spot uses @index internally
      markets.push({
        coin: spotCoin,
        name: u.name,
        product: "spot",
        assetId: 10000 + i,
        mid: midsRes[spotCoin] ? Number(midsRes[spotCoin]) : midsRes[coin] ? Number(midsRes[coin]) : undefined,
      });
    }

    // Outcome (#N coins from perps universe)
    for (let i = 0; i < perpRes.universe.length; i++) {
      const u = perpRes.universe[i];
      if (!u.name.startsWith("#")) continue;
      markets.push({
        coin: u.name,
        name: `Outcome ${u.name}`,
        product: "outcome",
        assetId: i,
        mid: midsRes[u.name] ? Number(midsRes[u.name]) : undefined,
        szDecimals: u.szDecimals,
      });
    }

    return NextResponse.json({ markets, count: markets.length });
  } catch (e) {
    return NextResponse.json({ error: String(e), markets: [] }, { status: 502 });
  }
}
