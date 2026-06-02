import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getUser } from "@/lib/users";
import { computeEligibility } from "@/lib/compliance/eligibility";
import { ipCountryFromHeaders } from "@/lib/compliance/geofence";
import { marketsForProducts } from "@/lib/markets";
import { enabledProducts } from "@/lib/compliance/policy";

export const dynamic = "force-dynamic";

// Curated markets filtered by the caller's jurisdiction-allowed products.
// Unauthenticated callers see the launch-enabled product set as a preview.
export async function GET() {
  const session = await getSession();
  const ipCountry = ipCountryFromHeaders();

  let allowed = enabledProducts();
  if (session.address) {
    const user = await getUser(session.address);
    const elig = computeEligibility(user, ipCountry);
    if (elig.allowedProducts.length) allowed = elig.allowedProducts;
  }

  return NextResponse.json({ markets: marketsForProducts(allowed), allowedProducts: allowed });
}
