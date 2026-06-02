import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getUser } from "@/lib/users";
import { computeEligibility } from "@/lib/compliance/eligibility";
import { ipCountryFromHeaders } from "@/lib/compliance/geofence";

export const dynamic = "force-dynamic";

// Server-authoritative eligibility. The trading UI must call this and obey it;
// the client cannot grant itself authority the server has not provisioned.
export async function GET() {
  const session = await getSession();
  const ipCountry = ipCountryFromHeaders();

  if (!session.address) {
    return NextResponse.json({
      authenticated: false,
      eligibility: computeEligibility(null, ipCountry),
    });
  }

  const user = await getUser(session.address);
  return NextResponse.json({
    authenticated: true,
    address: session.address,
    ipCountry: ipCountry ?? null,
    eligibility: computeEligibility(user, ipCountry),
  });
}
