import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.object({
  coin: z.string(),
  side: z.enum(["buy", "sell"]),
  size: z.string(),
  price: z.string().optional(),
  status: z.enum(["resting", "filled", "error", "canceled"]),
  oid: z.union([z.number(), z.string()]).optional(),
  raw: z.unknown().optional(),
});

// The client reports each order outcome here for the audit trail (plan §3.2 step 6).
// We are reconstructing the record, not originating it — orders never transit here.
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  await audit({
    address: session.address,
    eventType: "ORDER_RESULT",
    payload: parsed.data as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true });
}
