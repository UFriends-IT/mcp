import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface OpenApiEndpointRecord {
  operationId: string;
  method: string;
  path: string;
  summary: string;
  description: string;
  tags: string[];
  parameters: unknown[];
  requestBody?: unknown;
  responses?: unknown;
  security?: unknown[];
}

export const SANDBOX_FIXTURES = {
  environment: 'sandbox',
  apiKeyPrefix: 'sk_test_',
  note: 'Sandbox requests simulate responses with zero wallet deduction and never hit upstream live providers.',
  phoneNumbers: {
    mtnSuccess: '08031234567',
    airtelSuccess: '08021234567',
    gloSuccess: '08051234567',
    nineMobileSuccess: '08091234567',
  },
  electricity: {
    prepaidMeter: '45012345678',
    postpaidMeter: '01020304050',
  },
  cable: {
    dstvSmartcard: '1234567890',
    gotvIuc: '2012345678',
    startimesCard: '02123456789',
  },
  identity: {
    nin: '11111111111',
    bvn: '22222222222',
    slipTypes: ['regular', 'standard', 'premium', 'vnin'],
  },
};

export const ERROR_CODES: Record<string, { http: number; name: string; cause: string; fix: string }> = {
  '4001': {
    http: 401,
    name: 'API_KEY_REQUIRED',
    cause: 'Missing Authorization: Bearer <API_KEY> header.',
    fix: 'Send Authorization: Bearer sk_test_... (Sandbox) or sk_live_sc_... (Scoped Live Key).',
  },
  '4002': {
    http: 401,
    name: 'INVALID_API_KEY',
    cause: 'API key is malformed, unknown, expired, or revoked.',
    fix: 'Verify your key in /docs API Keys drawer or create a fresh scoped key.',
  },
  '4003': {
    http: 403,
    name: 'ACCOUNT_SUSPENDED',
    cause: 'The vendor account is suspended.',
    fix: 'Contact Ufriends support via https://www.ufriends.com.ng/contact.',
  },
  '4004': {
    http: 403,
    name: 'ACCOUNT_TERMINATED',
    cause: 'The vendor account has been terminated.',
    fix: 'Contact Ufriends support.',
  },
  '4005': {
    http: 403,
    name: 'SECURITY_HOLD',
    cause: 'Automated fraud/velocity guard placed a temporary security hold on the wallet.',
    fix: 'Review account security alerts and contact support to clear the hold.',
  },
  '4029': {
    http: 429,
    name: 'RATE_LIMIT_EXCEEDED',
    cause: 'Exceeded tier request limit (Vendor: 300 req/min) or brute-force invalid key limit.',
    fix: 'Honor the Retry-After response header and apply exponential backoff (built into @ufriends/sdk).',
  },
  '4031': {
    http: 403,
    name: 'VENDOR_TIER_REQUIRED',
    cause: 'External Developer API v1 requires a Vendor account (type === 3).',
    fix: 'Upgrade to a Vendor account at https://www.ufriends.com.ng/dashboard/upgrade.',
  },
  '4032': {
    http: 403,
    name: 'IP_NOT_WHITELISTED_OR_TENANT_RESTRICTED',
    cause: 'Client IP is not in the key/account IP allowlist, or request came from a non-root tenant account.',
    fix: 'Add your server egress IP to allowedIps or use a root Ufriends Vendor account.',
  },
  '4033': {
    http: 403,
    name: 'SANDBOX_KEY_LIVE_RESOURCE_DENIED',
    cause: 'An sk_test_ sandbox key attempted to read or mutate live production resources (webhooks, live slips, live reports).',
    fix: 'Use a live key (sk_live_ or scoped sk_live_sc_) for live production resources.',
  },
  '4034': {
    http: 403,
    name: 'SCOPED_KEY_MISSING_PERMISSION',
    cause: 'The scoped API key (sk_live_sc_ / sk_test_sc_) lacks the required scope (check response.requiredScope).',
    fix: 'Update the scoped key permissions or create a key with the needed scope (e.g., write:vtu, read:wallet).',
  },
  '4035': {
    http: 403,
    name: 'SCOPED_KEY_DAILY_SPEND_LIMIT_EXCEEDED',
    cause: 'The scoped live API key reached its daily NGN spend cap (resets at midnight WAT, Africa/Lagos).',
    fix: 'Check response.remaining / response.dailyLimit and wait until 00:00 WAT or raise the key dailySpendLimit.',
  },
  '5000': {
    http: 500,
    name: 'INTERNAL_AUTH_OR_SERVER_ERROR',
    cause: 'Unexpected server error.',
    fix: 'Retry with the same idempotencyKey and inspect transaction status via GET /api/v1/wallet/transactions/{reference}.',
  },
};

let cachedSpec: Record<string, any> | null = null;

export function loadOpenApiSpec(): Record<string, any> {
  if (cachedSpec) return cachedSpec;
  const candidates = [
    path.resolve(__dirname, '../../data/openapi.json'),
    path.resolve(__dirname, '../data/openapi.json'),
    path.resolve(process.cwd(), 'data/openapi.json'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      cachedSpec = JSON.parse(fs.readFileSync(file, 'utf8'));
      return cachedSpec!;
    }
  }
  throw new Error('Bundled data/openapi.json not found. Run npm run sync:spec.');
}

export function listEndpoints(): OpenApiEndpointRecord[] {
  const spec = loadOpenApiSpec();
  const out: OpenApiEndpointRecord[] = [];
  for (const [p, methods] of Object.entries<Record<string, any>>(spec.paths || {})) {
    for (const [method, op] of Object.entries<Record<string, any>>(methods)) {
      out.push({
        operationId: op.operationId || `${method}_${p}`,
        method: method.toUpperCase(),
        path: p,
        summary: op.summary || '',
        description: op.description || '',
        tags: Array.isArray(op.tags) ? op.tags : [],
        parameters: Array.isArray(op.parameters) ? op.parameters : [],
        requestBody: op.requestBody,
        responses: op.responses,
        security: op.security,
      });
    }
  }
  return out;
}

export function searchEndpoints(query: string, tag?: string): OpenApiEndpointRecord[] {
  const q = query.trim().toLowerCase();
  const t = tag?.trim().toLowerCase();
  return listEndpoints().filter((ep) => {
    if (t && !ep.tags.some((et) => et.toLowerCase().includes(t))) return false;
    if (!q) return true;
    const hay = `${ep.operationId} ${ep.method} ${ep.path} ${ep.summary} ${ep.description} ${ep.tags.join(' ')}`.toLowerCase();
    return q.split(/\s+/).every((token) => hay.includes(token));
  });
}

export function findEndpoint(identifier: string): OpenApiEndpointRecord | undefined {
  const needle = identifier.trim().toLowerCase();
  const all = listEndpoints();
  return (
    all.find((ep) => ep.operationId.toLowerCase() === needle) ||
    all.find((ep) => ep.path.toLowerCase() === needle) ||
    all.find((ep) => `${ep.method} ${ep.path}`.toLowerCase() === needle) ||
    all.find((ep) => ep.path.toLowerCase().includes(needle) || ep.operationId.toLowerCase().includes(needle))
  );
}

export function generateWebhookVerifierSnippet(framework: 'express' | 'nextjs' | 'fastapi' | 'laravel'): string {
  switch (framework) {
    case 'nextjs':
      return `// app/api/webhooks/ufriends/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { verifyAndParseWebhook } from '@ufriends/sdk';

export async function POST(req: NextRequest) {
  const rawBody = await req.text(); // MUST read raw unparsed body
  const signature = req.headers.get('x-ufriends-signature');

  try {
    const event = verifyAndParseWebhook(rawBody, signature, process.env.UFRIENDS_WEBHOOK_SECRET);
    // Process event.event (e.g., 'transaction.success', 'identity.nin.success') idempotently
    return NextResponse.json({ received: true, event: event.event });
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }
}`;
    case 'fastapi':
      return `# webhooks.py (FastAPI + ufriends Python SDK)
import os
from fastapi import APIRouter, HTTPException, Request
from ufriends import verify_and_parse_webhook

router = APIRouter()

@router.post("/webhooks/ufriends")
async def handle_ufriends_webhook(request: Request):
    raw_body = await request.body()
    signature = request.headers.get("X-Ufriends-Signature", "")
    try:
        event = verify_and_parse_webhook(raw_body, signature, os.environ["UFRIENDS_WEBHOOK_SECRET"])
    except ValueError:
        raise HTTPException(status_code=401, detail="Invalid signature")
    # Handle event["event"] idempotently
    return {"received": True, "event": event.get("event")}`;
    case 'laravel':
      return `<?php
// app/Http/Controllers/UfriendsWebhookController.php
namespace App\\Http\\Controllers;

use Illuminate\\Http\\Request;
use Ufriends\\Sdk\\Webhook;

class UfriendsWebhookController extends Controller
{
    public function handle(Request $request)
    {
        $rawBody = $request->getContent();
        $signature = $request->header('X-Ufriends-Signature');

        if (!Webhook::verifySignature($rawBody, $signature, config('ufriends.webhook_secret'))) {
            return response()->json(['error' => 'Invalid signature'], 401);
        }

        $event = json_decode($rawBody, true);
        // Dispatch queued job for $event['event'] idempotently
        return response()->json(['received' => true]);
    }
}`;
    case 'express':
    default:
      return `// Express webhook route (mount express.raw BEFORE express.json)
import express from 'express';
import { verifyAndParseWebhook } from '@ufriends/sdk';

const app = express();

app.post('/webhooks/ufriends', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.header('X-Ufriends-Signature');
  try {
    const event = verifyAndParseWebhook(req.body, signature, process.env.UFRIENDS_WEBHOOK_SECRET);
    // Process event.event idempotently
    res.json({ received: true, event: event.event });
  } catch {
    res.status(401).json({ error: 'Invalid signature' });
  }
});`;
  }
}
