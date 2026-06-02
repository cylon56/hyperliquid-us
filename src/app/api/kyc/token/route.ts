import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { updateUser } from "@/lib/users";
import { createAccessToken } from "@/lib/sumsub/client";
import { audit } from "@/lib/audit";
import { DEMO_MODE } from "@/lib/config";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

// Mint a Sumsub WebSDK access token for the authenticated user. externalUserId is
// the trading address so the Sumsub applicant is bound to the on-chain identity.
// In demo mode KYC is stubbed: the user is instantly approved with a US residence.
export async function POST() {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  if (DEMO_MODE) {
    await updateUser(session.address, {
      status: "APPROVED" as any,
      countryOfResidence: env.compliance.allowedCountries[0] ?? "US",
      lastScreenedAt: new Date(),
    });
    await audit({ address: session.address, eventType: "KYC_DEMO_APPROVED", payload: {} });
    return NextResponse.json({ demo: true, approved: true });
  }

  try {
    const { token } = await createAccessToken(session.address);
    await updateUser(session.address, { status: "PENDING" as any }).catch(() => undefined);
    await audit({ address: session.address, eventType: "KYC_STARTED", payload: {} });
    return NextResponse.json({ token });
  } catch (e) {
    console.error("[kyc/token]", e);
    return NextResponse.json({ error: "sumsub_unavailable" }, { status: 502 });
  }
}
