import "server-only";
import { prisma } from "./db";
import { DEMO_MODE } from "./config";

// Append-only audit writer. Every compliance decision and reported trade outcome
// goes here so each on-chain address is reconstructable to a verified identity
// and a decision (plan §2.2, §6.3).
export async function audit(params: {
  userId?: string;
  address?: string;
  eventType: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  if (DEMO_MODE) {
    console.log("[audit:demo]", params.eventType, params.payload);
    return;
  }
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        address: params.address?.toLowerCase(),
        eventType: params.eventType,
        payload: params.payload as object,
      },
    });
  } catch (e) {
    // Never let audit failure break the request path; surface in logs.
    console.error("[audit] write failed", params.eventType, e);
  }
}
