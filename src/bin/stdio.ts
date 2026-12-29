#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createUfriendsMcpServer } from '../server.js';

async function main() {
  const server = createUfriendsMcpServer({
    apiKey: process.env.UFRIENDS_API_KEY,
    baseUrl: process.env.UFRIENDS_BASE_URL,
    transportMode: 'stdio',
    allowLiveWrites: String(process.env.UFRIENDS_ALLOW_LIVE_WRITES || '').toLowerCase() === 'true',
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[ufriends-mcp] Fatal startup error:', err);
  process.exit(1);
});
