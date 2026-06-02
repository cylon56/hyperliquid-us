// Server-only environment access. Importing this from a client component is a
// build-time error in Next when it pulls secrets, so keep it server-side.
import "server-only";

function required(name: string, value: string | undefined): string {
  if (!value || value.length === 0) {
    // Defer hard failure to first use rather than crashing the whole app at
    // import time — some routes (health, public market config) don't need every key.
    return "";
  }
  return value;
}

export const env = {
  sessionSecret:
    process.env.SESSION_SECRET ??
    "dev-only-insecure-session-secret-change-me-32+chars",

  databaseUrl: process.env.DATABASE_URL ?? "",
  redisUrl: process.env.REDIS_URL ?? "",

  sumsub: {
    appToken: required("SUMSUB_APP_TOKEN", process.env.SUMSUB_APP_TOKEN),
    secretKey: required("SUMSUB_SECRET_KEY", process.env.SUMSUB_SECRET_KEY),
    baseUrl: process.env.SUMSUB_BASE_URL ?? "https://api.sumsub.com",
    levelName: process.env.SUMSUB_LEVEL_NAME ?? "basic-kyc-level",
    webhookSecret:
      required("SUMSUB_WEBHOOK_SECRET", process.env.SUMSUB_WEBHOOK_SECRET),
  },

  turnkey: {
    apiPublicKey: process.env.TURNKEY_API_PUBLIC_KEY ?? "",
    apiPrivateKey: process.env.TURNKEY_API_PRIVATE_KEY ?? "",
    organizationId: process.env.TURNKEY_ORGANIZATION_ID ?? "",
    apiBaseUrl:
      process.env.NEXT_PUBLIC_TURNKEY_API_BASE_URL ?? "https://api.turnkey.com",
  },

  compliance: {
    allowedCountries: csv(process.env.COMPLIANCE_ALLOWED_COUNTRIES ?? "US"),
    blockedUsStates: csv(process.env.COMPLIANCE_BLOCKED_US_STATES ?? ""),
    enabledProducts: csv(
      process.env.COMPLIANCE_ENABLED_PRODUCTS ?? "spot,outcome",
    ),
    ofacCountries: csv(
      process.env.COMPLIANCE_OFAC_COUNTRIES ?? "CU,IR,KP,SY,RU",
    ),
  },
};

function csv(v: string): string[] {
  return v
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}
