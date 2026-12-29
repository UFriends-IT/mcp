import crypto from 'node:crypto';

export const DEFAULT_BASE_URL = 'https://www.ufriends.com.ng/api/v1';

export interface McpRuntimeConfig {
  apiKey?: string;
  baseUrl?: string;
  transportMode: 'stdio' | 'http';
  allowLiveWrites?: boolean;
}

export class UfriendsMcpApiError extends Error {
  public readonly statusCode: number;
  public readonly payload: unknown;

  constructor(message: string, statusCode: number, payload?: unknown) {
    super(message);
    this.name = 'UfriendsMcpApiError';
    this.statusCode = statusCode;
    this.payload = payload;
  }
}

export function isSandboxKey(apiKey?: string): boolean {
  return Boolean(apiKey && apiKey.trim().startsWith('sk_test_'));
}

export function isScopedLiveKey(apiKey?: string): boolean {
  return Boolean(apiKey && apiKey.trim().startsWith('sk_live_sc_'));
}

export function assertWritePermission(config: McpRuntimeConfig, toolName: string): void {
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      `API key required for ${toolName}. Provide a Sandbox key (sk_test_...) via ` +
      (config.transportMode === 'http'
        ? 'the Authorization: Bearer sk_test_... header.'
        : 'the UFRIENDS_API_KEY environment variable.')
    );
  }

  if (isSandboxKey(key)) return;

  if (config.transportMode === 'http') {
    if (!isScopedLiveKey(key) || !config.allowLiveWrites) {
      throw new Error(
        `Hosted MCP safety lock: "${toolName}" refused live wallet spend. ` +
        `Use a Sandbox key (sk_test_...) for testing, OR pass BOTH a daily-capped Scoped Live Key (sk_live_sc_...) ` +
        `AND the header "X-Ufriends-Allow-Live-Writes: true". Primary uncapped sk_live_ keys are blocked for hosted writes.`
      );
    }
    return;
  }

  if (!config.allowLiveWrites) {
    throw new Error(
      `Stdio MCP safety lock: "${toolName}" refused live wallet spend with a live API key. ` +
      `Use a Sandbox key (sk_test_...) or explicitly set UFRIENDS_ALLOW_LIVE_WRITES=true (preferably with a daily-capped sk_live_sc_ key).`
    );
  }
}

export async function callUfriendsApi(
  config: McpRuntimeConfig,
  method: 'GET' | 'POST',
  endpoint: string,
  options: {
    body?: Record<string, unknown>;
    query?: Record<string, string | number | undefined>;
    requireAuth?: boolean;
    attachIdempotencyKey?: boolean;
  } = {}
): Promise<unknown> {
  const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  let url = `${baseUrl}${cleanEndpoint}`;

  if (options.query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
    }
    const str = qs.toString();
    if (str) url += (url.includes('?') ? '&' : '?') + str;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': '@ufriends/mcp/1.0.0',
  };

  if (options.requireAuth !== false) {
    const key = config.apiKey?.trim();
    if (!key) {
      throw new Error(
        'Ufriends API key required for this tool. Pass sk_test_... (Sandbox) or sk_live_sc_... (Scoped Read-Only/Capped Live Key).'
      );
    }
    headers.Authorization = `Bearer ${key}`;
  }

  let bodyStr: string | undefined;
  if (method === 'POST') {
    const payload = { ...(options.body || {}) };
    if (options.attachIdempotencyKey && !payload.idempotencyKey) {
      payload.idempotencyKey = crypto.randomUUID();
    }
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(payload);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === 'object' && ('message' in parsed || 'error' in parsed)
          ? String((parsed as any).message || (parsed as any).error)
          : `HTTP ${res.status}`);
      throw new UfriendsMcpApiError(msg, res.status, parsed);
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}
