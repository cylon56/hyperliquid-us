// Client-side order placement. Orders are signed and submitted directly from the
// browser to Hyperliquid (plan §3.2, §8.6): they ride the user's own IP and
// address budget, and our servers are never in the order path.
//
// The L1 order action hash (msgpack + "Agent" EIP-712 wrapper) is produced by the
// Hyperliquid SDK. We keep that dependency optional and load it lazily so the rest
// of the app builds/deploys even if the SDK is absent in a given environment.

import { HL } from "../config";
import { builderField, builderFeeApplies } from "./actions";

export interface SimpleOrderInput {
  // HL coin string. Perps: "ETH". Spot: "@<index>" or pair name. Outcome: "#20"/"#21".
  coin: string;
  assetId: number; // HL asset index for the order action
  isBuy: boolean;
  // Human size in base units (the SDK formats to wire precision).
  size: string;
  // Limit price; for "market" orders we send an aggressive IOC limit (slippage-bounded).
  price: string;
  reduceOnly?: boolean;
  isSpot?: boolean;
  isOutcome?: boolean;
  // IOC for marketable, GTC for resting.
  tif?: "Ioc" | "Gtc" | "Alo";
}

// A signer abstraction satisfied by both wallet paths. For BYO this wraps a viem
// WalletClient; for embedded it wraps a @turnkey/viem account.
export interface HlSigner {
  // 20-byte agent address that signs L1 actions
  address: `0x${string}`;
  signTypedData: (args: unknown) => Promise<`0x${string}`>;
}

// Build the order action with builder-code attribution attached when applicable.
export function buildOrderAction(input: SimpleOrderInput) {
  const attach = builderFeeApplies({
    isSpot: !!input.isSpot,
    isOutcome: !!input.isOutcome,
    isBuy: input.isBuy,
  });
  return {
    order: {
      a: input.assetId,
      b: input.isBuy,
      p: input.price,
      s: input.size,
      r: !!input.reduceOnly,
      t: { limit: { tif: input.tif ?? "Ioc" } },
    },
    builder: attach ? builderField() : undefined,
  };
}

// Place an order via the Hyperliquid SDK using an agent signer. Returns the raw
// HL response. Throws a clear error if the optional SDK is not installed.
export async function placeOrder(
  signer: HlSigner,
  input: SimpleOrderInput,
): Promise<unknown> {
  let sdk: any;
  try {
    sdk = await import("@nktkas/hyperliquid");
  } catch {
    throw new Error(
      "Hyperliquid SDK (@nktkas/hyperliquid) is not available in this build. " +
        "Install it to enable client-side order submission.",
    );
  }

  const action = buildOrderAction(input);
  const transport = new sdk.HttpTransport({ isTestnet: HL.network === "testnet" });
  // The SDK's ExchangeClient accepts a viem-like wallet/account as the signer.
  const client = new sdk.ExchangeClient({ wallet: signer as any, transport });

  return client.order({
    orders: [action.order],
    grouping: "na",
    builder: action.builder,
  });
}
