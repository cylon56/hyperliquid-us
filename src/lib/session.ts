import "server-only";
import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { env } from "./env";

export interface SessionData {
  // Lowercased EVM trading address that authenticated this session.
  address?: string;
  walletKind?: "EMBEDDED" | "EXTERNAL";
  turnkeySubOrgId?: string;
}

export const sessionOptions: SessionOptions = {
  password: env.sessionSecret,
  cookieName: "hlus_session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  },
};

export async function getSession() {
  return getIronSession<SessionData>(cookies(), sessionOptions);
}
