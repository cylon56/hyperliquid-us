// Hyperliquid action construction. Two signing schemes exist:
//
//  1. "User-signed actions" (approveBuilderFee, approveAgent, withdraw, usdSend):
//     plain EIP-712 typed data. Implemented here directly so it works identically
//     with an external wallet (wagmi signTypedData) or a Turnkey embedded wallet
//     (@turnkey/viem account.signTypedData).
//
//  2. "L1 actions" (order, cancel): signed via an action hash (msgpack) wrapped in
//     an "Agent" EIP-712 struct. That hashing is non-trivial and version-sensitive,
//     so order *submission* is delegated to the Hyperliquid SDK on the client
//     (see lib/hyperliquid/order.ts). This file owns the builder-code attribution
//     that rides on every order.

import { BUILDER, HL } from "../config";

const SIGNATURE_CHAIN_ID = parseInt(HL.signatureChainId, 16);
const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

// EIP-712 domain shared by all Hyperliquid user-signed actions.
export const userSignedDomain = {
  name: "HyperliquidSignTransaction",
  version: "1",
  chainId: SIGNATURE_CHAIN_ID,
  verifyingContract: ZERO_ADDR as `0x${string}`,
} as const;

// ── approveBuilderFee ───────────────────────────────────────────────────────
// Must be signed by the user's MAIN wallet (not an agent). One-time per user.
export function approveBuilderFeeTypedData(nonce = Date.now()) {
  const message = {
    hyperliquidChain: HL.hyperliquidChain,
    maxFeeRate: BUILDER.maxFeeRate,
    builder: BUILDER.address as `0x${string}`,
    nonce: BigInt(nonce),
  };
  return {
    domain: userSignedDomain,
    types: {
      "HyperliquidTransaction:ApproveBuilderFee": [
        { name: "hyperliquidChain", type: "string" },
        { name: "maxFeeRate", type: "string" },
        { name: "builder", type: "address" },
        { name: "nonce", type: "uint64" },
      ],
    },
    primaryType: "HyperliquidTransaction:ApproveBuilderFee" as const,
    message,
    // The action object posted to /exchange alongside the signature.
    action: {
      type: "approveBuilderFee",
      hyperliquidChain: HL.hyperliquidChain,
      signatureChainId: HL.signatureChainId,
      maxFeeRate: BUILDER.maxFeeRate,
      builder: BUILDER.address,
      nonce,
    },
  };
}

// ── approveAgent ────────────────────────────────────────────────────────────
// Delegates a session (agent/API) key that can place/cancel orders but NOT move
// funds. Signed by the main wallet. The agentAddress is the Turnkey embedded
// agent wallet (or a locally-generated key for BYO users).
export function approveAgentTypedData(params: {
  agentAddress: `0x${string}`;
  agentName?: string;
  nonce?: number;
}) {
  const nonce = params.nonce ?? Date.now();
  const agentName = params.agentName ?? "hyperliquid-us";
  const message = {
    hyperliquidChain: HL.hyperliquidChain,
    agentAddress: params.agentAddress,
    agentName,
    nonce: BigInt(nonce),
  };
  return {
    domain: userSignedDomain,
    types: {
      "HyperliquidTransaction:ApproveAgent": [
        { name: "hyperliquidChain", type: "string" },
        { name: "agentAddress", type: "address" },
        { name: "agentName", type: "string" },
        { name: "nonce", type: "uint64" },
      ],
    },
    primaryType: "HyperliquidTransaction:ApproveAgent" as const,
    message,
    action: {
      type: "approveAgent",
      hyperliquidChain: HL.hyperliquidChain,
      signatureChainId: HL.signatureChainId,
      agentAddress: params.agentAddress,
      agentName,
      nonce,
    },
  };
}

// ── Builder-code attribution ──────────────────────────────────────────────────
// Attached to every order so the fill is credited to our builder address.
// f is in tenths of a basis point and must be <= the user's approved maxFeeRate.
export interface BuilderField {
  b: string; // builder address
  f: number; // fee in tenths of a bip
}

export function builderField(): BuilderField {
  return { b: BUILDER.address, f: BUILDER.feeTenthsBip };
}

// Whether the builder fee applies to a given side/market. Builder codes do not
// apply to the BUY side of spot trades (plan §5.2). HIP-4 outcome markets charge
// on the sell/close side.
export function builderFeeApplies(params: {
  isSpot: boolean;
  isOutcome: boolean;
  isBuy: boolean;
}): boolean {
  if ((params.isSpot || params.isOutcome) && params.isBuy) return false;
  return true;
}
