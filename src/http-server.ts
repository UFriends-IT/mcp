import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createUfriendsMcpServer } from './server.js';

export function extractBearerToken(authHeader?: string | string[]): string | undefined {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!raw || !raw.toLowerCase().startsWith('bearer ')) return undefined;
  const token = raw.slice(7).trim();
  return token || undefined;
}

export async function handleMcpHttpRequest(
  req: http.IncomingMessage & { body?: unknown },
  res: http.ServerResponse,
  options: { baseUrl?: string } = {}
): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, X-Ufriends-Allow-Live-Writes'
  );

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        name: '@ufriends/mcp',
        version: '1.0.0',
        transport: 'streamable-http',
        endpoint: 'https://www.ufriends.com.ng/mcp',
        status: 'ok',
        docs: 'https://www.ufriends.com.ng/docs/ai-integration',
        openApi: 'https://www.ufriends.com.ng/openapi.json',
        authentication: 'Optional Authorization: Bearer <sk_test_... or sk_live_sc_...> header. Public docs/schema/fixture tools work with no key.',
      })
    );
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. Use POST for MCP JSON-RPC.' }, id: null }));
    return;
  }

  const apiKey = extractBearerToken(req.headers.authorization);
  const allowLiveHeader = String(req.headers['x-ufriends-allow-live-writes'] || '').toLowerCase() === 'true';

  const server = createUfriendsMcpServer({
    apiKey,
    baseUrl: options.baseUrl || process.env.UFRIENDS_BASE_URL,
    transportMode: 'http',
    allowLiveWrites: allowLiveHeader,
  });

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless serverless Streamable HTTP
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

// Standalone HTTP server when run directly (e.g. `npm run start:http`)
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  const port = Number(process.env.PORT || 3100);
  const httpServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsedBody: unknown;
      try {
        parsedBody = raw ? JSON.parse(raw) : undefined;
      } catch {
        parsedBody = undefined;
      }
      (req as any).body = parsedBody;
      handleMcpHttpRequest(req as any, res).catch((err) => {
        console.error('[ufriends-mcp http] Error:', err);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Internal MCP server error' }));
        }
      });
    });
  });

  httpServer.listen(port, () => {
    console.log(`[ufriends-mcp] Streamable HTTP server listening on http://127.0.0.1:${port}/mcp`);
  });
}
