// Pooled public-data gateway (plan §8.2, §8.6.3).
//
// Hyperliquid's WS limits are per source IP. If every browser subscribed to the
// same order book directly, that's thousands of redundant upstream connections.
// Instead this service holds ONE upstream subscription to public market data
// (allMids) and fans it out to all connected clients over its own WS, caching the
// latest snapshot in Redis. Only public data lives here; user-specific reads and
// all order writes stay client-direct to Hyperliquid.

import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import Redis from "ioredis";

const PORT = Number(process.env.PORT ?? 8080);
const HL_NETWORK = process.env.HL_NETWORK ?? process.env.NEXT_PUBLIC_HL_NETWORK ?? "testnet";
const UPSTREAM_WS =
  HL_NETWORK === "mainnet"
    ? "wss://api.hyperliquid.xyz/ws"
    : "wss://api.hyperliquid-testnet.xyz/ws";
const PREMIUM_WS = process.env.PREMIUM_HL_WS_URL; // optional Chainstack/QuickNode endpoint
const REDIS_URL = process.env.REDIS_URL;

const redis = REDIS_URL ? new Redis(REDIS_URL) : null;
redis?.on("error", (e) => console.error("[gateway][redis]", e.message));

// Latest mids: coin -> price
const mids = new Map<string, number>();

// Client subscriptions: coin -> set of sockets
const subs = new Map<string, Set<WebSocket>>();

// ── Upstream connection (pooled) ────────────────────────────────────────────
let upstream: WebSocket | null = null;
let reconnectDelay = 1000;

function connectUpstream() {
  const url = PREMIUM_WS ?? UPSTREAM_WS;
  console.log(`[gateway] connecting upstream ${url}`);
  upstream = new WebSocket(url);

  upstream.on("open", () => {
    reconnectDelay = 1000;
    console.log("[gateway] upstream open; subscribing allMids");
    upstream!.send(JSON.stringify({ method: "subscribe", subscription: { type: "allMids" } }));
  });

  upstream.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.channel === "allMids" && msg.data?.mids) {
        for (const [coin, px] of Object.entries(msg.data.mids as Record<string, string>)) {
          const mid = Number(px);
          if (!Number.isFinite(mid)) continue;
          const prev = mids.get(coin);
          mids.set(coin, mid);
          if (prev !== mid) fanout(coin, mid);
        }
        // Cache snapshot with a short TTL.
        if (redis) {
          redis.set("mids:snapshot", JSON.stringify(Object.fromEntries(mids)), "EX", 10).catch(() => {});
        }
      }
    } catch {
      /* ignore malformed frames */
    }
  });

  upstream.on("close", () => {
    console.warn(`[gateway] upstream closed; reconnecting in ${reconnectDelay}ms`);
    setTimeout(connectUpstream, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  });
  upstream.on("error", (e) => {
    console.error("[gateway] upstream error", (e as Error).message);
    upstream?.close();
  });
}

function fanout(coin: string, mid: number) {
  const set = subs.get(coin);
  if (!set || set.size === 0) return;
  const payload = JSON.stringify({ channel: "mids", coin, mid, ts: Date.now() });
  for (const sock of set) {
    if (sock.readyState === WebSocket.OPEN) sock.send(payload);
  }
}

const HL_HTTP =
  HL_NETWORK === "mainnet"
    ? "https://api.hyperliquid.xyz/info"
    : "https://api.hyperliquid-testnet.xyz/info";

async function fetchCandles(
  coin: string,
  interval: string,
  limit: number,
): Promise<unknown[]> {
  const endTime = Date.now();
  const intervalMs: Record<string, number> = {
    "1m": 60_000, "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000,
  };
  const ms = intervalMs[interval] ?? 3_600_000;
  const startTime = endTime - ms * limit;
  const body = JSON.stringify({ type: "candleSnapshot", req: { coin, interval, startTime, endTime } });
  const r = await fetch(HL_HTTP, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`HL candles ${r.status}`);
  const raw = (await r.json()) as Array<{
    T: number; o: string; h: string; l: string; c: string; v: string;
  }>;
  return raw.map((c) => ({ t: c.T, o: Number(c.o), h: Number(c.h), l: Number(c.l), c: Number(c.c), v: Number(c.v) }));
}

// ── HTTP (health + REST snapshot) ───────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const url = new URL(req.url ?? "/", `http://localhost`);

  if (url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, coins: mids.size, upstream: upstream?.readyState }));
    return;
  }
  if (url.pathname === "/mids") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(Object.fromEntries(mids)));
    return;
  }
  if (url.pathname === "/candles") {
    const coin = url.searchParams.get("coin") ?? "BTC";
    const interval = url.searchParams.get("interval") ?? "1h";
    const limit = Math.min(500, Number(url.searchParams.get("limit") ?? 120));
    const cacheKey = `candles:${coin}:${interval}`;
    try {
      const cached = redis ? await redis.get(cacheKey) : null;
      if (cached) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(cached);
        return;
      }
      const candles = await fetchCandles(coin, interval, limit);
      const body = JSON.stringify(candles);
      if (redis) redis.set(cacheKey, body, "EX", 60).catch(() => {});
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(body);
    } catch (e) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: String(e) }));
    }
    return;
  }
  res.writeHead(404);
  res.end();
});

// ── Client WS fan-out ───────────────────────────────────────────────────────
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (sock) => {
  const mine = new Set<string>();

  sock.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.op === "sub" && msg.channel === "mids" && typeof msg.coin === "string") {
        if (!subs.has(msg.coin)) subs.set(msg.coin, new Set());
        subs.get(msg.coin)!.add(sock);
        mine.add(msg.coin);
        // Send the cached snapshot immediately so the UI isn't blank.
        const cur = mids.get(msg.coin);
        if (cur != null) {
          sock.send(JSON.stringify({ channel: "mids", coin: msg.coin, mid: cur, ts: Date.now() }));
        }
      } else if (msg.op === "unsub" && typeof msg.coin === "string") {
        subs.get(msg.coin)?.delete(sock);
        mine.delete(msg.coin);
      }
    } catch {
      /* ignore */
    }
  });

  sock.on("close", () => {
    for (const coin of mine) subs.get(coin)?.delete(sock);
  });
});

connectUpstream();
server.listen(PORT, () => console.log(`[gateway] listening on :${PORT} (network=${HL_NETWORK})`));
