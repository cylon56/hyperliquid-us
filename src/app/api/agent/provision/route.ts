import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { getUser, updateUser } from "@/lib/users";
import { computeEligibility } from "@/lib/compliance/eligibility";
import { ipCountryFromHeaders } from "@/lib/compliance/geofence";
import { enableAgentSigning } from "@/lib/turnkey/server";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({
  // Agent (API) wallet address the user just approved on-chain via approveAgent.
  agentAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  // Whether the client also completed approveBuilderFee.
  builderApproved: z.boolean().optional(),
});

// Records that a compliant user has provisioned their agent key + builder approval.
// The server only allows this for APPROVED + geo-eligible users — this is the
// trading-authority chokepoint (plan §2.4.1). The on-chain approvals themselves are
// signed client-side by the user's main wallet.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const user = await getUser(session.address);
  const elig = computeEligibility(user, ipCountryFromHeaders());

  // Must be KYC-approved + geo-eligible before any agent key is honored.
  if (!user || user.status !== "APPROVED" || elig.needs.geo) {
    return NextResponse.json(
      { error: "not_eligible", reason: elig.reason },
      { status: 403 },
    );
  }

  await enableAgentSigning(user.turnkeySubOrgId ?? undefined);

  const updated = await updateUser(session.address, {
    agentStatus: "PROVISIONED" as any,
    agentAddress: parsed.data.agentAddress.toLowerCase(),
    agentApprovedAt: new Date(),
    agentRevokedAt: null,
    builderApproved: parsed.data.builderApproved ?? user.builderApproved,
  });
  if (!updated) {
    return NextResponse.json({ error: "update_failed" }, { status: 500 });
  }

  await audit({
    userId: user.id,
    address: session.address,
    eventType: "AGENT_PROVISIONED",
    payload: { agentAddress: parsed.data.agentAddress, builderApproved: updated.builderApproved },
  });

  return NextResponse.json({
    ok: true,
    eligibility: computeEligibility(updated, ipCountryFromHeaders()),
  });
}
