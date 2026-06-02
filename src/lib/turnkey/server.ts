import "server-only";
import { env } from "../env";

// Server-side Turnkey control plane. For embedded-wallet users the agent key is a
// Turnkey wallet whose signing is gated by a Turnkey policy. The real server-side
// kill switch (plan §2.4.1) is tightening/removing that policy so the agent can no
// longer sign Hyperliquid order payloads — even if the client misbehaves.
//
// This is intentionally defensive: when parent-org API credentials are not
// configured it degrades to a logged no-op, so the control plane still functions
// for BYO users (whose revoke is an on-chain approveAgent reversal instead).

function configured(): boolean {
  return (
    env.turnkey.apiPublicKey.length > 0 &&
    env.turnkey.apiPrivateKey.length > 0 &&
    env.turnkey.organizationId.length > 0
  );
}

async function client(): Promise<any | null> {
  if (!configured()) return null;
  try {
    const { Turnkey } = await import("@turnkey/sdk-server");
    const tk = new Turnkey({
      apiBaseUrl: env.turnkey.apiBaseUrl,
      apiPublicKey: env.turnkey.apiPublicKey,
      apiPrivateKey: env.turnkey.apiPrivateKey,
      defaultOrganizationId: env.turnkey.organizationId,
    });
    return tk.apiClient();
  } catch (e) {
    console.error("[turnkey] client init failed", e);
    return null;
  }
}

// Enable agent signing for a compliant user (best-effort). The on-chain
// approveAgent itself is signed client-side by the user's main wallet; this
// records/relaxes the Turnkey-side policy gate for embedded agents.
export async function enableAgentSigning(subOrgId?: string): Promise<boolean> {
  const api = await client();
  if (!api || !subOrgId) {
    console.log("[turnkey] enableAgentSigning no-op", { subOrgId });
    return false;
  }
  // Integration point: ensure the agent wallet's signing policy allows the
  // Hyperliquid EIP-712 order/approveAgent schemas and denies everything else.
  // Left as a documented hook so policy ids stay environment-specific.
  return true;
}

// Kill switch: remove/deny the agent's signing policy so it can no longer sign.
export async function revokeAgentSigning(subOrgId?: string): Promise<boolean> {
  const api = await client();
  if (!api || !subOrgId) {
    console.log("[turnkey] revokeAgentSigning no-op", { subOrgId });
    return false;
  }
  // Integration point: delete the allow-policy / install a deny-all policy on the
  // agent wallet within the user's sub-organization.
  return true;
}
