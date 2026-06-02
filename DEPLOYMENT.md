# Deployment guide — hyperliquid-us

This walks through an **initial deployment to Railway**, plus the **Turnkey** and
**Sumsub KYC** setup the app integrates with. Two services deploy from this one
repo: the **web** app (Next.js, control plane) and the **gateway** (pooled HL
public-data fan-out).

> Order of operations: provision integrations (Turnkey, Sumsub) → fund the builder
> address → deploy to Railway → wire the Sumsub webhook back to the deployed URL.
> You can also deploy first in **demo mode** to validate the pipeline (see §6).

---

## 0. Prerequisites

- A GitHub repo (`cylon56/hyperliquid-us`) connected to Railway.
- A funded **builder address** (an EVM wallet you control) — see §3.
- Accounts: [Railway](https://railway.app) (Pro plan recommended for launch),
  [Turnkey](https://app.turnkey.com), [Sumsub](https://sumsub.com).
- Optional but recommended: a Cloudflare (or similar CDN) zone in front of the web
  service for static caching **and IP-based geofencing headers** (`cf-ipcountry`).

---

## 1. Turnkey (embedded passkey wallet — the default onboarding path)

The embedded wallet is created in-app via passkey; the private key lives in a
Turnkey secure enclave and is never exposed to this app, the browser, or Turnkey
staff. Signing is scoped by Turnkey policy to Hyperliquid EIP-712 schemas.

1. **Create an organization** in the Turnkey dashboard (Account Setup).
2. **Enable the Auth Proxy** (Wallet Kit section). Turn on **passkeys** (and email
   OTP if you want a fallback). Save.
3. Copy the **Organization ID** and the **Auth Proxy config ID**. Set:
   - `NEXT_PUBLIC_TURNKEY_ORG_ID`
   - `NEXT_PUBLIC_TURNKEY_AUTH_PROXY_CONFIG_ID`
   - `NEXT_PUBLIC_TURNKEY_API_BASE_URL=https://api.turnkey.com`
4. **Parent-org API key** (for the server-side kill switch). In the dashboard
   create an API key pair for your org and set the server-only vars:
   - `TURNKEY_API_PUBLIC_KEY`
   - `TURNKEY_API_PRIVATE_KEY`
   - `TURNKEY_ORGANIZATION_ID`
5. **Scope agent signing with a policy.** For embedded agent wallets, add a
   Turnkey policy that allows only Hyperliquid EIP-712 payloads
   (`PAYLOAD_ENCODING_EIP712`, primary types `HyperliquidTransaction:*` and the
   `Agent` order struct) and denies everything else. The control plane relaxes /
   removes this policy in `src/lib/turnkey/server.ts`
   (`enableAgentSigning` / `revokeAgentSigning`) — fill in your policy IDs there.

If `NEXT_PUBLIC_TURNKEY_ORG_ID` is left empty, the passkey path is hidden and only
the BYO-wallet path (wagmi/viem) is offered. The app still builds and runs.

**BYO wallet (optional):** set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` to enable
WalletConnect alongside injected wallets (MetaMask/Rabby).

---

## 2. Sumsub KYC

1. In the Sumsub dashboard create a **verification level** (e.g. a basic ID +
   liveness level). Note its **level name** → `SUMSUB_LEVEL_NAME`.
2. Get your **App Token** and **Secret Key** (Dev space → App Tokens):
   - `SUMSUB_APP_TOKEN`
   - `SUMSUB_SECRET_KEY`
   - `SUMSUB_BASE_URL=https://api.sumsub.com`
3. **Webhook:** after the app is deployed (§5), add a webhook in Sumsub pointing to
   `https://<your-web-domain>/api/kyc/webhook`. Subscribe to applicant-review
   events (`applicantReviewed`, `applicantOnHold`, `applicantWorkflowCompleted`).
   Set the webhook secret in both Sumsub and `SUMSUB_WEBHOOK_SECRET`.

How it flows:
- The browser requests a short-lived access token (`POST /api/kyc/token`) bound to
  the user's trading address (`externalUserId`), and launches the WebSDK.
- Sumsub posts the decision to `/api/kyc/webhook`. The app verifies the
  `x-payload-digest` signature, pulls authoritative applicant data (country, review
  answer), then sets server-side compliance status and applies the geofence.
- A `GREEN` review + passing geofence → `APPROVED`. Anything disqualifying after a
  prior approval → status downgrade **and** agent-key revocation (kill switch).

---

## 3. Builder code

1. Choose / create the **builder address** and set
   `NEXT_PUBLIC_BUILDER_ADDRESS`.
2. **Fund it with ≥ 100 USDC perps account value** on the network you launch on
   (testnet first, then mainnet) — Hyperliquid requires this to use builder codes.
   Ensure the account is in **standard** account-abstraction mode.
3. Fee config (defaults shown):
   - `NEXT_PUBLIC_BUILDER_FEE_TENTHS_BIP=10`  → charged fee = 1 bip (0.01%)
   - `NEXT_PUBLIC_BUILDER_MAX_FEE_RATE=0.1%`  → approved max (headroom; perps cap
     0.1%, spot cap 1%). Users sign `approveBuilderFee` for this max once.
4. Network: `NEXT_PUBLIC_HL_NETWORK=testnet` (or `mainnet`). This drives chain ids,
   API endpoints, and the `hyperliquidChain` field automatically.

Builder fees do not apply to the **buy side of spot** or to outcome-market opens
(charged on close/settle) — the app already accounts for this in
`builderFeeApplies()` and the displayed fee line.

---

## 4. Provision Railway services

Create one Railway **project** with the following services. Use **private
networking** between them to avoid egress charges (plan §8.3).

### 4a. Datastores (managed plugins)
- **PostgreSQL** plugin → exposes `DATABASE_URL`.
- **Redis** plugin → exposes `REDIS_URL`.

### 4b. Web service (this repo root)
- New service → Deploy from the GitHub repo. Root directory: `/` (repo root).
- Railway will detect `railway.json` → builds the root `Dockerfile`, runs
  `prisma migrate deploy` then `node server.js`, and healthchecks `/api/health`.
- Reference the datastore variables (Railway lets you reference plugin vars):
  `DATABASE_URL`, `REDIS_URL`.
- Set the env vars from `.env.example` (see §5 list).
- Generate a public domain for this service → that's `NEXT_PUBLIC_APP_URL`.

### 4c. Gateway service (the `gateway/` subdirectory)
- New service → same repo, **Root Directory = `gateway`**.
- It uses `gateway/railway.json` → builds `gateway/Dockerfile`, healthcheck
  `/health`.
- Env: `HL_NETWORK` (match the web service), `REDIS_URL` (reference the plugin),
  optional `PREMIUM_HL_WS_URL` (Chainstack/QuickNode) for the read layer.
- Give it a public domain (or internal + your own WS edge). The browser connects
  to it directly, so it needs to be reachable:
  - `NEXT_PUBLIC_GATEWAY_WS_URL=wss://<gateway-domain>/ws`
  - `NEXT_PUBLIC_GATEWAY_HTTP_URL=https://<gateway-domain>`

> Scale the gateway **vertically first** (sticky WS connections); it holds a single
> pooled upstream subscription regardless of user count. Scale the web service
> **horizontally** with replicas (it's stateless — sessions/rate-limits live in
> Redis). Set replica limits to cap spend.

---

## 5. Web service environment variables

Set these on the Railway web service (values you gathered above):

```
# App
SESSION_SECRET=<32+ random chars>
NEXT_PUBLIC_APP_URL=https://<your-web-domain>
NEXT_PUBLIC_HL_NETWORK=testnet            # or mainnet
NEXT_PUBLIC_DEMO_MODE=0

# Builder
NEXT_PUBLIC_BUILDER_ADDRESS=0x...
NEXT_PUBLIC_BUILDER_FEE_TENTHS_BIP=10
NEXT_PUBLIC_BUILDER_MAX_FEE_RATE=0.1%

# Gateway
NEXT_PUBLIC_GATEWAY_WS_URL=wss://<gateway-domain>/ws
NEXT_PUBLIC_GATEWAY_HTTP_URL=https://<gateway-domain>

# Turnkey
NEXT_PUBLIC_TURNKEY_ORG_ID=...
NEXT_PUBLIC_TURNKEY_AUTH_PROXY_CONFIG_ID=...
NEXT_PUBLIC_TURNKEY_API_BASE_URL=https://api.turnkey.com
TURNKEY_API_PUBLIC_KEY=...
TURNKEY_API_PRIVATE_KEY=...
TURNKEY_ORGANIZATION_ID=...
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...   # optional

# Sumsub
SUMSUB_APP_TOKEN=...
SUMSUB_SECRET_KEY=...
SUMSUB_BASE_URL=https://api.sumsub.com
SUMSUB_LEVEL_NAME=basic-kyc-level
SUMSUB_WEBHOOK_SECRET=...

# Compliance policy (counsel-driven)
COMPLIANCE_ALLOWED_COUNTRIES=US
COMPLIANCE_BLOCKED_US_STATES=
COMPLIANCE_ENABLED_PRODUCTS=spot,outcome
COMPLIANCE_OFAC_COUNTRIES=CU,IR,KP,SY,RU

# Datastores (reference Railway plugin variables)
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
```

> `NEXT_PUBLIC_*` values are **inlined at build time**. Set them before the build
> runs; changing them requires a redeploy.

---

## 6. Initial deployment

1. **Push** to the connected branch. Railway builds both services.
2. The web service runs `prisma migrate deploy` on start (via `railway.json`),
   creating the schema on the managed Postgres.
3. Verify:
   - `GET https://<web-domain>/api/health` → `{ "ok": true }`
   - `GET https://<gateway-domain>/health` → `{ "ok": true, ... }`
   - `GET https://<gateway-domain>/mids` → live mid prices (proves the pooled
     upstream subscription is working)
4. **Wire the Sumsub webhook** (§2.3) to `https://<web-domain>/api/kyc/webhook`.
5. Put your **CDN** in front of the web domain and confirm a country header
   (`cf-ipcountry`) reaches the app so IP geofencing is active.
6. Smoke-test the flow end to end on **testnet** first: passkey/BYO onboard → KYC →
   enable trading (approveBuilderFee + approveAgent) → place a small order →
   confirm the fill is attributed to your builder address.

### Validate the pipeline first with demo mode (optional)
Deploy once with `NEXT_PUBLIC_DEMO_MODE=1` (and no other integration keys) to prove
the build/deploy/healthcheck path works, then flip it to `0` and add real keys.
Never leave demo mode on in production — it bypasses KYC and the database.

---

## 7. Going to mainnet

- Re-fund the builder address (≥ 100 USDC) on **mainnet**; set
  `NEXT_PUBLIC_HL_NETWORK=mainnet` on both services and redeploy.
- Lock down the Turnkey signing policy to the exact HL schemas; rotate API keys.
- Confirm counsel's product-by-jurisdiction answers are reflected in the
  `COMPLIANCE_*` vars (e.g. whether perps are enabled).
- Turn on Sumsub **ongoing monitoring** (re-screening) and confirm webhook-driven
  revocation works (a re-screen hit should downgrade status and revoke the agent).
- Add a premium HL read provider (`PREMIUM_HL_WS_URL`) behind the gateway as read
  volume grows (Chainstack / QuickNode — plan §8.6.4).

---

## 8. Scaling levers (plan §8)

| Symptom | Lever |
|---|---|
| High web latency under load | More web replicas (stateless; cap the count) |
| Gateway CPU / WS pressure | Vertical scale; add premium upstream provider |
| Postgres connection exhaustion | PgBouncer / connection pooling; read replicas |
| Egress cost | CDN in front; keep service-to-service on private networking |
| Beyond Railway | Containers are stateless — re-host to ECS/K8s (plan §8.5) |
