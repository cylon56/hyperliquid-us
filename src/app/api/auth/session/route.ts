import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { getUser, upsertUser } from "@/lib/users";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Current session + user record.
export async function GET() {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ authenticated: false });
  }
  const user = await getUser(session.address);
  return NextResponse.json({
    authenticated: true,
    address: session.address,
    walletKind: session.walletKind,
    user: user
      ? { status: user.status, agentStatus: user.agentStatus, builderApproved: user.builderApproved }
      : null,
  });
}

const loginSchema = z.object({
  address: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  walletKind: z.enum(["EMBEDDED", "EXTERNAL"]),
  turnkeySubOrgId: z.string().optional(),
});

// Establish a session for a wallet address. In production this should verify a
// signed SIWE-style nonce; the scaffold trusts the connected wallet/passkey flow
// and records the binding. (Integration point: add nonce challenge + verify.)
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const address = parsed.data.address.toLowerCase();

  const user = await upsertUser({
    address,
    walletKind: parsed.data.walletKind,
    turnkeySubOrgId: parsed.data.turnkeySubOrgId,
  });

  const session = await getSession();
  session.address = address;
  session.walletKind = parsed.data.walletKind;
  session.turnkeySubOrgId = parsed.data.turnkeySubOrgId;
  await session.save();

  await audit({
    userId: user.id,
    address,
    eventType: "SESSION_LOGIN",
    payload: { walletKind: parsed.data.walletKind },
  });

  return NextResponse.json({ ok: true, address });
}

export async function DELETE() {
  const session = await getSession();
  session.destroy();
  return NextResponse.json({ ok: true });
}
