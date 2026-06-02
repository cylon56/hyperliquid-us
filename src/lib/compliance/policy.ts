import "server-only";
import { env } from "../env";

// Counsel's answers become configuration, not code (plan §2.3). This module is
// the single place where jurisdiction + product eligibility is decided.

export type Product = "perps" | "spot" | "outcome";

export interface GeoSignal {
  // country from edge/IP geolocation
  ipCountry?: string;
  // country of residence derived from KYC
  kycCountry?: string;
  usState?: string;
}

export interface PolicyDecision {
  eligible: boolean;
  reason?: string;
  // products the user may trade given their jurisdiction
  allowedProducts: Product[];
}

export function enabledProducts(): Product[] {
  return env.compliance.enabledProducts
    .map((p) => p.toLowerCase())
    .filter((p): p is Product => ["perps", "spot", "outcome"].includes(p));
}

export function isOfacBlocked(country?: string): boolean {
  if (!country) return false;
  return env.compliance.ofacCountries.includes(country.toUpperCase());
}

// Decide eligibility from geo signals. KYC approval is checked separately;
// this is purely the jurisdiction gate.
export function evaluateGeo(signal: GeoSignal): PolicyDecision {
  const { ipCountry, kycCountry, usState } = signal;

  // Hard OFAC block on either signal.
  if (isOfacBlocked(ipCountry) || isOfacBlocked(kycCountry)) {
    return { eligible: false, reason: "ofac_blocked", allowedProducts: [] };
  }

  const allowed = env.compliance.allowedCountries;

  // KYC country is authoritative for eligibility; IP is corroborating.
  const country = (kycCountry ?? ipCountry ?? "").toUpperCase();
  if (!country) {
    return { eligible: false, reason: "no_country", allowedProducts: [] };
  }
  if (!allowed.includes(country)) {
    return { eligible: false, reason: "country_not_allowed", allowedProducts: [] };
  }

  // IP/KYC mismatch is flagged (not auto-eligible) — likely VPN or travel.
  if (ipCountry && kycCountry && ipCountry.toUpperCase() !== kycCountry.toUpperCase()) {
    return { eligible: false, reason: "geo_mismatch", allowedProducts: [] };
  }

  // US state-level exclusions (counsel-driven).
  if (country === "US" && usState) {
    if (env.compliance.blockedUsStates.includes(usState.toUpperCase())) {
      return { eligible: false, reason: "us_state_blocked", allowedProducts: [] };
    }
  }

  return { eligible: true, allowedProducts: enabledProducts() };
}
