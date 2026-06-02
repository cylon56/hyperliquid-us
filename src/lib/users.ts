import "server-only";
import type { User } from "@prisma/client";
import { DEMO_MODE } from "./config";
import { prisma } from "./db";

// User repository. In DEMO_MODE it is backed by an in-memory Map so the app runs
// with no database; otherwise it delegates to Prisma/Postgres. Keeping all user
// reads/writes behind this interface means routes don't branch on demo mode.

const globalForDemo = globalThis as unknown as {
  demoUsers: Map<string, User> | undefined;
};
const demoUsers: Map<string, User> =
  globalForDemo.demoUsers ?? (globalForDemo.demoUsers = new Map());

function demoUser(
  address: string,
  walletKind: "EMBEDDED" | "EXTERNAL",
  turnkeySubOrgId?: string | null,
): User {
  return {
    id: "demo-" + address,
    address,
    walletKind,
    turnkeySubOrgId: turnkeySubOrgId ?? null,
    email: null,
    status: "UNVERIFIED",
    sumsubApplicantId: null,
    countryOfResidence: null,
    usState: null,
    lastScreenedAt: null,
    rejectionReason: null,
    agentStatus: "NONE",
    agentAddress: null,
    agentApprovedAt: null,
    agentRevokedAt: null,
    builderApproved: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as User;
}

export async function getUser(address: string): Promise<User | null> {
  const addr = address.toLowerCase();
  if (DEMO_MODE) return demoUsers.get(addr) ?? null;
  return prisma.user.findUnique({ where: { address: addr } });
}

export async function upsertUser(params: {
  address: string;
  walletKind: "EMBEDDED" | "EXTERNAL";
  turnkeySubOrgId?: string | null;
}): Promise<User> {
  const addr = params.address.toLowerCase();
  if (DEMO_MODE) {
    const existing = demoUsers.get(addr);
    const next =
      existing ?? demoUser(addr, params.walletKind, params.turnkeySubOrgId);
    if (params.turnkeySubOrgId) next.turnkeySubOrgId = params.turnkeySubOrgId;
    demoUsers.set(addr, next);
    return next;
  }
  return prisma.user.upsert({
    where: { address: addr },
    create: {
      address: addr,
      walletKind: params.walletKind,
      turnkeySubOrgId: params.turnkeySubOrgId ?? undefined,
    },
    update: { turnkeySubOrgId: params.turnkeySubOrgId ?? undefined },
  });
}

export async function updateUser(
  address: string,
  data: Partial<User>,
): Promise<User | null> {
  const addr = address.toLowerCase();
  if (DEMO_MODE) {
    const existing = demoUsers.get(addr);
    if (!existing) return null;
    const next = { ...existing, ...data, updatedAt: new Date() } as User;
    demoUsers.set(addr, next);
    return next;
  }
  return prisma.user
    .update({ where: { address: addr }, data: data as any })
    .catch(() => null);
}
