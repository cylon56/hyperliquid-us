import { Onboarding } from "@/components/Onboarding";
import { builderFeePercent } from "@/lib/config";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="pt-6 text-center">
        <h1 className="text-3xl font-bold tracking-tight">
          Trade simply. Verified and non-custodial.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-muted">
          Buy and sell on Hyperliquid in plain language — perps, spot, and
          yes/no outcome markets. Your keys, your funds. We never hold either.
        </p>
      </section>

      <Onboarding />

      <section className="grid grid-cols-3 gap-3 text-center">
        {[
          ["Non-custodial", "Funds and keys stay with you"],
          ["Plain language", "No order book, no jargon"],
          [`${builderFeePercent()} fee`, "Shown on every trade"],
        ].map(([t, d]) => (
          <div key={t} className="card">
            <div className="font-semibold">{t}</div>
            <div className="label mt-1">{d}</div>
          </div>
        ))}
      </section>
    </div>
  );
}
