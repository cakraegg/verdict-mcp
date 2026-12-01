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

// ---------------------------------------------------------------------------
// Landing page (statis — contoh 402 di bawah ini contoh, bukan panggilan live;
// halaman ini menghabiskan $0)
// ---------------------------------------------------------------------------
function example402(amount, resource, description) {
  return JSON.stringify(
    {
      error: "Payment Required",
      payment: {
        x402Version: 2,
        accepts: [
          {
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
          },
        ],
        error: "Payment Required",
      },
    },
    null,
    2,
  );
}

function landingPage() {
  const cfg = JSON.stringify(
    { mcpServers: { verdict: { url: `${BASE_URL}/mcp`, transport: { type: "streamable-http" } } } },
    null,
    2,
  );
  const ex1 = example402(5000, `${TOKEN_SAFETY_BASE}/v1/token-safety?chain=base&token=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, "Token Safety Verdict - one paid call (USDC via x402)");
  const ex2 = example402(5000, `${WALLET_VERDICT_BASE}/v1/wallet/0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291/verdict`, "Wallet Verdict - one paid call (USDC via x402)");
  const ex3 = example402(20000, `${TOKEN_VERDICT_V2_BASE}/v1/verdict`, "Token Verdict v2 - one paid call (USDC via x402)");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verdict APIs — pay-per-call verdict APIs (x402, no key)</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0f14; color: #e5e7eb; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.6; }
  main { max-width: 880px; margin: 0 auto; padding: 40px 20px 64px; }
  h1 { font-size: 30px; margin: 0 0 8px; color: #f9fafb; }
  h2 { font-size: 20px; margin: 28px 0 6px; color: #f9fafb; }
  h2 .pill { vertical-align: middle; }
  p { margin: 8px 0; color: #d1d5db; }
  a { color: #7dd3fc; }
  pre { background: #111827; border: 1px solid #1f2937; border-radius: 10px; padding: 14px 16px; overflow-x: auto; font-size: 13px; line-height: 1.5; color: #d1d5db; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .card { background: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 18px 20px; margin-top: 20px; }
  .pill { display: inline-block; background: #064e3b; color: #6ee7b7; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 600; margin-left: 8px; }
  .pill.blue { background: #1e3a8a; color: #93c5fd; }
  .muted { color: #9ca3af; font-size: 14px; }
  .ops { color: #9ca3af; font-size: 14px; }
  .ops code { color: #e5e7eb; }
  #mcp-status { color: #9ca3af; font-size: 14px; }
  #mcp-status.ok { color: #6ee7b7; }
  #mcp-status.bad { color: #fca5a5; }
</style>
</head>
<body>
<main>
  <h1>Verdict APIs — pay-per-call verdict APIs (x402, no key)</h1>
  <p>Three live verdict APIs on Cloudflare Workers. Paid per call in USDC on Base via <a href="https://www.x402.org">x402</a> — no account, no API key, no subscription.</p>
  <p>Unpaid calls return HTTP 402 with the payment challenge; pay once, retry, get the verdict.</p>

  <h2>One MCP server for all three: <code>${BASE_URL}/mcp</code></h2>
  <p id="mcp-status">Checking MCP server…</p>
  <pre><code>${cfg.replace(/</g, "&lt;")}</code></pre>
  <p class="muted">Streamable HTTP, stateless, MCP protocol 2026-07-28. <code>tools/list</code> returns 3 tools (one per API); <code>tools/call</code> routes to the API and returns its x402 payment challenge until paid.</p>
  <p class="muted">This demo page spent <strong>$0</strong> — everything below is either free (<code>/.well-known/x402</code>, <code>tools/list</code>) or a static example of the live 402 challenge.</p>

  <div class="card">
    <h2>1. Token Safety Verdict <span class="pill">$0.005 / call</span></h2>
    <p>Safety score 0–100 + flags for one token before a swap: honeypot risk, sell tax, owner powers, liquidity, holder concentration. Chains: base, ethereum, solana.</p>
    <p class="ops">Tool: <code>token-safety</code> — $0.005 · params: <code>token</code>, <code>chain?</code></p>
    <p><strong>Example response — static HTTP 402 challenge (unpaid call)</strong></p>
    <pre><code>${ex1.replace(/</g, "&lt;")}</code></pre>
  </div>

  <div class="card">
    <h2>2. Wallet Verdict <span class="pill">$0.005 / call</span></h2>
    <p>Risk score 0–100 + reasons for one wallet on Base: EOA/contract, ETH + USDC balance, top holdings, tx count, gas runway.</p>
    <p class="ops">Tool: <code>wallet-verdict</code> — $0.005 · params: <code>address</code></p>
    <p><strong>Example response — static HTTP 402 challenge (unpaid call)</strong></p>
    <pre><code>${ex2.replace(/</g, "&lt;")}</code></pre>
  </div>

  <div class="card">
    <h2>3. Token Verdict v2 <span class="pill blue">$0.02 / call</span></h2>
    <p>Grade A–F + one-line roast + live onchain metrics (price, 24h volume, liquidity, market cap, pair age, top-pair concentration) for one token. Chains: base, solana, robinhood.</p>
    <p class="ops">Tool: <code>token-verdict</code> — $0.02 · params: <code>tokenAddress</code>, <code>chain?</code></p>
    <p><strong>Example response — static HTTP 402 challenge (unpaid call)</strong></p>
    <pre><code>${ex3.replace(/</g, "&lt;")}</code></pre>
  </div>

  <p class="muted" style="margin-top:28px">Discovery: <a href="/.well-known/x402">/.well-known/x402</a> · Health: <a href="/health">/health</a> · MCP: <code>POST /mcp</code></p>
</main>
<script>
  (async () => {
    const el = document.getElementById("mcp-status");
    try {
      const r = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
      const j = await r.json();
      const n = (j.result && j.result.tools) ? j.result.tools.length : 0;
      el.textContent = "MCP server OK — " + n + " tools: " + ((j.result.tools || []).map(t => t.name).join(", "));
      el.className = "ok";
    } catch (e) {
      el.textContent = "MCP server check failed: " + e.message;
      el.className = "bad";
    }
  })();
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
      return jsonResponse({ status: "ok" });
    }
    if (path === "/.well-known/x402" && request.method === "GET") {
      return jsonResponse(x402Descriptor());
    }
    if (path === "/mcp") {
      if (request.method === "POST") return handleMcp(request, env);
      return jsonResponse({ error: "Method Not Allowed", message: "Use POST /mcp with a JSON-RPC 2.0 body." }, 405);
    }
    return jsonResponse({ error: "Not Found" }, 404);
  },
};
