// Tes verdict-mcp (remote MCP server, Streamable HTTP stateless).
// Tanpa membayar apa pun: handler fetch worker dipanggil langsung dengan
// objek Request; panggilan upstream ke API live hanya di jalur 402 unpaid.
// Jalankan: node --test test.mjs
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function req(path, opts = {}) {
  return new Request(`https://verdict-mcp.cakraegg.workers.dev${path}`, opts);
}

async function mcp(body, extraHeaders = {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json", ...extraHeaders };
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  return worker.fetch(req("/mcp", { method: "POST", headers, body: payload }));
}

function findAmount(challenge) {
  const accepts = challenge.accepts || (challenge.payment && challenge.payment.accepts) || [];
  return accepts.map((a) => a.amount);
}

describe("verdict-mcp landing + discovery", () => {
  it("GET / → 200 HTML berisi verdict-mcp", async () => {
    const res = await worker.fetch(req("/"));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/html/);
    const html = await res.text();
    assert.ok(html.includes("verdict-mcp"));
    assert.ok(html.includes("https://verdict-mcp.cakraegg.workers.dev/mcp"));
    assert.ok(html.includes("Token Safety Verdict"));
    assert.ok(html.includes("Wallet Verdict"));
    assert.ok(html.includes("Token Verdict v2"));
  });

  it("GET /health → 200 {status:ok, server, tools:3}", async () => {
    const res = await worker.fetch(req("/health"));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok", server: "verdict-mcp", tools: 3 });
  });

  it("GET /skill.md → 200, mentions verdict-mcp + tools", async () => {
    const res = await worker.fetch(req("/skill.md"));
    assert.equal(res.status, 200);
    const t = await res.text();
    assert.ok(t.includes("verdict-mcp"));
    assert.ok(t.includes("token-safety"));
    assert.ok(t.includes("wallet-verdict"));
    assert.ok(t.includes("token-verdict"));
  });

  it("GET /llms.txt → 200, mentions verdict-mcp", async () => {
    const res = await worker.fetch(req("/llms.txt"));
    assert.equal(res.status, 200);
    const t = await res.text();
    assert.ok(t.includes("Verdict MCP"));
    assert.ok(t.includes("token-safety"));
  });

  it("GET /.well-known/x402 → 200, 3 resources + 3 accepts", async () => {
    const res = await worker.fetch(req("/.well-known/x402"));
    assert.equal(res.status, 200);
    const d = await res.json();
    assert.equal(d.x402Version, 2);
    assert.equal(d.resources.length, 3);
    assert.equal(d.accepts.length, 3);
    assert.deepEqual(d.accepts.map((a) => a.amount), ["5000", "5000", "20000"]);
    assert.ok(d.accepts.every((a) => a.payTo === "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291"));
    assert.ok(d.accepts.every((a) => a.asset === USDC));
  });

  it("OPTIONS → 204 + CORS", async () => {
    const res = await worker.fetch(req("/mcp", { method: "OPTIONS" }));
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
  });
});

describe("POST /mcp JSON-RPC", () => {
  it("initialize → serverInfo verdict-mcp, echo protocolVersion", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.jsonrpc, "2.0");
    assert.equal(j.id, 1);
    assert.equal(j.result.protocolVersion, "2025-06-18");
    assert.deepEqual(j.result.serverInfo, { name: "verdict-mcp", version: "1.0.0" });
    assert.deepEqual(j.result.capabilities, { tools: {} });
  });

  it("initialize versi tak dikenal → versi terbaru server", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    const j = await res.json();
    assert.equal(j.result.protocolVersion, "2026-07-28");
  });

  it("notifications/initialized → 204 tanpa balasan", async () => {
    const res = await mcp({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(res.status, 204);
    assert.equal(await res.text(), "");
  });

  it("ping → {}", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 3, method: "ping" });
    assert.deepEqual((await res.json()).result, {});
  });

  it("tools/list → tepat 3 tools", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 4, method: "tools/list", params: {} });
    const j = await res.json();
    assert.equal(j.result.tools.length, 3);
    assert.deepEqual(j.result.tools.map((t) => t.name), ["token-safety", "wallet-verdict", "token-verdict"]);
    for (const t of j.result.tools) {
      assert.equal(t.inputSchema.type, "object");
      assert.ok(t.description.length > 20);
    }
  });

  it("tools/call token-safety unpaid → tantangan 402 (amount 5000)", async () => {
    const res = await mcp({
      jsonrpc: "2.0", id: 5, method: "tools/call",
      params: { name: "token-safety", arguments: { token: USDC, chain: "base" } },
    });
    const j = await res.json();
    assert.equal(j.error, undefined);
    assert.equal(j.result.isError, undefined);
    const challenge = JSON.parse(j.result.content[0].text);
    assert.ok(findAmount(challenge).includes("5000"), `amount 5000 tidak ditemukan: ${j.result.content[0].text.slice(0, 300)}`);
  });

  it("tools/call wallet-verdict unpaid → tantangan 402 (amount 5000)", async () => {
    const res = await mcp({
      jsonrpc: "2.0", id: 6, method: "tools/call",
      params: { name: "wallet-verdict", arguments: { address: "0x89f982eefff6e6cd8e4f4dca6d290a6d6208c291" } },
    });
    const j = await res.json();
    const challenge = JSON.parse(j.result.content[0].text);
    assert.ok(findAmount(challenge).includes("5000"));
  });

  it("tools/call token-verdict unpaid → tantangan 402 (amount 20000)", async () => {
    const res = await mcp({
      jsonrpc: "2.0", id: 7, method: "tools/call",
      params: { name: "token-verdict", arguments: { tokenAddress: USDC, chain: "base" } },
    });
    const j = await res.json();
    const challenge = JSON.parse(j.result.content[0].text);
    assert.ok(findAmount(challenge).includes("20000"));
  });

  it("tools/call argumen tidak valid → isError true (tanpa panggil API)", async () => {
    for (const params of [
      { name: "token-safety", arguments: { token: "bukan-address" } },
      { name: "wallet-verdict", arguments: { address: "0x123" } },
      { name: "token-verdict", arguments: { tokenAddress: "xyz" } },
      { name: "token-safety", arguments: { token: USDC, chain: "polygon" } },
    ]) {
      const res = await mcp({ jsonrpc: "2.0", id: 8, method: "tools/call", params });
      const j = await res.json();
      assert.equal(j.result.isError, true, `seharusnya isError: ${JSON.stringify(params)}`);
    }
  });

  it("tools/call tool tak dikenal → error -32602", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "tidak-ada", arguments: {} } });
    const j = await res.json();
    assert.equal(j.error.code, -32602);
  });

  it("method tak dikenal → error -32601", async () => {
    const res = await mcp({ jsonrpc: "2.0", id: 10, method: "resources/list", params: {} });
    const j = await res.json();
    assert.equal(j.error.code, -32601);
  });

  it("JSON tidak valid → error -32700", async () => {
    const res = await mcp("{bukan json");
    const j = await res.json();
    assert.equal(j.error.code, -32700);
    assert.equal(j.id, null);
  });

  it("GET /mcp → 405", async () => {
    const res = await worker.fetch(req("/mcp"));
    assert.equal(res.status, 405);
  });
});
