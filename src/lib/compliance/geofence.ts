import "server-only";
import { headers } from "next/headers";

// Extract the best-available country signal from edge/CDN headers. Works behind
// Cloudflare (cf-ipcountry) and most CDNs (x-vercel-ip-country, etc.). Railway
// itself does not geolocate, so a CDN in front is required for IP geofencing
// (plan §8.4 rule 5). Falls back to undefined when no signal is present.
export function ipCountryFromHeaders(): string | undefined {
  const h = headers();
  const candidates = [
    "cf-ipcountry",
    "x-vercel-ip-country",
    "x-geo-country",
    "x-country-code",
  ];
  for (const key of candidates) {
    const v = h.get(key);
    if (v && v !== "XX" && v.length === 2) return v.toUpperCase();
  }
  return undefined;
}

export function clientIpFromHeaders(): string | undefined {
  const h = headers();
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim();
  return h.get("x-real-ip") ?? undefined;
}
