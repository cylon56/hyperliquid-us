// Shared configuration safe to read on both client and server.
// Anything secret lives in env.ts (server-only). These NEXT_PUBLIC_* values are
// inlined at build time, so reference them statically.

export type HlNetwork = "mainnet" | "testnet";

export const HL_NETWORK: HlNetwork =
  (process.env.NEXT_PUBLIC_HL_NETWORK as HlNetwork) ?? "testnet";

export const IS_MAINNET = HL_NETWORK === "mainnet";

// Hyperliquid signs actions as EIP-712 typed data with a chain-specific
// signatureChainId and a hyperliquidChain field.
export const HL = {
  network: HL_NETWORK,
  hyperliquidChain: IS_MAINNET ? "Mainnet" : "Testnet",
  // Arbitrum One (0xa4b1) for mainnet, Arbitrum Sepolia (0x66eee) for testnet.
  signatureChainId: IS_MAINNET ? "0xa4b1" : "0x66eee",
  apiUrl: IS_MAINNET
    ? "https://api.hyperliquid.xyz"
    : "https://api.hyperliquid-testnet.xyz",
  wsUrl: IS_MAINNET
    ? "wss://api.hyperliquid.xyz/ws"
    : "wss://api.hyperliquid-testnet.xyz/ws",
} as const;

export const BUILDER = {
  address: (
    process.env.NEXT_PUBLIC_BUILDER_ADDRESS ??
    "0x0000000000000000000000000000000000000000"
  ).toLowerCase(),
  // tenths of a basis point; 10 == 1 bip == 0.01%
  feeTenthsBip: Number(process.env.NEXT_PUBLIC_BUILDER_FEE_TENTHS_BIP ?? "10"),
  maxFeeRate: process.env.NEXT_PUBLIC_BUILDER_MAX_FEE_RATE ?? "0.1%",
} as const;

export const GATEWAY = {
  wsUrl: process.env.NEXT_PUBLIC_GATEWAY_WS_URL ?? "ws://localhost:8080/ws",
  httpUrl: process.env.NEXT_PUBLIC_GATEWAY_HTTP_URL ?? "http://localhost:8080",
} as const;

export const TURNKEY_PUBLIC = {
  organizationId: process.env.NEXT_PUBLIC_TURNKEY_ORG_ID ?? "",
  authProxyConfigId: process.env.NEXT_PUBLIC_TURNKEY_AUTH_PROXY_CONFIG_ID ?? "",
  apiBaseUrl:
    process.env.NEXT_PUBLIC_TURNKEY_API_BASE_URL ?? "https://api.turnkey.com",
} as const;

export const TURNKEY_ENABLED = TURNKEY_PUBLIC.organizationId.length > 0;

export const WALLETCONNECT_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

// Demo mode: run the full UX flow locally with no external integrations
// (no Postgres, Redis, Turnkey, Sumsub, or gateway). KYC is stubbed to instant
// approval, an in-memory user store replaces the database, and prices are
// synthesized client-side. Never enable in production.
export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE === "1" ||
  process.env.NEXT_PUBLIC_DEMO_MODE === "true";

// Builder fee, expressed for human display: tenths-of-bip -> percent string
export function builderFeePercent(): string {
  const pct = BUILDER.feeTenthsBip / 1000; // 10 -> 0.01
  return `${pct}%`;
}
