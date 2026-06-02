import "server-only";
import crypto from "node:crypto";
import { env } from "../env";

// Minimal Sumsub REST client. Auth uses HMAC-SHA256 over
// (ts + METHOD + path + body) signed with the secret key, plus the app token.
// Docs: https://docs.sumsub.com/reference/authentication

function sign(ts: number, method: string, path: string, body: string): string {
  const data = ts + method.toUpperCase() + path + body;
  return crypto
    .createHmac("sha256", env.sumsub.secretKey)
    .update(data)
    .digest("hex");
}

async function sumsubFetch(
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const ts = Math.floor(Date.now() / 1000);
  const payload = body ? JSON.stringify(body) : "";
  const signature = sign(ts, method, path, payload);

  return fetch(env.sumsub.baseUrl + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-App-Token": env.sumsub.appToken,
      "X-App-Access-Sig": signature,
      "X-App-Access-Ts": String(ts),
    },
    body: payload || undefined,
    cache: "no-store",
  });
}

// Create a short-lived access token the browser WebSDK uses to launch the flow.
// externalUserId ties the Sumsub applicant to our user (we use the trading address).
export async function createAccessToken(
  externalUserId: string,
  levelName = env.sumsub.levelName,
): Promise<{ token: string; userId: string }> {
  const path = `/resources/accessTokens?userId=${encodeURIComponent(
    externalUserId,
  )}&levelName=${encodeURIComponent(levelName)}`;
  const res = await sumsubFetch("POST", path);
  if (!res.ok) {
    throw new Error(`sumsub accessToken failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as { token: string; userId: string };
}

export interface ApplicantData {
  id: string;
  externalUserId?: string;
  review?: {
    reviewResult?: { reviewAnswer?: "GREEN" | "RED"; reviewRejectType?: string };
    reviewStatus?: string;
  };
  info?: { country?: string; addresses?: Array<{ state?: string }> };
}

export async function getApplicant(applicantId: string): Promise<ApplicantData> {
  const path = `/resources/applicants/${applicantId}/one`;
  const res = await sumsubFetch("GET", path);
  if (!res.ok) {
    throw new Error(`sumsub getApplicant failed: ${res.status}`);
  }
  return (await res.json()) as ApplicantData;
}

// Verify an inbound webhook. Sumsub signs the raw body with the webhook secret;
// the digest + algorithm arrive in headers.
export function verifyWebhook(
  rawBody: string,
  digestHeader: string | null,
  algHeader: string | null,
): boolean {
  if (!digestHeader || !env.sumsub.webhookSecret) return false;
  const alg = (algHeader ?? "HMAC_SHA256_HEX").toUpperCase();
  const hashAlg = alg.includes("SHA1")
    ? "sha1"
    : alg.includes("SHA512")
      ? "sha512"
      : "sha256";
  const computed = crypto
    .createHmac(hashAlg, env.sumsub.webhookSecret)
    .update(rawBody)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(computed),
      Buffer.from(digestHeader),
    );
  } catch {
    return false;
  }
}
