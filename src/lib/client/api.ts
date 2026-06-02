// Thin fetch helpers for the control-plane API (client-side).

export async function api<T = unknown>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${text}`);
  }
  return (await res.json()) as T;
}

export interface Eligibility {
  canTrade: boolean;
  reason?: string;
  status: string;
  agentProvisioned: boolean;
  builderApproved: boolean;
  allowedProducts: Array<"perps" | "spot" | "outcome">;
  needs: { kyc: boolean; geo: boolean; agent: boolean; builder: boolean };
}

export interface StatusResponse {
  authenticated: boolean;
  address?: string;
  ipCountry?: string | null;
  eligibility: Eligibility;
}
