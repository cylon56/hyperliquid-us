"use client";

import { useQuery } from "@tanstack/react-query";
import { api, type StatusResponse } from "@/lib/client/api";

// Polls server-authoritative eligibility. The trading UI obeys this; it is the
// source of truth, not local state.
export function useEligibility() {
  return useQuery({
    queryKey: ["eligibility"],
    queryFn: () => api<StatusResponse>("/api/compliance/status"),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}
