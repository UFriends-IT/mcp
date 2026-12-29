import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  assertWritePermission,
  callUfriendsApi,
  type McpRuntimeConfig,
  UfriendsMcpApiError,
} from './apiClient.js';
import {
  ERROR_CODES,
  SANDBOX_FIXTURES,
  findEndpoint,
  generateWebhookVerifierSnippet,
  listEndpoints,
  loadOpenApiSpec,
  searchEndpoints,
} from './data/catalog.js';

function jsonContent(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorContent(err: unknown) {
  if (err instanceof UfriendsMcpApiError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: err.message,
              statusCode: err.statusCode,
              details: err.payload,
            },
            null,
            2
          ),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [{ type: 'text' as const, text: (err as Error)?.message || String(err) }],
  };
}

export function createUfriendsMcpServer(config: McpRuntimeConfig): McpServer {
  const server = new McpServer({
    name: 'ufriends-mcp',
    version: '1.0.0',
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TIER 1 — Public / No-Auth Discovery, Schema, Fixtures & Codegen Tools (6)
  // ═══════════════════════════════════════════════════════════════════════════

  server.tool(
    'ufriends_search_docs',
    'Search Ufriends Developer API v1 endpoints and documentation by keyword or tag (no API key required).',
    {
      query: z.string().describe('Search keywords, e.g. "data", "nin slip", "electricity", "webhook", "bulk"'),
      tag: z.string().optional().describe('Optional category filter: Services, Identity, Manual Services, Wallet, Webhooks, Bulk VTU, PINs & Recharge Cards'),
    },
    async ({ query, tag }) => {
      const matches = searchEndpoints(query, tag).map((ep) => ({
        operationId: ep.operationId,
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        tags: ep.tags,
        docsUrl: `https://www.ufriends.com.ng/docs/api/${ep.operationId}`,
        markdownUrl: `https://www.ufriends.com.ng/docs/api/${ep.operationId}.md`,
      }));
      return jsonContent({ totalMatches: matches.length, endpoints: matches });
    }
  );

  server.tool(
    'ufriends_list_endpoints',
    'List all 33 Ufriends Developer API v1 endpoints grouped by category (no API key required).',
    {
      tag: z.string().optional().describe('Optional tag to filter by'),
    },
    async ({ tag }) => {
      const eps = searchEndpoints('', tag).map((ep) => ({
        operationId: ep.operationId,
        method: ep.method,
        path: ep.path,
        summary: ep.summary,
        tags: ep.tags,
      }));
      return jsonContent({ total: eps.length, baseUrl: 'https://www.ufriends.com.ng/api/v1', endpoints: eps });
    }
  );

  server.tool(
    'ufriends_get_endpoint',
    'Get full OpenAPI 3.1 schema, parameters, requestBody, responses, and SDK usage for any Ufriends endpoint (no API key required).',
    {
      endpoint: z.string().describe('operationId (e.g. "purchase-service", "verify-nin") or path (e.g. "/api/v1/services/purchase")'),
    },
    async ({ endpoint }) => {
      const ep = findEndpoint(endpoint);
      if (!ep) {
        return errorContent(new Error(`Endpoint "${endpoint}" not found. Call ufriends_list_endpoints to see all 33 endpoints.`));
      }
      return jsonContent({
        ...ep,
        docsUrl: `https://www.ufriends.com.ng/docs/api/${ep.operationId}`,
        markdownUrl: `https://www.ufriends.com.ng/docs/api/${ep.operationId}.md`,
        sdks: {
          node: 'npm install @ufriends/sdk',
          python: 'pip install ufriends',
          php: 'composer require ufriends/sdk',
        },
      });
    }
  );

  server.tool(
    'ufriends_get_sandbox_fixtures',
    'Return deterministic Sandbox (sk_test_) test phone numbers, meter numbers, smartcard/IUC numbers, NINs, and BVNs (no API key required).',
    {},
    async () => jsonContent(SANDBOX_FIXTURES)
  );

  server.tool(
    'ufriends_lookup_error_code',
    'Explain any Ufriends API v1 errorCode (4001-5000, including 4034 scoped key & 4035 daily spend cap) with remediation steps (no API key required).',
    {
      errorCode: z.union([z.string(), z.number()]).optional().describe('Specific errorCode (e.g. 4029, 4034, 4035). Leave empty to list all error codes.'),
    },
    async ({ errorCode }) => {
      if (errorCode === undefined || errorCode === '') {
        return jsonContent({ errorCodes: ERROR_CODES });
      }
      const key = String(errorCode).trim();
      const entry = ERROR_CODES[key];
      if (!entry) {
        return errorContent(new Error(`Unknown errorCode "${key}". Known codes: ${Object.keys(ERROR_CODES).join(', ')}`));
      }
      return jsonContent({ errorCode: Number(key), ...entry });
    }
  );

  server.tool(
    'ufriends_generate_webhook_verifier',
    'Generate a production-ready, constant-time HMAC-SHA256 webhook verification handler for Express, Next.js, FastAPI, or Laravel (no API key required).',
    {
      framework: z.enum(['express', 'nextjs', 'fastapi', 'laravel']).default('express'),
    },
    async ({ framework }) => ({
      content: [{ type: 'text' as const, text: generateWebhookVerifierSnippet(framework) }],
    })
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // TIER 2 — Read-Only Authenticated Account & Catalog Tools (7)
  // ═══════════════════════════════════════════════════════════════════════════

  server.tool(
    'ufriends_get_wallet_balance',
    'Fetch the authenticated vendor wallet balance in NGN (works with sk_test_, sk_live_, or read-only sk_live_sc_ key).',
    {},
    async () => {
      try {
        return jsonContent(await callUfriendsApi(config, 'GET', '/wallet/balance'));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_list_services',
    'Fetch live wholesale plans and serviceIds for a category: airtime, data, cable, electricity, exam, data_pin, or recharge_card.',
    {
      type: z.enum(['airtime', 'data', 'cable', 'electricity', 'exam', 'data_pin', 'recharge_card']),
    },
    async ({ type }) => {
      try {
        return jsonContent(await callUfriendsApi(config, 'GET', `/services/${encodeURIComponent(type)}`));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_verify_customer',
    'Validate a Nigerian electricity meter number or Cable TV smartcard/IUC number before purchasing.',
    {
      type: z.enum(['cable', 'electricity']),
      serviceId: z.number().int().positive().optional(),
      customerNumber: z.string().min(4),
      meterType: z.enum(['prepaid', 'postpaid']).optional(),
      provider: z.string().optional(),
    },
    async (args) => {
      try {
        return jsonContent(await callUfriendsApi(config, 'POST', '/services/verify', { body: args }));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_get_identity_pricing',
    'Fetch wholesale pricing for official NIN and BVN verification & slip generation.',
    {},
    async () => {
      try {
        return jsonContent(await callUfriendsApi(config, 'GET', '/identity/pricing'));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_get_manual_services_pricing',
    'Fetch pricing for manual identity services (NIN modification, BVN modification, BVN retrieval).',
    {},
    async () => {
      try {
        return jsonContent(await callUfriendsApi(config, 'GET', '/manual-services/pricing'));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_list_transactions',
    'List recent developer API wallet transactions with pagination.',
    {
      page: z.number().int().positive().default(1),
      limit: z.number().int().min(1).max(100).default(20),
    },
    async ({ page, limit }) => {
      try {
        return jsonContent(await callUfriendsApi(config, 'GET', '/wallet/transactions', { query: { page, limit } }));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_get_transaction',
    'Look up a single transaction status and details by its reference.',
    {
      reference: z.string().min(3),
    },
    async ({ reference }) => {
      try {
        return jsonContent(
          await callUfriendsApi(config, 'GET', `/wallet/transactions/${encodeURIComponent(reference)}`)
        );
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // TIER 3 — Sandbox Execution / Guarded Write Tools (5)
  // ═══════════════════════════════════════════════════════════════════════════

  server.tool(
    'ufriends_purchase_service',
    'Purchase data, airtime, electricity, cable TV, or exam PIN. Strictly sandbox-only (sk_test_) by default; auto-generates UUID idempotencyKey.',
    {
      serviceId: z.number().int().positive(),
      recipient: z.string().min(5),
      amount: z.number().positive().optional(),
      quantity: z.number().int().positive().optional(),
      networkType: z.string().optional(),
      meterType: z.string().optional(),
      idempotencyKey: z.string().optional(),
    },
    async (args) => {
      try {
        assertWritePermission(config, 'ufriends_purchase_service');
        return jsonContent(
          await callUfriendsApi(config, 'POST', '/services/purchase', {
            body: args,
            attachIdempotencyKey: true,
          })
        );
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_verify_nin',
    'Verify a Nigerian NIN or generate an official NIN slip (regular, standard, premium, vnin). Sandbox-only by default.',
    {
      nin: z.string().optional(),
      phone: z.string().optional(),
      lookupMethod: z.enum(['nin', 'phone']).default('nin'),
      slipType: z.enum(['regular', 'standard', 'premium', 'vnin']).default('premium'),
      idempotencyKey: z.string().optional(),
    },
    async (args) => {
      try {
        assertWritePermission(config, 'ufriends_verify_nin');
        return jsonContent(
          await callUfriendsApi(config, 'POST', '/identity/nin', {
            body: args,
            attachIdempotencyKey: true,
          })
        );
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_verify_bvn',
    'Verify a Nigerian 11-digit BVN and generate an official BVN slip. Sandbox-only by default.',
    {
      bvn: z.string().length(11),
      slipType: z.string().default('standard'),
      idempotencyKey: z.string().optional(),
    },
    async (args) => {
      try {
        assertWritePermission(config, 'ufriends_verify_bvn');
        return jsonContent(
          await callUfriendsApi(config, 'POST', '/identity/bvn', {
            body: args,
            attachIdempotencyKey: true,
          })
        );
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_purchase_pins',
    'Purchase WAEC, NECO, NABTEB, or JAMB exam PINs. Sandbox-only by default.',
    {
      serviceId: z.number().int().positive(),
      quantity: z.number().int().min(1).max(20).default(1),
      idempotencyKey: z.string().optional(),
    },
    async (args) => {
      try {
        assertWritePermission(config, 'ufriends_purchase_pins');
        return jsonContent(
          await callUfriendsApi(config, 'POST', '/pins/purchase', {
            body: args,
            attachIdempotencyKey: true,
          })
        );
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  server.tool(
    'ufriends_create_bulk_job',
    'Create a Bulk VTU batch job from an array of airtime/data items. Sandbox-only by default.',
    {
      items: z
        .array(
          z.object({
            service: z.string(),
            phone: z.string(),
            amount: z.union([z.number(), z.string()]),
            variation_code: z.string().optional(),
            network: z.string().optional(),
          })
        )
        .min(1)
        .max(1000),
    },
    async ({ items }) => {
      try {
        assertWritePermission(config, 'ufriends_create_bulk_job');
        return jsonContent(await callUfriendsApi(config, 'POST', '/bulk/jobs', { body: { items } }));
      } catch (err) {
        return errorContent(err);
      }
    }
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // MCP RESOURCES (4)
  // ═══════════════════════════════════════════════════════════════════════════

  server.resource('openapi', 'ufriends://openapi', { mimeType: 'application/openapi+json' }, async () => ({
    contents: [
      {
        uri: 'ufriends://openapi',
        mimeType: 'application/openapi+json',
        text: JSON.stringify(loadOpenApiSpec(), null, 2),
      },
    ],
  }));

  server.resource('sandbox-fixtures', 'ufriends://sandbox-fixtures', { mimeType: 'application/json' }, async () => ({
    contents: [
      {
        uri: 'ufriends://sandbox-fixtures',
        mimeType: 'application/json',
        text: JSON.stringify(SANDBOX_FIXTURES, null, 2),
      },
    ],
  }));

  server.resource('error-codes', 'ufriends://error-codes', { mimeType: 'application/json' }, async () => ({
    contents: [
      {
        uri: 'ufriends://error-codes',
        mimeType: 'application/json',
        text: JSON.stringify(ERROR_CODES, null, 2),
      },
    ],
  }));

  server.resource('ai-integration-guide', 'ufriends://ai-integration-guide', { mimeType: 'text/markdown' }, async () => ({
    contents: [
      {
        uri: 'ufriends://ai-integration-guide',
        mimeType: 'text/markdown',
        text: [
          '# Ufriends Developer API v1 — AI Integration Quick Reference',
          '',
          '- Base URL: `https://www.ufriends.com.ng/api/v1`',
          '- OpenAPI 3.1 Spec: `https://www.ufriends.com.ng/openapi.json`',
          '- Full LLM Manual: `https://www.ufriends.com.ng/llms-full.txt`',
          '- Official SDKs: `npm install @ufriends/sdk` | `pip install ufriends` | `composer require ufriends/sdk`',
          '- Official MCP: `npx -y @ufriends/mcp` or `https://www.ufriends.com.ng/mcp`',
          '- Security Rules: Always start with `sk_test_...` Sandbox keys, load keys from `process.env.UFRIENDS_API_KEY`, use scoped daily-capped keys (`sk_live_sc_...`) for production bots, include UUID `idempotencyKey` on purchases, and verify `X-Ufriends-Signature` with constant-time HMAC-SHA256.',
        ].join('\n'),
      },
    ],
  }));

  // ═══════════════════════════════════════════════════════════════════════════
  // MCP PROMPTS (4)
  // ═══════════════════════════════════════════════════════════════════════════

  server.prompt(
    'integrate-vtu-data',
    'Scaffold Nigerian MTN/Airtel/Glo/9mobile cheap data vending with Sandbox testing, UUID idempotency, and HMAC webhooks.',
    { stack: z.enum(['node', 'nextjs', 'python', 'laravel']).default('node') },
    ({ stack }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Build a production-ready Nigerian data vending integration using Ufriends Developer API v1 in ${stack}. ` +
              `Use the official SDK (@ufriends/sdk for node/nextjs, ufriends for python, ufriends/sdk for laravel), ` +
              `call ufriends_get_endpoint for list-services and purchase-service, use ufriends_get_sandbox_fixtures for tests, ` +
              `enforce sk_test_ sandbox-first via UFRIENDS_API_KEY env var, include UUID idempotencyKey, and generate a constant-time HMAC webhook handler.`,
          },
        },
      ],
    })
  );

  server.prompt(
    'integrate-nin-bvn-kyc',
    'Scaffold official Nigerian NIN & BVN verification and PDF slip download flow using Ufriends API v1.',
    { stack: z.enum(['node', 'python', 'laravel']).default('node') },
    ({ stack }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Implement Nigerian NIN & BVN KYC verification with official PDF slip download using Ufriends Developer API v1 in ${stack}. ` +
              `Inspect verify-nin, verify-bvn, and download-identity-slip schemas via ufriends_get_endpoint, handle Sandbox vs Live modes cleanly, and store references for idempotent reconciliation.`,
          },
        },
      ],
    })
  );

  server.prompt(
    'migrate-from-vtpass',
    'Refactor an existing VTPass or ClubKonnect VTU integration to Ufriends Developer API v1.',
    { currentProvider: z.string().default('VTPass') },
    ({ currentProvider }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Migrate this codebase from ${currentProvider} to Ufriends Developer API v1. ` +
              `Use ufriends_list_endpoints to map catalog discovery, customer verification, purchases, and webhook callbacks. ` +
              `Replace hardcoded credentials with UFRIENDS_API_KEY (sk_test_ first), add UUID idempotencyKey, and add constant-time X-Ufriends-Signature verification.`,
          },
        },
      ],
    })
  );

  server.prompt(
    'debug-webhook-signature',
    'Diagnose and fix X-Ufriends-Signature HMAC-SHA256 verification failures.',
    { framework: z.enum(['express', 'nextjs', 'fastapi', 'laravel']).default('express') },
    ({ framework }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Debug why Ufriends webhook signature verification is failing in ${framework}. ` +
              `Call ufriends_generate_webhook_verifier for ${framework}, verify we are hashing the raw unparsed request body bytes (not re-stringified JSON) with HMAC-SHA256 hex digest and constant-time comparison.`,
          },
        },
      ],
    })
  );

  return server;
}
