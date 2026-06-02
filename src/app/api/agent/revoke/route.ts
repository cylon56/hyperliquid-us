import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getUser, updateUser } from "@/lib/users";
import { revokeAgentSigning } from "@/lib/turnkey/server";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Near-real-time kill switch (plan §2.4.1). Sets the user's trading authority to
// REVOKED and tightens the Turnkey signing policy for embedded agents. A user with
// a revoked agent key cannot place orders regardless of client state.
export async function POST() {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const user = await getUser(session.address);
  if (!user) return NextResponse.json({ error: "no_user" }, { status: 404 });

  await revokeAgentSigning(user.turnkeySubOrgId ?? undefined);

  await updateUser(session.address, {
    agentStatus: "REVOKED" as any,
    agentRevokedAt: new Date(),
    builderApproved: false,
  });

  await audit({
    userId: user.id,
    address: session.address,
    eventType: "AGENT_REVOKED",
    payload: { initiatedBy: "user" },
  });

  return NextResponse.json({ ok: true });
}
