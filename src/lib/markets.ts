// Curated market list (plan §7.2: "curated markets, not a firehose").
// In production this is filtered by the per-jurisdiction product policy and
// hydrated with live mids from the public-data gateway. Asset indices must match
// the live Hyperliquid `meta`/`spotMeta`; the values below are placeholders that
// the gateway resolves at runtime by coin name.

export type Product = "perps" | "spot" | "outcome";

export interface Market {
  // Display
  name: string;
  subtitle?: string;
  product: Product;
  // HL coin string used for orders + market data subscriptions
  coin: string;
  // Resolved at runtime from HL meta; placeholder default
  assetId: number;
  // Size decimal places for this market (from HL meta szDecimals)
  szDecimals?: number;
  // Outcome-market specific
  outcome?: {
    question: string;
    resolutionDate: string;
    settlementSource: string;
    yesCoin: string; // e.g. "#20"
    noCoin: string; // e.g. "#21"
  };
}

export const CURATED_MARKETS: Market[] = [
  {
    name: "Bitcoin",
    subtitle: "BTC perpetual",
    product: "perps",
    coin: "BTC",
    assetId: 0,
  },
  {
    name: "Ethereum",
    subtitle: "ETH perpetual",
    product: "perps",
    coin: "ETH",
    assetId: 1,
  },
  {
    name: "HYPE",
    subtitle: "Spot",
    product: "spot",
    coin: "HYPE",
    assetId: 10000,
  },
  {
    name: "Fed cuts rates in 2026?",
    product: "outcome",
    coin: "#20",
    assetId: 20,
    outcome: {
      question: "Will the Federal Reserve cut rates at the next FOMC meeting?",
      resolutionDate: "2026-07-29",
      settlementSource: "FOMC statement",
      yesCoin: "#20",
      noCoin: "#21",
    },
  },
  {
    name: "BTC above $150k by year-end?",
    product: "outcome",
    coin: "#22",
    assetId: 22,
    outcome: {
      question: "Will BTC trade above $150,000 before 2027-01-01?",
      resolutionDate: "2026-12-31",
      settlementSource: "Hyperliquid BTC oracle",
      yesCoin: "#22",
      noCoin: "#23",
    },
  },
];

export function marketsForProducts(allowed: Product[]): Market[] {
  return CURATED_MARKETS.filter((m) => allowed.includes(m.product));
}

export function findMarket(coin: string): Market | undefined {
  return CURATED_MARKETS.find(
    (m) => m.coin === coin || m.outcome?.yesCoin === coin || m.outcome?.noCoin === coin,
  );
}
