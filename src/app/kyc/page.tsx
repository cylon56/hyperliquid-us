"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { useEligibility } from "@/hooks/useEligibility";

// Loads the Sumsub WebSDK and launches the verification flow with a server-minted
// access token. The decision arrives asynchronously via the Sumsub webhook, which
// updates server-authoritative compliance status (plan §6.1).
export default function KycPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { data: status } = useEligibility();
  const qc = useQueryClient();
  const launched = useRef(false);

  useEffect(() => {
    if (launched.current) return;
    launched.current = true;

    async function launch() {
      try {
        const res = await api<{ token?: string; demo?: boolean }>("/api/kyc/token", {
          method: "POST",
        });
        // Demo mode: verification is stubbed and already approved server-side.
        if (res.demo || !res.token) {
          await qc.invalidateQueries();
          setLoading(false);
          return;
        }
        const token = res.token;
        const sdk = await loadSnsWebSdk();
        const instance = sdk
          .init(token, async () => {
            // Token expired — mint a fresh one.
            const r = await api<{ token: string }>("/api/kyc/token", { method: "POST" });
            return r.token;
          })
          .withConf({ lang: "en" })
          .onMessage((type: string) => {
            if (type === "idCheck.onApplicantStatusChanged") {
              // refresh eligibility shortly after status changes
            }
          })
          .build();
        instance.launch("#sumsub-websdk");
        setLoading(false);
      } catch (e: any) {
        setError(
          e?.message?.includes("sumsub_unavailable")
            ? "Verification is not configured yet. Set Sumsub keys to enable KYC."
            : (e?.message ?? "Failed to start verification"),
        );
        setLoading(false);
      }
    }
    launch();
  }, [qc]);

  const approved = status?.eligibility?.status === "APPROVED";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Verify your identity</h1>
        <Link href="/" className="pill border-border">
          Back
        </Link>
      </div>

      {approved && (
        <div className="card text-center">
          <p className="font-medium" style={{ color: "rgb(var(--up))" }}>
            You&apos;re verified.
          </p>
          <Link href="/" className="btn-primary mt-3 inline-block">
            Continue
          </Link>
        </div>
      )}

      {loading && !error && (
        <div className="card text-center text-muted">Loading verification…</div>
      )}
      {error && <div className="card text-center text-down">{error}</div>}

      <div id="sumsub-websdk" ref={containerRef} className="min-h-[400px]" />
    </div>
  );
}

// Dynamically load Sumsub's WebSDK bundle from their CDN.
function loadSnsWebSdk(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any;
    if (w.snsWebSdk) return resolve(w.snsWebSdk);
    const s = document.createElement("script");
    s.src = "https://static.sumsub.com/idensic/static/sns-websdk-builder.js";
    s.async = true;
    s.onload = () => (w.snsWebSdk ? resolve(w.snsWebSdk) : reject(new Error("snsWebSdk missing")));
    s.onerror = () => reject(new Error("Failed to load Sumsub WebSDK"));
    document.body.appendChild(s);
  });
}
