# Verdict MCP (remote)

Remote MCP server (Streamable HTTP) for three x402 pay-per-call verdict APIs on Base. No account, no API key — the calling agent pays per call in USDC.

**MCP endpoint:** `https://verdict-mcp.cakraegg.workers.dev/mcp`

```json
{
  "mcpServers": {
    "verdict": {
      "url": "https://verdict-mcp.cakraegg.workers.dev/mcp",
      "transport": { "type": "streamable-http" }
    }
  }
}
```

## Tools

| Tool | What it does | Price |
| --- | --- | --- |
| `token-safety` | Safety score 0–100 + flags for one token (honeypot, sell tax, owner powers, liquidity, concentration) | $0.005 |
| `wallet-verdict` | Risk score 0–100 + reasons for one wallet on Base | $0.005 |
| `token-verdict` | Grade A–F + roast + live onchain metrics for one token | $0.02 |

Unpaid `tools/call` returns the x402 payment challenge; pay and retry with the `X-PAYMENT` header.

## Links

- Landing page: https://verdict-mcp.cakraegg.workers.dev/
- Registry: `io.github.cakraegg/verdict-mcp`
- APIs: [Token Safety Verdict](https://token-safety-verdict.cakraegg.workers.dev/) · [Wallet Verdict](https://wallet-verdict.cakraegg.workers.dev/) · [Token Verdict v2](https://token-verdict-v2.cakraegg.workers.dev/)
- Worker source: `worker.js` in this repo (Cloudflare Worker, dependency-free). Upstream APIs are reached via service bindings — plain `workers.dev` fetches are blocked by the Cloudflare edge (HTTP 404, error code 1042).
