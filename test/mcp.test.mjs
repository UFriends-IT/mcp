import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { handleMcpHttpRequest } from '../dist/http-server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mockApiServer;
let mockApiBaseUrl;
let mcpHttpServer;
let mcpHttpUrl;

before(async () => {
  mockApiServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: true,
        sandbox: String(req.headers.authorization || '').includes('sk_test_'),
        path: req.url,
        wallet: 25000,
      })
    );
  });
  await new Promise((r) => mockApiServer.listen(0, '127.0.0.1', r));
  mockApiBaseUrl = `http://127.0.0.1:${mockApiServer.address().port}/api/v1`;

  mcpHttpServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      req.body = raw ? JSON.parse(raw) : undefined;
      handleMcpHttpRequest(req, res, { baseUrl: mockApiBaseUrl }).catch((err) => {
        res.writeHead(500);
        res.end(String(err));
      });
    });
  });
  await new Promise((r) => mcpHttpServer.listen(0, '127.0.0.1', r));
  mcpHttpUrl = `http://127.0.0.1:${mcpHttpServer.address().port}/mcp`;
});

after(async () => {
  await new Promise((r) => mockApiServer.close(r));
  await new Promise((r) => mcpHttpServer.close(r));
});

describe('@ufriends/mcp — Dual-Mode Stdio & Hosted Streamable HTTP Suite', () => {
  test('stdio server exposes 18 tools, 4 resources, 4 prompts and runs Tier 1 tools with zero API key', async () => {
    const stdioPath = path.resolve(__dirname, '../dist/bin/stdio.js');
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [stdioPath],
      env: { ...process.env, UFRIENDS_API_KEY: '', UFRIENDS_BASE_URL: mockApiBaseUrl },
    });
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transport);

    try {
      const { tools } = await client.listTools();
      assert.equal(tools.length, 18);

      const { resources } = await client.listResources();
      assert.equal(resources.length, 4);

      const { prompts } = await client.listPrompts();
      assert.equal(prompts.length, 4);

      // Tier 1 search works with ZERO API key
      const searchRes = await client.callTool({ name: 'ufriends_search_docs', arguments: { query: 'nin' } });
      const searchJson = JSON.parse(searchRes.content[0].text);
      assert.ok(searchJson.totalMatches >= 2);

      // Tier 1 error code lookup for 4035 daily spend cap
      const errRes = await client.callTool({ name: 'ufriends_lookup_error_code', arguments: { errorCode: 4035 } });
      const errJson = JSON.parse(errRes.content[0].text);
      assert.equal(errJson.name, 'SCOPED_KEY_DAILY_SPEND_LIMIT_EXCEEDED');

      // Tier 1 webhook generator
      const whRes = await client.callTool({ name: 'ufriends_generate_webhook_verifier', arguments: { framework: 'nextjs' } });
      assert.match(whRes.content[0].text, /verifyAndParseWebhook/);
    } finally {
      await client.close();
    }
  });

  test('hosted Streamable HTTP serves GET health, Tier 1 no-key JSON-RPC, Tier 2 reads, and blocks live writes', async () => {
    // 1. GET health/discovery
    const healthRes = await fetch(mcpHttpUrl);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.endpoint, 'https://www.ufriends.com.ng/mcp');

    const rpc = async (method, params = {}, headers = {}) => {
      const res = await fetch(mcpHttpUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      assert.equal(res.status, 200);
      return res.json();
    };

    // 2. No-key Tier 1 call over HTTP
    const fixtures = await rpc('tools/call', { name: 'ufriends_get_sandbox_fixtures', arguments: {} });
    const parsedFixtures = JSON.parse(fixtures.result.content[0].text);
    assert.equal(parsedFixtures.identity.nin, '11111111111');

    // 3. Sandbox key Tier 3 purchase succeeds
    const sandboxBuy = await rpc(
      'tools/call',
      { name: 'ufriends_purchase_service', arguments: { serviceId: 10, recipient: '08031234567', amount: 500 } },
      { Authorization: 'Bearer sk_test_1234567890abcdef' }
    );
    assert.equal(sandboxBuy.result.isError, undefined);
    assert.equal(JSON.parse(sandboxBuy.result.content[0].text).sandbox, true);

    // 4. Primary uncapped sk_live_ key is ALWAYS blocked on hosted writes (even with opt-in header!)
    const primaryLiveBlocked = await rpc(
      'tools/call',
      { name: 'ufriends_purchase_service', arguments: { serviceId: 10, recipient: '08031234567', amount: 500 } },
      { Authorization: 'Bearer sk_live_uncapped_primary_key', 'X-Ufriends-Allow-Live-Writes': 'true' }
    );
    assert.equal(primaryLiveBlocked.result.isError, true);
    assert.match(primaryLiveBlocked.result.content[0].text, /Hosted MCP safety lock/);

    // 5. Scoped live key (sk_live_sc_) WITHOUT header is blocked; WITH header succeeds
    const scopedNoHeader = await rpc(
      'tools/call',
      { name: 'ufriends_purchase_service', arguments: { serviceId: 10, recipient: '08031234567', amount: 500 } },
      { Authorization: 'Bearer sk_live_sc_1234567890abcdef' }
    );
    assert.equal(scopedNoHeader.result.isError, true);

    const scopedWithHeader = await rpc(
      'tools/call',
      { name: 'ufriends_purchase_service', arguments: { serviceId: 10, recipient: '08031234567', amount: 500 } },
      { Authorization: 'Bearer sk_live_sc_1234567890abcdef', 'X-Ufriends-Allow-Live-Writes': 'true' }
    );
    assert.equal(scopedWithHeader.result.isError, undefined);
  });
});
