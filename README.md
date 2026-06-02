# hyperliquid-us

A KYC-gated, **non-custodial** US frontend for trading on Hyperliquid HyperCore —
perps, spot, and HIP-4 outcome (prediction) markets — routed through a registered
**builder code**. Minimalist "Simple mode" built for people who do not know how to
trade. Orders are signed and submitted **client-side, directly to Hyperliquid**;
this app is the interface and the compliance gate, never the order path or a
custodian.

> This is the v0.1 MVP scaffold described in the development plan. Regulatory
> framing in the plan is input for counsel, not legal advice.

## What's here

| Area | Status |
|---|---|
| Next.js (App Router) + TypeScript + Tailwind, minimalist Simple-mode UI | ✅ |
| Onboarding: passkey (Turnkey) **or** BYO wallet (wagmi/viem) | ✅ |
| Sumsub KYC (WebSDK + signed webhook) + configurable geofencing | ✅ |
| Server-authoritative compliance gate + agent-wallet kill switch | ✅ |
| Builder-code attribution (EIP-712 approvals + per-order builder field) | ✅ |
| Curated perps / spot / outcome markets, plain-language buy/sell | ✅ |
| Pooled public-data **gateway** (one HL subscription, fan-out, Redis cache) | ✅ |
| Postgres (Prisma) audit + identity store, Redis cache | ✅ |
| Railway Dockerfiles + deploy config for web and gateway | ✅ |
| **Demo mode** — runs locally with zero integrations | ✅ |

## Architecture (matches plan §3, §8)

```
                ┌────────────────────────────────────────────┐
  Browser ──────┤ writes + user reads → DIRECT to Hyperliquid │  (user IP + budget)
  (signs EIP-712)└───────────────────────────────────────────┘
       │  public market data (WS)        ▲ control-plane (HTTPS)
       ▼                                 │
  ┌──────────────┐   pooled 1x sub   ┌───┴───────────────────────────┐
  │  gateway     │◀──────────────────│  web (Next.js)                │
  │  WS fan-out  │   Hyperliquid WS  │  - compliance gate            │
  │  + Redis     │                   │  - agent provision / revoke   │
  └──────────────┘                   │  - Sumsub webhook + audit log │
                                      └───┬───────────────────────────┘
                                          ▼
                                   Postgres + Redis
```

- **Writes and user-specific reads never transit this server.** The browser posts
  signed orders straight to Hyperliquid (plan §8.6).
- **Compliance is enforced at trading authority**, not by proxying orders: a
  user's agent (API) wallet + builder-fee approval are provisioned only when
  KYC + geofence pass, and revoked the instant status changes (plan §2.4, §6.3).
- **The gateway is the only thing that talks to Hyperliquid from our IPs**, and
  only for shared public data.

## Quick start (demo mode — no integrations)

Runs the whole flow with an in-memory store, stubbed KYC, and synthetic prices.
No Postgres, Redis, Turnkey, Sumsub, or gateway required.

```bash
npm install
echo "NEXT_PUBLIC_DEMO_MODE=1" > .env.local
npm run dev
# open http://localhost:3000 → "Continue in demo mode"
```

Walk through: connect (demo) → verify (auto-approved) → enable trading → trade
Simple-mode perps/spot and YES/NO outcome markets with live-looking prices.

## Local development (real integrations)

```bash
cp .env.example .env.local      # fill in the values you have
# Postgres + Redis (e.g. via Docker) reachable at DATABASE_URL / REDIS_URL
npx prisma migrate dev          # create the schema
npm run dev                     # web app on :3000

# in another terminal — the public-data gateway
cd gateway && npm install && npm run dev   # ws://localhost:8080/ws
```

Set at minimum: `SESSION_SECRET`, `DATABASE_URL`, `REDIS_URL`,
`NEXT_PUBLIC_BUILDER_ADDRESS`, and the gateway URLs. Add Turnkey + Sumsub keys to
exercise those paths (see [DEPLOYMENT.md](./DEPLOYMENT.md)).

## Project layout

```
src/
  app/                      Next.js App Router (pages + control-plane API routes)
    api/                    health, auth, compliance, kyc, agent, markets, audit
    page.tsx                landing + onboarding
    kyc/ trade/ positions/  Simple-mode surfaces
  components/               Header, Onboarding, TradePanel, OutcomeCard, PriceLine…
  hooks/                    useEligibility, useMid (market data)
  lib/
    config.ts               public config (HL network, builder, demo flag)
    env.ts                  server-only secrets + policy config
    compliance/             jurisdiction policy, geofence, eligibility
    hyperliquid/            EIP-712 action builders, builder field, order placement
    sumsub/                 Sumsub REST client + webhook verification
    turnkey/                server-side agent signing kill switch
    users.ts                user repo (Prisma in prod, in-memory in demo)
    audit.ts db.ts redis.ts session.ts markets.ts
  prisma/schema.prisma      identity ↔ address ↔ compliance ↔ agent ↔ audit
gateway/                    standalone pooled public-data service
```

## Configuration that maps to counsel decisions

These are policy, not code (plan §2.3) — set per launch jurisdiction:

- `COMPLIANCE_ALLOWED_COUNTRIES` (default `US`)
- `COMPLIANCE_BLOCKED_US_STATES`
- `COMPLIANCE_ENABLED_PRODUCTS` (default `spot,outcome` — perps intentionally off)
- `COMPLIANCE_OFAC_COUNTRIES`

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for step-by-step Railway, Turnkey, and Sumsub
setup, including the initial deployment.

## Security & scope notes

- Session login here trusts the connected wallet/passkey; **add a SIWE nonce
  challenge before production** (marked in `api/auth/session`).
- Turnkey/agent on-chain approvals are signed by the user's main wallet client-side;
  the server's role is to gate and to operate the kill switch.
- The name contains "Hyperliquid" (another project's mark) — clear trademark /
  non-affiliation posture with counsel before any public-facing use (plan §11.5).
