import "server-only";
import type { User } from "@prisma/client";
import { evaluateGeo, enabledProducts, type Product } from "./policy";

export interface Eligibility {
  // Can the user reach the trading surface at all?
  canTrade: boolean;
  // Why not (for UI messaging)
  reason?: string;
  status: string;
  agentProvisioned: boolean;
  builderApproved: boolean;
  allowedProducts: Product[];
  needs: {
    kyc: boolean;
    geo: boolean;
    agent: boolean;
    builder: boolean;
  };
}

// The single server-authoritative eligibility computation. The client cannot
// grant itself authority the server has not provisioned (plan §2.4.1).
export function computeEligibility(
  user: User | null,
  ipCountry?: string,
): Eligibility {
  const base: Eligibility = {
    canTrade: false,
    status: user?.status ?? "UNVERIFIED",
    agentProvisioned: user?.agentStatus === "PROVISIONED",
    builderApproved: user?.builderApproved ?? false,
    allowedProducts: [],
    needs: { kyc: true, geo: true, agent: true, builder: true },
  };

  if (!user) {
    base.reason = "no_user";
    return base;
  }

  // KYC gate
  if (user.status !== "APPROVED") {
    base.reason =
      user.status === "PENDING"
        ? "kyc_pending"
        : user.status === "REJECTED"
          ? "kyc_rejected"
          : user.status === "REVOKED"
            ? "revoked"
            : "kyc_required";
    base.needs.kyc = true;
    return base;
  }
  base.needs.kyc = false;

  // Geo gate (KYC country authoritative, IP corroborating)
  const geo = evaluateGeo({
    ipCountry,
    kycCountry: user.countryOfResidence ?? undefined,
    usState: user.usState ?? undefined,
  });
  if (!geo.eligible) {
    base.reason = geo.reason;
    return base;
  }
  base.needs.geo = false;
  base.allowedProducts = geo.allowedProducts.length
    ? geo.allowedProducts
    : enabledProducts();

  // Trading-authority gate: agent key + builder approval must be provisioned.
  base.needs.agent = user.agentStatus !== "PROVISIONED";
  base.needs.builder = !user.builderApproved;

  base.canTrade =
    user.agentStatus === "PROVISIONED" && user.builderApproved;
  if (!base.canTrade) {
    base.reason = base.needs.agent ? "agent_not_provisioned" : "builder_not_approved";
  }
  return base;
}
