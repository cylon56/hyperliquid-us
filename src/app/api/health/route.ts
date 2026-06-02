import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Railway healthcheck target. Stays cheap: does not touch DB/Redis so a transient
// datastore blip doesn't flap the deployment.
export function GET() {
  return NextResponse.json({ ok: true, service: "hyperliquid-us-web", ts: Date.now() });
}
