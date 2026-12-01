// Verdict MCP — remote MCP server (Streamable HTTP, stateless) untuk tiga API
// x402 kami di Base. Meniru pola calmlet-mcp: landing page + POST /mcp,
// tools/call meneruskan tantangan 402 sampai dibayar.
// Dependency-free, hanya API runtime Workers. TIDAK butuh secret apa pun:
// yang membayar adalah pembeli (agen), bukan server ini.
//
// Deploy (JANGAN jalankan tanpa token Cloudflare sementara):
//   CF_TOKEN=<token> bash ~/workspace/circle-api/deploy-workers.sh verdict-mcp
// Lalu aktifkan subdomain bila belum ada:
//   POST /accounts/<id>/workers/scripts/verdict-mcp/subdomain {"enabled":true}

const BASE_URL = "https://verdict-mcp.cakraegg.workers.dev";
const PAY_TO = "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const NETWORK = "eip155:8453";
const FACILITATOR = "https://facilitator.payai.network";

const TOKEN_SAFETY_BASE = "https://token-safety-verdict.cakraegg.workers.dev";
const WALLET_VERDICT_BASE = "https://wallet-verdict.cakraegg.workers.dev";
const TOKEN_VERDICT_V2_BASE = "https://token-verdict-v2.cakraegg.workers.dev";

const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05", "2026-07-28"];
const LATEST_PROTOCOL_VERSION = "2026-07-28";
const SERVER_NAME = "verdict-mcp";
const SERVER_VERSION = "1.0.0";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-payment, payment-signature, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function corsHeaders(extra = {}) {
  return { ...CORS_HEADERS, ...extra };
}

function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(extraHeaders) },
  });
}

// ---------------------------------------------------------------------------
// Descriptor /.well-known/x402
// Tiga accepts entries, satu per harga — tiap entry membawa `resource`-nya
// sendiri (pola yang sama dipakai tiap API di body 402-nya). Lebih benar
// daripada satu accepts amount 5000, karena token-verdict harganya 20000.
// ---------------------------------------------------------------------------
function acceptsEntry(amount, resource, description) {
  return {
    scheme: "exact",
    network: NETWORK,
    amount: String(amount),
    asset: USDC,
    payTo: PAY_TO,
    maxAmountRequired: String(amount),
    maxTimeoutSeconds: 300,
    description,
    resource,
    mimeType: "application/json",
    extra: { name: "USD Coin", version: "2" },
  };
}

export function x402Descriptor() {
  return {
    x402Version: 2,
    service: "verdict-mcp",
    serviceName: "Verdict MCP",
    description: "Remote MCP server for three x402 pay-per-call verdict APIs on Base: token safety, wallet risk, token grade. No key — pay per call in USDC.",
    baseUrl: BASE_URL,
    accepts: [
      acceptsEntry(5000, `${TOKEN_SAFETY_BASE}/v1/token-safety`, "Token Safety Verdict — one paid call (USDC via x402, $0.005/call)"),
      acceptsEntry(5000, `${WALLET_VERDICT_BASE}/v1/wallet/{address}/verdict`, "Wallet Verdict — one paid call (USDC via x402, $0.005/call)"),
      acceptsEntry(20000, `${TOKEN_VERDICT_V2_BASE}/v1/verdict`, "Token Verdict v2 — one paid call (USDC via x402, $0.02/call)"),
    ],
    resources: [
      {
        url: `${TOKEN_SAFETY_BASE}/v1/token-safety`,
        method: "GET",
        description: "Token Safety Verdict — safety score 0-100 + flags for one token (x402, $0.005/call).",
        mimeType: "application/json",
      },
      {
        url: `${WALLET_VERDICT_BASE}/v1/wallet/{address}/verdict`,
        method: "GET",
        description: "Wallet Verdict — risk score 0-100 + reasons for one wallet on Base (x402, $0.005/call).",
        mimeType: "application/json",
      },
      {
        url: `${TOKEN_VERDICT_V2_BASE}/v1/verdict`,
        method: "POST",
        description: "Token Verdict v2 — grade A-F + one-line roast + live onchain metrics for one token (x402, $0.02/call).",
        mimeType: "application/json",
      },
    ],
    facilitator: FACILITATOR,
    links: {
      mcp: `${BASE_URL}/mcp`,
      health: `${BASE_URL}/health`,
    },
  };
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
export const TOOLS = [
  {
    name: "token-safety",
    description:
      "Token Safety Verdict — safety score 0-100 + flags for one token before a swap (honeypot risk, sell tax, owner powers, liquidity, holder concentration). " +
      "$0.005 USDC per call on Base via x402 (payTo 0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291). " +
      "Without payment the call returns the x402 payment-required challenge — pay and retry with the X-PAYMENT header.",
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token contract address (0x… on base/ethereum) or mint address (solana)." },
        chain: { type: "string", enum: ["base", "ethereum", "solana"], description: "Chain of the token. Default: base." },
      },
      required: ["token"],
      additionalProperties: false,
    },
    _meta: {
      x402: {
        price_min_usd: "0.005",
        price_max_usd: "0.005",
        currency: "USDC",
        network: NETWORK,
        asset: USDC,
        payTo: PAY_TO,
        payment: "x402",
      },
    },
  },
  {
    name: "wallet-verdict",
    description:
      "Wallet Verdict — risk score 0-100 + reasons for one wallet on Base (EOA/contract, ETH + USDC balance, top holdings, tx count, gas runway). " +
      "$0.005 USDC per call on Base via x402 (payTo 0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291). " +
      "Without payment the call returns the x402 payment-required challenge — pay and retry with the X-PAYMENT header.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Wallet address (0x…, 40 hex chars) on Base." },
      },
      required: ["address"],
      additionalProperties: false,
    },
    _meta: {
      x402: {
        price_min_usd: "0.005",
        price_max_usd: "0.005",
        currency: "USDC",
        network: NETWORK,
        asset: USDC,
        payTo: PAY_TO,
        payment: "x402",
      },
    },
  },
  {
    name: "token-verdict",
    description:
      "Token Verdict v2 — grade A-F + one-line roast + live onchain metrics (price, 24h volume, liquidity, market cap, pair age, top-pair concentration) for one token. " +
      "Chains: base, solana, robinhood (auto-detected when chain is omitted). " +
      "$0.02 USDC per call on Base via x402 (payTo 0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291). " +
      "Without payment the call returns the x402 payment-required challenge — pay and retry with the X-PAYMENT header.",
    inputSchema: {
      type: "object",
      properties: {
        tokenAddress: { type: "string", description: "Token contract address (0x… on base/robinhood) or mint address (solana)." },
        chain: { type: "string", enum: ["base", "solana", "robinhood"], description: "Chain of the token. Auto-detected when omitted." },
      },
      required: ["tokenAddress"],
      additionalProperties: false,
    },
    _meta: {
      x402: {
        price_min_usd: "0.02",
        price_max_usd: "0.02",
        currency: "USDC",
        network: NETWORK,
        asset: USDC,
        payTo: PAY_TO,
        payment: "x402",
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Validasi argumen (jangan panggil API bila tidak valid)
// ---------------------------------------------------------------------------
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function isEvmAddress(v) {
  return typeof v === "string" && EVM_ADDRESS.test(v);
}
function isSolanaAddress(v) {
  return typeof v === "string" && SOLANA_ADDRESS.test(v);
}
function isTokenAddress(v, chain) {
  if (typeof v !== "string") return false;
  if (chain === "solana") return isSolanaAddress(v);
  if (chain === "base" || chain === "ethereum" || chain === "robinhood") return isEvmAddress(v);
  return isEvmAddress(v) || isSolanaAddress(v); // chain kosong: auto-detect
}

// ---------------------------------------------------------------------------
// tools/call — panggil API upstream, teruskan X-PAYMENT bila ada
// ---------------------------------------------------------------------------
async function callUpstream(name, args, paymentHeader, env) {
  const headers = { Accept: "application/json" };
  if (paymentHeader) headers["X-PAYMENT"] = paymentHeader;
  const init = { headers, signal: AbortSignal.timeout(15000) };

  let path;
  let base;
  let binding;
  let method = "GET";
  let body;
  if (name === "token-safety") {
    const chain = args.chain || "base";
    path = `/v1/token-safety?chain=${encodeURIComponent(chain)}&token=${encodeURIComponent(args.token)}`;
    base = TOKEN_SAFETY_BASE;
    binding = env && env.TOKEN_SAFETY;
  } else if (name === "wallet-verdict") {
    path = `/v1/wallet/${encodeURIComponent(args.address)}/verdict`;
    base = WALLET_VERDICT_BASE;
    binding = env && env.WALLET_VERDICT;
  } else {
    method = "POST";
    path = "/v1/verdict";
    base = TOKEN_VERDICT_V2_BASE;
    binding = env && env.TOKEN_VERDICT;
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({ tokenAddress: args.tokenAddress, ...(args.chain ? { chain: args.chain } : {}) });
  }
  // Service binding saat jalan di Cloudflare: fetch antar-worker lewat
  // workers.dev DIBLOKIR edge (HTTP 404, error code 1042), jadi pakai binding.
  // Tanpa binding (tes lokal di Node) fallback ke fetch https biasa.
  const res = binding
    ? await binding.fetch(new Request(`https://internal${path}`, { ...init, method, ...(body ? { body } : {}) }))
    : await fetch(`${base}${path}`, { ...init, method, ...(body ? { body } : {}) });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: res.status, text, parsed };
}

function toolResult(content, isError) {
  return { content: [{ type: "text", text: content }], ...(isError ? { isError: true } : {}) };
}

async function handleToolsCall(params, paymentHeader, env) {
  const args = (params && params.arguments) || {};
  const name = params && params.name;

  if (name === "token-safety") {
    if (!isTokenAddress(args.token, args.chain)) {
      return toolResult(`Invalid token address: ${String(args.token ?? "")}. Expected 0x… (40 hex chars) on base/ethereum, or a solana mint address.`, true);
    }
    if (args.chain && !["base", "ethereum", "solana"].includes(args.chain)) {
      return toolResult(`Invalid chain: ${args.chain}. Expected base, ethereum, or solana.`, true);
    }
  } else if (name === "wallet-verdict") {
    if (!isEvmAddress(args.address)) {
      return toolResult(`Invalid wallet address: ${String(args.address ?? "")}. Expected 0x… (40 hex chars).`, true);
    }
  } else if (name === "token-verdict") {
    if (!isTokenAddress(args.tokenAddress, args.chain)) {
      return toolResult(`Invalid tokenAddress: ${String(args.tokenAddress ?? "")}. Expected 0x… (40 hex chars) on base/robinhood, or a solana mint address.`, true);
    }
    if (args.chain && !["base", "solana", "robinhood"].includes(args.chain)) {
      return toolResult(`Invalid chain: ${args.chain}. Expected base, solana, or robinhood.`, true);
    }
  } else {
    return null; // unknown tool — ditangani pemanggil sebagai -32602
  }

  try {
    const { status, text, parsed } = await callUpstream(name, args, paymentHeader, env);
    if (status === 402) {
      // Tantangan bayar — kembalikan apa adanya supaya agen bisa membayar
      // lalu memanggil ulang dengan header X-PAYMENT. Bukan error.
      return toolResult(text);
    }
    if (status === 200) {
      return toolResult(parsed !== null ? JSON.stringify(parsed) : text);
    }
    const detail = parsed && parsed.error ? String(parsed.error) : text.slice(0, 200);
    return toolResult(`Upstream ${name} returned HTTP ${status}: ${detail}`, true);
  } catch (e) {
    return toolResult(`Upstream ${name} unreachable: ${e && e.message ? e.message : String(e)}`, true);
  }
}

// ---------------------------------------------------------------------------
// JSON-RPC 2.0 (stateless)
// ---------------------------------------------------------------------------
function rpcError(id, code, message) {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
}
function rpcResult(id, result) {
  return jsonResponse({ jsonrpc: "2.0", id, result });
}

async function handleMcp(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return rpcError(null, -32700, "Parse error: invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return rpcError(null, -32600, "Invalid Request: expected a JSON-RPC object");
  }
  const { id, method, params } = body;
  const hasId = id !== undefined && id !== null;
  const isNotification = !hasId || (typeof method === "string" && method.startsWith("notifications/"));

  if (isNotification) {
    // Notification: tanpa balasan (204). initialize handshake selesai di sini.
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  switch (method) {
    case "initialize": {
      const requested = params && params.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : LATEST_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      if (!params || typeof params.name !== "string") {
        return rpcError(id, -32602, "Invalid params: tools/call requires {name, arguments}");
      }
      if (!TOOLS.some((t) => t.name === params.name)) {
        return rpcError(id, -32602, `Unknown tool: ${params.name}`);
      }
      const paymentHeader = request.headers.get("x-payment") || undefined;
      const result = await handleToolsCall(params, paymentHeader, env);
      return rpcResult(id, result);
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

const SKILL_MD = `# Verdict MCP — agent skill

> **Name:** \`verdict-mcp\`
> **Service:** https://verdict-mcp.cakraegg.workers.dev/mcp
> **Tools:** 3 — token-safety ($0.005), wallet-verdict ($0.005), token-verdict ($0.02), USDC on Base (eip155:8453), x402 v2, facilitator PayAI.
> **No API key.** Payment is per call, attached to the MCP request.

## What this server does

One MCP server (Streamable HTTP, stateless, protocol 2026-07-28) for three pay-per-call verdict APIs: token safety score, wallet risk score, token grade. An agent calls a tool, gets an x402 payment challenge, pays in USDC, retries, gets the verdict. Facts + scores — NOT investment advice.

## Discovery (do this first — never hardcode URLs, prices, or addresses)

1. \`GET /\` — landing page: tools, prices, live 402 examples (free).
2. \`GET /health\` — liveness + tool count (free).
3. \`GET /.well-known/x402\` — x402 service descriptor: payment requirements, accepted asset, payTo, facilitator (free).
4. \`GET /skill.md\` (this file), \`GET /llms.txt\` (free).
5. \`POST /mcp\` with \`tools/list\` — the 3 tools + input schemas (free).

## How to call a tool

- **Step 1 — initialize (optional).** \`POST /mcp\` with \`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2026-07-28","capabilities":{},"clientInfo":{"name":"...","version":"..."}}}\`.
- **Step 2 — list tools (free).** \`tools/list\` returns token-safety, wallet-verdict, token-verdict with input schemas.
- **Step 3 — call without payment.** \`tools/call\` with the tool name + arguments. You receive a result whose text is the 402 challenge JSON: exact amount (5000 or 20000 atomic USDC), asset \`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913\`, payTo \`0x89f982EeFff6e6Cd8E4F4DcA6d290a6D6208c291\`. Nothing is charged yet.
- **Step 4 — pay.** Sign an EIP-3009 authorization for exactly the amount/asset/payTo in the challenge. The facilitator settles — you do NOT pay gas.
- **Step 5 — retry the SAME tools/call** with the \`X-PAYMENT\` header. A 200 returns the verdict JSON.

## Tools

- \`token-safety\` — $0.005/call. Safety score 0–100 + flags for one token (honeypot risk, sell tax, owner powers, liquidity, holder concentration). Params: \`token\` (0x + 40 hex on base/ethereum, or solana mint), \`chain?\` (base, ethereum, solana; default base).
- \`wallet-verdict\` — $0.005/call. Risk score 0–100 + reasons for one wallet on Base. Params: \`address\` (0x + 40 hex).
- \`token-verdict\` — $0.02/call. Grade A–F + one-line roast + live onchain metrics for one token. Params: \`tokenAddress\` (0x + 40 hex on base/robinhood, or solana mint), \`chain?\` (base, solana, robinhood; auto-detected when omitted).

## Free routes (never pay for these)

- \`POST /mcp\` \`initialize\`, \`ping\`, \`tools/list\` — free.
- \`GET /\`, \`GET /health\`, \`GET /.well-known/x402\`, \`GET /skill.md\`, \`GET /llms.txt\` — free.

## Errors (all free — no payment is taken)

- Invalid token/address (tool result isError) — fix the input, do not pay.
- 402 challenge (tool result, isError false) — payment required, see flow above.
- Upstream 5xx — do not pay; retry later.

## Rules

- Discovery is not authorization to pay. Only call a tool when the task actually needs that verdict.
- Never pay for initialize, tools/list, health, descriptor, or docs routes.
- Keep the call identical between the unpaid 402 call and the paid retry (same tool + arguments).
- Pay exactly the quoted amount — never more.

## Links

- MCP: https://verdict-mcp.cakraegg.workers.dev/mcp
- Registry: io.github.cakraegg/verdict-mcp
- Source: https://github.com/cakraegg/verdict-mcp
- Token Safety: https://token-safety-verdict.cakraegg.workers.dev
- Wallet Verdict: https://wallet-verdict.cakraegg.workers.dev
- Token Verdict v2: https://token-verdict-v2.cakraegg.workers.dev
`;

const LLMS_TXT = `# Verdict MCP

> One MCP server for three pay-per-call verdict APIs on Base (x402, USDC, no key): token safety, wallet risk, token grade.

## Tools

- token-safety ($0.005/call): safety score 0-100 + flags for one token. Params: token, chain?
- wallet-verdict ($0.005/call): risk score 0-100 + reasons for one wallet on Base. Params: address
- token-verdict ($0.02/call): grade A-F + roast + live onchain metrics for one token. Params: tokenAddress, chain?

## Docs

- [Skill](https://verdict-mcp.cakraegg.workers.dev/skill.md)
- [MCP endpoint](https://verdict-mcp.cakraegg.workers.dev/mcp)
- [x402 descriptor](https://verdict-mcp.cakraegg.workers.dev/.well-known/x402)
- [Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.cakraegg%2Fverdict-mcp)
- [Source](https://github.com/cakraegg/verdict-mcp)
`;

// ---------------------------------------------------------------------------
// Landing page (statis — contoh 402 di bawah ini contoh, bukan panggilan live;
// halaman ini menghabiskan $0)
// ---------------------------------------------------------------------------
function landingPage() {
  const cfg = JSON.stringify(
    { mcpServers: { verdict: { url: `${BASE_URL}/mcp`, transport: { type: "streamable-http" } } } },
    null,
    2,
  );
  const ex1 = `{
  "x402Version": 2,
  "error": "Payment Required",
  "resource": {
    "url": "https://token-safety-verdict.cakraegg.workers.dev/v1/token-safety",
    "description": "Token safety verdict \u2014 one verdict per call. Facts + score, not investment advice.",
    "mimeType": "application/json",
    "serviceName": "Token Safety Verdict",
    "tags": [
      "token",
      "risk",
      "base",
      "defi",
      "safety"
    ]
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:8453",
      "amount": "5000",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291",
      "description": "Token safety verdict \u2014 one verdict per call. Facts + score, not investment advice.",
      "mimeType": "application/json",
      "maxTimeoutSeconds": 300,
      "extra": {
        "name": "USD Coin",
        "version": "2"
      }
    }
  ]
}`;
  const ex2 = `{
  "x402Version": 2,
  "error": "Payment Required",
  "resource": {
    "url": "https://wallet-verdict.cakraegg.workers.dev/v1/wallet/0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291/verdict",
    "description": "Wallet verdict \u2014 one answer per call. Wallet verdicts are informational only, not financial advice.",
    "mimeType": "application/json",
    "serviceName": "Wallet Verdict",
    "tags": [
      "wallet",
      "risk",
      "base",
      "evm",
      "safety"
    ]
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:8453",
      "amount": "5000",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291",
      "description": "Wallet verdict \u2014 one answer per call. Wallet verdicts are informational only, not financial advice.",
      "mimeType": "application/json",
      "maxTimeoutSeconds": 300,
      "extra": {
        "name": "USD Coin",
        "version": "2"
      }
    }
  ]
}`;
  const ex3 = `{
  "x402Version": 2,
  "error": "Payment Required",
  "resource": {
    "url": "https://token-verdict-v2.cakraegg.workers.dev/v1/verdict",
    "description": "Token verdict \u2014 grade, roast and live onchain metrics for one token. Entertainment, not trading advice.",
    "mimeType": "application/json",
    "serviceName": "Token Verdict v2",
    "tags": [
      "token",
      "verdict",
      "base",
      "solana",
      "defi"
    ]
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:8453",
      "amount": "20000",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291",
      "description": "Token verdict \u2014 grade, roast and live onchain metrics for one token. Entertainment, not trading advice.",
      "mimeType": "application/json",
      "maxTimeoutSeconds": 300,
      "extra": {
        "name": "USD Coin",
        "version": "2"
      }
    }
  ]
}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verdict MCP — pay-per-call verdict APIs (x402, no key)</title>
<meta name="description" content="Three pay-per-call verdict APIs on Base: token safety, wallet risk, token grade. USDC via x402, no key. One MCP server for all three.">
<style>
  :root { --bg:#07090d; --card:#0e1319; --line:rgba(255,255,255,.08); --text:#eef2f6; --muted:#93a1b0; --green:#3fb950; --green-bright:#7ee787; --blue:#58a6ff; --amber:#d29922; --red:#f85149; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; line-height:1.55; -webkit-font-smoothing:antialiased; }
  .glow { position:fixed; inset:0; pointer-events:none; background:radial-gradient(640px 320px at 50% -90px, rgba(63,185,80,.17), transparent 70%), radial-gradient(520px 280px at 88% 2%, rgba(88,166,255,.11), transparent 70%), radial-gradient(440px 260px at 6% 12%, rgba(210,153,34,.07), transparent 70%); }
  .wrap { position:relative; max-width:1020px; margin:0 auto; padding:26px 20px 72px; }
  a { color:var(--blue); text-decoration:none; }
  a:hover { text-decoration:underline; }
  .nav { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:4px 0 36px; }
  .brand { display:flex; align-items:center; gap:10px; font-weight:800; font-size:17px; letter-spacing:-.01em; color:var(--text); }
  .brand em { font-style:normal; color:var(--green); }
  .brand:hover { text-decoration:none; }
  .mark { width:30px; height:30px; border-radius:9px; display:inline-flex; align-items:center; justify-content:center; font-size:16px; font-weight:800; color:#04140a; background:linear-gradient(135deg,#4ce165,#2ea043); box-shadow:0 0 24px rgba(63,185,80,.45); }
  .nav-links { display:flex; gap:20px; font-size:14px; }
  .nav-links a { color:var(--muted); }
  .nav-links a:hover { color:var(--text); text-decoration:none; }
  .hero { padding:16px 0 6px; }
  .eyebrow { display:flex; flex-wrap:wrap; align-items:center; gap:10px; font-size:12.5px; font-weight:700; letter-spacing:.09em; text-transform:uppercase; color:var(--muted); margin:0 0 20px; }
  .eyebrow .dot { width:8px; height:8px; border-radius:50%; background:var(--green); box-shadow:0 0 10px var(--green); }
  h1 { font-size:54px; line-height:1.03; letter-spacing:-.035em; margin:0 0 18px; font-weight:800; }
  h1 .grad { background:linear-gradient(92deg,#4ce165 5%,#58a6ff 55%,#d29922 98%); -webkit-background-clip:text; background-clip:text; color:transparent; }
  .sub { color:var(--muted); font-size:17px; max-width:700px; margin:0 0 8px; }
  .sub.small { font-size:15px; }
  .pill { display:inline-flex; align-items:center; gap:7px; padding:3px 11px; border-radius:999px; font-size:12.5px; font-weight:600; letter-spacing:0; text-transform:none; border:1px solid var(--line); color:var(--muted); }
  .pill::before { content:""; width:7px; height:7px; border-radius:50%; background:var(--muted); flex:none; }
  .pill.ok { color:var(--green-bright); border-color:rgba(63,185,80,.5); }
  .pill.ok::before { background:var(--green); box-shadow:0 0 8px var(--green); }
  .pill.bad { color:var(--red); border-color:rgba(248,81,73,.5); }
  .pill.bad::before { background:var(--red); }
  .stats { display:grid; grid-template-columns:repeat(4,1fr); margin:32px 0 10px; border:1px solid var(--line); border-radius:14px; background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,.01)); overflow:hidden; }
  .stat { padding:16px 20px; border-left:1px solid var(--line); }
  .stat:first-child { border-left:none; }
  .stat strong { display:block; font-size:26px; letter-spacing:-.02em; line-height:1.1; }
  .stat span { color:var(--muted); font-size:13px; }
  .steps { display:grid; grid-template-columns:repeat(3,1fr); gap:14px; margin:22px 0; }
  .step { border:1px solid var(--line); border-radius:12px; padding:14px 16px; background:rgba(255,255,255,.015); }
  .step b { display:block; font-size:12px; letter-spacing:.14em; color:var(--green); margin-bottom:5px; }
  .step span { display:block; font-weight:700; font-size:15px; }
  .step i { display:block; font-style:normal; color:var(--muted); font-size:13px; margin-top:2px; }
  .panel { margin:28px 0; border:1px solid var(--line); border-radius:14px; background:linear-gradient(180deg,#10161d,#0c1117); overflow:hidden; box-shadow:0 20px 50px rgba(0,0,0,.35); }
  .panel-bar { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--line); flex-wrap:wrap; }
  .dots { display:inline-flex; gap:6px; flex:none; }
  .dots i { width:11px; height:11px; border-radius:50%; background:#2a3440; }
  .dots i:nth-child(1) { background:#f85149; }
  .dots i:nth-child(2) { background:#d29922; }
  .dots i:nth-child(3) { background:#3fb950; }
  .panel-title { font-weight:700; font-size:14px; }
  .panel-url { color:var(--muted); font-size:13px; }
  .copy-btn { margin-left:auto; background:rgba(63,185,80,.12); color:var(--green-bright); border:1px solid rgba(63,185,80,.4); border-radius:8px; padding:6px 13px; font-size:13px; font-weight:700; cursor:pointer; }
  .copy-btn:hover { background:rgba(63,185,80,.22); }
  code, pre { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
  pre { background:#0a0e13; border:1px solid var(--line); border-radius:8px; padding:14px; overflow-x:auto; font-size:12.5px; line-height:1.5; margin:0; }
  #mcp-config { border:none; border-radius:0; background:transparent; }
  .fine { color:var(--muted); font-size:13.5px; padding:0 16px; }
  .fine:last-child { padding-bottom:14px; }
  .section-label { font-size:12px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; color:var(--muted); margin:36px 0 14px; }
  .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; }
  .card { position:relative; background:linear-gradient(180deg,rgba(255,255,255,.03),rgba(255,255,255,.008)); border:1px solid var(--line); border-radius:14px; padding:20px; display:flex; flex-direction:column; overflow:hidden; transition:transform .18s ease, border-color .18s ease, box-shadow .18s ease; }
  .card::before { content:""; position:absolute; top:0; left:0; right:0; height:2px; background:linear-gradient(90deg, var(--accent), transparent 78%); }
  .card:hover { transform:translateY(-3px); border-color:rgba(255,255,255,.22); box-shadow:0 16px 36px rgba(0,0,0,.45); }
  .card.accent-green { --accent:var(--green); }
  .card.accent-blue { --accent:var(--blue); }
  .card.accent-amber { --accent:var(--amber); }
  .mono { width:42px; height:42px; border-radius:11px; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:19px; margin-bottom:14px; }
  .accent-green .mono { color:var(--green-bright); background:rgba(63,185,80,.12); border:1px solid rgba(63,185,80,.35); }
  .accent-blue .mono { color:var(--blue); background:rgba(88,166,255,.12); border:1px solid rgba(88,166,255,.35); }
  .accent-amber .mono { color:#e3b341; background:rgba(210,153,34,.12); border:1px solid rgba(210,153,34,.35); }
  .card h3 { margin:0 0 2px; font-size:18px; letter-spacing:-.01em; }
  .card h3 a { color:var(--text); text-decoration:none; }
  .card h3 a:hover { color:var(--accent); text-decoration:none; }
  .price { font-size:22px; font-weight:800; letter-spacing:-.02em; margin:6px 0 2px; }
  .price span { font-size:13px; font-weight:600; color:var(--muted); letter-spacing:0; }
  .card p { color:var(--muted); font-size:14px; margin:8px 0 10px; flex:1; }
  .ops { font-size:13px; color:var(--muted); }
  .ops code { color:var(--text); background:#0a0e13; padding:1px 6px; border-radius:5px; }
  .paywall { font-size:13px; color:var(--muted); margin:10px 0 0; }
  .paywall.ok { color:var(--green-bright); }
  .paywall.bad { color:var(--muted); }
  .why { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; }
  .why-item { border:1px solid var(--line); border-radius:12px; padding:14px 16px; background:rgba(255,255,255,.015); }
  .why-item b { display:block; font-size:14px; margin-bottom:4px; }
  .why-item span { color:var(--muted); font-size:13px; }
  .links { font-size:13px; margin-top:12px; }
  .links a { color:var(--blue); }
  details { margin-top:12px; font-size:13px; border-top:1px solid var(--line); padding-top:12px; }
  details summary { cursor:pointer; color:var(--muted); }
  details summary:hover { color:var(--text); }
  details pre { margin-top:10px; }
  footer { color:var(--muted); font-size:13px; margin-top:40px; border-top:1px solid var(--line); padding-top:18px; display:flex; flex-wrap:wrap; gap:8px 20px; justify-content:space-between; }
  @media (max-width: 720px) {
    h1 { font-size:34px; }
    .stats { grid-template-columns:repeat(2,1fr); }
    .stat:nth-child(3) { border-left:none; }
    .stat { border-top:1px solid var(--line); }
    .stat:nth-child(-n+2) { border-top:none; }
    .steps { grid-template-columns:1fr; }
    .grid { grid-template-columns:1fr; }
    .why { grid-template-columns:1fr; }
    .nav-links { gap:14px; flex-wrap:wrap; justify-content:flex-end; }
  }
</style>
</head>
<body>
<div class="glow" aria-hidden="true"></div>
<div class="wrap">
  <header class="nav">
    <a class="brand" href="/"><span class="mark">V</span> Verdict <em>MCP</em></a>
    <nav class="nav-links">
      <a href="https://registry.modelcontextprotocol.io/v0/servers?search=io.github.cakraegg%2Fverdict-mcp">Registry</a>
      <a href="https://github.com/cakraegg/verdict-mcp">GitHub</a>
      <a href="/skill.md">skill.md</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="/health">Health</a>
    </nav>
  </header>

  <section class="hero">
    <p class="eyebrow"><span class="dot"></span> x402 &middot; Base &middot; MCP 2026-07-28 &nbsp; <span class="pill" id="mcp-status">Checking MCP server&hellip;</span></p>
    <h1>Verdict, <span class="grad">priced per call.</span></h1>
    <p class="sub">Three live verdict APIs &mdash; token safety, wallet risk, token grade &mdash; paid per call in USDC on Base via <a href="https://www.x402.org">x402</a>. No account, no API key, no subscription.</p>
    <p class="sub small">Unpaid calls return HTTP 402 with the payment challenge. Pay once, retry, get the verdict.</p>
  </section>

  <section class="stats">
    <div class="stat"><strong>3</strong><span>live APIs</span></div>
    <div class="stat"><strong>3</strong><span>MCP tools</span></div>
    <div class="stat"><strong>$0.005</strong><span>from, per call</span></div>
    <div class="stat"><strong>$0</strong><span>key &middot; signup &middot; monthly</span></div>
  </section>

  <section class="steps">
    <div class="step"><b>01</b><span>Call a tool</span><i>token-safety, wallet-verdict or token-verdict</i></div>
    <div class="step"><b>02</b><span>Get HTTP 402</span><i>the x402 payment challenge, exact amount</i></div>
    <div class="step"><b>03</b><span>Pay USDC &amp; retry</span><i>same call with X-PAYMENT &mdash; verdict returned</i></div>
  </section>

  <section class="panel">
    <div class="panel-bar">
      <span class="dots"><i></i><i></i><i></i></span>
      <span class="panel-title">One MCP server for all three</span>
      <code class="panel-url">${BASE_URL}/mcp</code>
      <button class="copy-btn" type="button" onclick="copyConfig(this)">Copy config</button>
    </div>
    <pre id="mcp-config"><code>${cfg.replace(/</g, "&lt;")}</code></pre>
    <p class="fine">Streamable HTTP, stateless, MCP protocol 2026-07-28. <code>tools/list</code> returns 3 tools (one per API); <code>tools/call</code> routes to the API and returns its x402 payment challenge until paid.</p>
    <p class="fine">This demo page spent <strong>$0</strong> &mdash; everything below is either free (<code>/.well-known/x402</code>, <code>tools/list</code>) or a live 402 challenge captured 2 Dec 2026.</p>
  </section>

  <p class="section-label">The APIs</p>
  <div class="grid">
    <div class="card accent-green">
      <div class="mono">S</div>
      <h3><a href="https://token-safety-verdict.cakraegg.workers.dev/">Token Safety Verdict</a></h3>
      <div class="price">$0.005 <span>/ call</span></div>
      <p>Safety score 0&ndash;100 + flags for one token before a swap: honeypot risk, sell tax, owner powers, liquidity, holder concentration. Chains: base, ethereum, solana.</p>
      <p class="ops">Tool: <code>token-safety</code> &middot; params: <code>token</code>, <code>chain?</code></p>
      <p class="paywall" data-tool="token-safety" data-args='{"token":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","chain":"base"}'>Checking paywall…</p>
      <div class="links"><a href="https://agent-tools.cloud/services/token-safety-verdict-cakraegg-workers-dev-sub3316">Agent Tools listing &rarr;</a></div>
      <details>
        <summary>Live 402 challenge &mdash; captured 2 Dec 2026 (verification token + bazaar metadata omitted)</summary>
        <pre><code>${ex1.replace(/</g, "&lt;")}</code></pre>
      </details>
    </div>

    <div class="card accent-blue">
      <div class="mono">W</div>
      <h3><a href="https://wallet-verdict.cakraegg.workers.dev/">Wallet Verdict</a></h3>
      <div class="price">$0.005 <span>/ call</span></div>
      <p>Risk score 0&ndash;100 + reasons for one wallet on Base: EOA/contract, ETH + USDC balance, top holdings, tx count, gas runway.</p>
      <p class="ops">Tool: <code>wallet-verdict</code> &middot; params: <code>address</code></p>
      <p class="paywall" data-tool="wallet-verdict" data-args='{"address":"0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291"}'>Checking paywall…</p>
      <div class="links"><a href="https://agent-tools.cloud/services/wallet-verdict-cakraegg-workers-dev-sub3317">Agent Tools listing &rarr;</a></div>
      <details>
        <summary>Live 402 challenge &mdash; captured 2 Dec 2026 (verification token + bazaar metadata omitted)</summary>
        <pre><code>${ex2.replace(/</g, "&lt;")}</code></pre>
      </details>
    </div>

    <div class="card accent-amber">
      <div class="mono">V</div>
      <h3><a href="https://token-verdict-v2.cakraegg.workers.dev/">Token Verdict v2</a></h3>
      <div class="price">$0.02 <span>/ call</span></div>
      <p>Grade A&ndash;F + one-line roast + live onchain metrics (price, 24h volume, liquidity, market cap, pair age, top-pair concentration) for one token. Chains: base, solana, robinhood.</p>
      <p class="ops">Tool: <code>token-verdict</code> &middot; params: <code>tokenAddress</code>, <code>chain?</code></p>
      <p class="paywall" data-tool="token-verdict" data-args='{"tokenAddress":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","chain":"base"}'>Checking paywall…</p>
      <div class="links"><a href="https://agent-tools.cloud/services/token-verdict-v2-cakraegg-workers-dev-sub3334">Agent Tools listing &rarr;</a></div>
      <details>
        <summary>Live 402 challenge &mdash; captured 2 Dec 2026 (verification token + bazaar metadata omitted)</summary>
        <pre><code>${ex3.replace(/</g, "&lt;")}</code></pre>
      </details>
    </div>
  </div>

  <p class="section-label">Why it is built this way</p>
  <div class="why">
    <div class="why-item"><b>No account</b><span>Nothing to sign up for — an agent reads the price and pays. That is the entire onboarding.</span></div>
    <div class="why-item"><b>No API key</b><span>The payment is the access control. There is no key to leak, rotate, or revoke.</span></div>
    <div class="why-item"><b>Price before you pay</b><span>An unpaid call answers with its exact price first. You never pay more than the quote.</span></div>
    <div class="why-item"><b>Paid straight to the provider</b><span>USDC settles on Base straight to the provider wallet — no middleman touches the funds.</span></div>
  </div>

  <footer>
    <span>MCP Registry: <a href="https://registry.modelcontextprotocol.io/v0/servers?search=io.github.cakraegg%2Fverdict-mcp">io.github.cakraegg/verdict-mcp</a> &middot; Source: <a href="https://github.com/cakraegg/verdict-mcp">github.com/cakraegg/verdict-mcp</a></span>
    <span>Discovery: <a href="/.well-known/x402">/.well-known/x402</a> &middot; Health: <a href="/health">/health</a> &middot; MCP: <code>POST /mcp</code></span>
  </footer>
</div>
<script>
  (async () => {
    const el = document.getElementById("mcp-status");
    try {
      const r = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
      const j = await r.json();
      const n = (j.result && j.result.tools) ? j.result.tools.length : 0;
      el.textContent = "MCP server OK — " + n + " tools: " + ((j.result.tools || []).map(t => t.name).join(", "));
      el.className = "pill ok";
    } catch (e) {
      el.textContent = "MCP server check failed: " + e.message;
      el.className = "pill bad";
    }
  })();
  async function checkPaywall(el) {
    const tool = el.getAttribute("data-tool");
    const args = JSON.parse(el.getAttribute("data-args"));
    try {
      const r = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }) });
      const j = await r.json();
      const text = (j.result && j.result.content && j.result.content[0]) ? j.result.content[0].text : "";
      const p = JSON.parse(text);
      const amount = (p.accepts && p.accepts[0]) ? p.accepts[0].amount : null;
      if (amount) {
        const dollars = (Number(amount) / 1000000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
        el.textContent = "Paywall live — $" + dollars + " / call";
        el.className = "paywall ok";
      } else { throw new Error("no 402"); }
    } catch (e) {
      el.textContent = "Live check unavailable — prices from the 2 Dec 2026 snapshot";
      el.className = "paywall bad";
    }
  }
  document.querySelectorAll(".paywall").forEach(checkPaywall);
  async function copyConfig(btn) {
    const el = document.getElementById("mcp-config");
    const text = el.innerText;
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const range = document.createRange();
      range.selectNode(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("copy");
      sel.removeAllRanges();
    }
    const old = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(function () { btn.textContent = old; }, 1500);
  }
</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (path === "/" && request.method === "GET") {
      return new Response(landingPage(), {
        headers: { "Content-Type": "text/html; charset=utf-8", ...corsHeaders() },
      });
    }
    if (path === "/health" && request.method === "GET") {
      return jsonResponse({ status: "ok", server: SERVER_NAME, tools: TOOLS.length });
    }
    if (path === "/.well-known/x402" && request.method === "GET") {
      return jsonResponse(x402Descriptor());
    }
    if (path === "/skill.md" && request.method === "GET") {
      return new Response(SKILL_MD, {
        headers: { "Content-Type": "text/markdown; charset=utf-8", ...corsHeaders() },
      });
    }
    if (path === "/llms.txt" && request.method === "GET") {
      return new Response(LLMS_TXT, {
        headers: { "Content-Type": "text/plain; charset=utf-8", ...corsHeaders() },
      });
    }
    if (path === "/mcp") {
      if (request.method === "POST") return handleMcp(request, env);
      return jsonResponse({ error: "Method Not Allowed", message: "Use POST /mcp with a JSON-RPC 2.0 body." }, 405);
    }
    return jsonResponse({ error: "Not Found" }, 404);
  },
};
