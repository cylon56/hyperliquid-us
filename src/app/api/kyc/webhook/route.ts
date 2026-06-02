import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { verifyWebhook, getApplicant } from "@/lib/sumsub/client";
import { evaluateGeo } from "@/lib/compliance/policy";
import { revokeAgentSigning } from "@/lib/turnkey/server";

export const dynamic = "force-dynamic";

// Sumsub posts review decisions here. We verify the signature, then translate the
// decision + KYC-derived country into our server-authoritative compliance status.
// A disqualifying outcome (RED / re-screen hit) revokes trading authority.
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const ok = verifyWebhook(
    raw,
    req.headers.get("x-payload-digest"),
    req.headers.get("x-payload-digest-alg"),
  );
  if (!ok) {
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const applicantId: string | undefined = body.applicantId;
  const externalUserId: string | undefined = body.externalUserId;
  const type: string = body.type ?? "";
  const address = externalUserId?.toLowerCase();

  if (!address) {
    // Acknowledge to stop retries, but nothing to map.
    return NextResponse.json({ ok: true, ignored: "no_external_user" });
  }

  // Pull authoritative applicant data (country, review answer) from Sumsub.
  let country: string | undefined;
  let usState: string | undefined;
  let reviewAnswer: "GREEN" | "RED" | undefined;
  let rejectType: string | undefined;
  try {
    if (applicantId) {
      const a = await getApplicant(applicantId);
      country = a.info?.country;
      usState = a.info?.addresses?.[0]?.state;
      reviewAnswer = a.review?.reviewResult?.reviewAnswer;
      rejectType = a.review?.reviewResult?.reviewRejectType;
    }
  } catch (e) {
    console.error("[kyc/webhook] getApplicant failed", e);
  }

  // Fallbacks from the webhook payload itself.
  reviewAnswer = reviewAnswer ?? body.reviewResult?.reviewAnswer;
  rejectType = rejectType ?? body.reviewResult?.reviewRejectType;

  const user = await prisma.user.findUnique({ where: { address } });
  if (!user) {
    return NextResponse.json({ ok: true, ignored: "unknown_user" });
  }

  const isApplicantReviewed =
    type === "applicantReviewed" || type === "applicantWorkflowCompleted";
  const isOnHold = type === "applicantOnHold" || type === "applicantPending";

  let nextStatus = user.status as string;
  let rejectionReason: string | null = user.rejectionReason ?? null;

  if (isApplicantReviewed) {
    if (reviewAnswer === "GREEN") {
      // KYC passed — now apply the geofence using KYC-derived country.
      const geo = evaluateGeo({ kycCountry: country, usState });
      if (geo.eligible) {
        nextStatus = "APPROVED";
        rejectionReason = null;
      } else {
        nextStatus = "REJECTED";
        rejectionReason = `geo:${geo.reason}`;
      }
    } else if (reviewAnswer === "RED") {
      // FINAL reject => REJECTED; RETRY => back to PENDING for resubmission.
      nextStatus = rejectType === "RETRY" ? "PENDING" : "REJECTED";
      rejectionReason = rejectType ?? "red";
    }
  } else if (isOnHold) {
    nextStatus = "ON_HOLD";
  }

  // If the user was previously APPROVED and is now anything else, revoke authority.
  const losingAuthority =
    user.status === "APPROVED" && nextStatus !== "APPROVED";

  await prisma.user.update({
    where: { address },
    data: {
      status: nextStatus as any,
      sumsubApplicantId: applicantId ?? user.sumsubApplicantId,
      countryOfResidence: country ?? user.countryOfResidence,
      usState: usState ?? user.usState,
      rejectionReason,
      lastScreenedAt: new Date(),
      ...(losingAuthority
        ? { agentStatus: "REVOKED", agentRevokedAt: new Date(), builderApproved: false }
        : {}),
    },
  });

  if (losingAuthority) {
    await revokeAgentSigning(user.turnkeySubOrgId ?? undefined);
  }

  await audit({
    userId: user.id,
    address,
    eventType: "KYC_DECISION",
    payload: { type, reviewAnswer, rejectType, country, usState, nextStatus, losingAuthority },
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}
