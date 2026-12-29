import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256Hex } from "./crypto";
import { BURST_LIMIT, checkBurst, secondsUntilUtcMidnight } from "./rateLimit";
import { getAdminClient } from "./supabase/admin";
import type { ApiScope } from "./types";

export interface ApiKeyRow {
  id: string;
  user_id: string;
  key_prefix: string;
  label: string;
  scopes: string[];
  requests_today: number;
  daily_limit: number;
  last_reset_at: string;
  is_active: boolean;
  created_at: string;
}

export interface ApiAuthContext {
  key: ApiKeyRow;
  rateLimit: { limit: number; remaining: number; reset: number };
  quota: { limit: number; remaining: number; used: number };
  headers: Record<string, string>;
}

export type ApiAuthResult = { ok: true; ctx: ApiAuthContext } | { ok: false; response: NextResponse };

function errorResponse(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
  extra?: Record<string, unknown>
): ApiAuthResult {
  return {
    ok: false,
    response: NextResponse.json(
      { error: { code, message, ...(extra ?? {}) } },
      { status, headers }
    ),
  };
}

export async function authenticateApiKey(req: Request, scope: ApiScope): Promise<ApiAuthResult> {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const rawKey = match?.[1]?.trim() ?? "";
  if (!rawKey || !rawKey.startsWith("ks_live_")) {
    return errorResponse(
      401,
      "missing_api_key",
      "Send your API key in the header: Authorization: Bearer ks_live_...",
      { "WWW-Authenticate": "Bearer" }
    );
  }

  let admin: SupabaseClient;
  try {
    admin = getAdminClient();
  } catch {
    return errorResponse(500, "server_misconfigured", "Supabase is not configured on the server.");
  }

  const keyHash = sha256Hex(rawKey);
  const { data: keyRow, error: keyError } = await admin
    .from("api_keys")
    .select(
      "id, user_id, key_prefix, label, scopes, requests_today, daily_limit, last_reset_at, is_active, created_at"
    )
    .eq("key_hash", keyHash)
    .maybeSingle<ApiKeyRow>();

  if (keyError) {
    return errorResponse(500, "lookup_failed", "Could not verify the API key.");
  }
  if (!keyRow) {
    return errorResponse(401, "invalid_api_key", "This API key does not exist.", {
      "WWW-Authenticate": "Bearer",
    });
  }
  if (!keyRow.is_active) {
    return errorResponse(401, "api_key_revoked", "This API key has been revoked.");
  }
  const scopes = Array.isArray(keyRow.scopes) ? keyRow.scopes : [];
  if (!scopes.includes(scope)) {
    return errorResponse(403, "insufficient_scope", `This API key does not include the "${scope}" scope.`, undefined, {
      required_scope: scope,
      key_scopes: scopes,
    });
  }

  // Burst limiter: 15 requests per minute per key
  const burst = checkBurst(keyRow.id);
  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(BURST_LIMIT),
    "X-RateLimit-Remaining": String(burst.remaining),
    "X-RateLimit-Reset": String(burst.reset),
  };
  if (!burst.allowed) {
    return errorResponse(
      429,
      "rate_limited",
      `Burst limit of ${BURST_LIMIT} requests per minute exceeded. Retry in ${burst.retryAfter} seconds.`,
      { ...rateHeaders, "Retry-After": String(burst.retryAfter) }
    );
  }

  // Daily quota (resets at 00:00 UTC)
  const { data: quotaData, error: quotaError } = await admin.rpc("consume_api_quota", {
    p_api_key_id: keyRow.id,
  });
  const quotaRow = (Array.isArray(quotaData) ? quotaData[0] : quotaData) as
    | { allowed: boolean; requests_today: number; daily_limit: number }
    | null;

  if (quotaError || !quotaRow) {
    return errorResponse(500, "quota_check_failed", "Could not update the daily quota.", rateHeaders);
  }

  const quotaLimit = Number(quotaRow.daily_limit);
  const quotaUsed = Number(quotaRow.requests_today);
  const quota = {
    limit: quotaLimit,
    used: quotaUsed,
    remaining: Math.max(0, quotaLimit - quotaUsed),
  };
  const headers: Record<string, string> = {
    ...rateHeaders,
    "X-Quota-Limit": String(quota.limit),
    "X-Quota-Remaining": String(quota.remaining),
  };

  if (!quotaRow.allowed) {
    return errorResponse(
      429,
      "quota_exceeded",
      `Daily quota of ${quotaLimit} requests reached. It resets at 00:00 UTC.`,
      { ...headers, "Retry-After": String(secondsUntilUtcMidnight()) },
      { remaining_quota: 0 }
    );
  }

  return {
    ok: true,
    ctx: {
      key: keyRow,
      rateLimit: { limit: BURST_LIMIT, remaining: burst.remaining, reset: burst.reset },
      quota,
      headers,
    },
  };
}

export function apiJson(ctx: ApiAuthContext, body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: ctx.headers });
}

export async function logApiEvent(
  ctx: ApiAuthContext,
  endpoint: string,
  statusCode: number
): Promise<void> {
  try {
    await getAdminClient().from("api_events").insert({
      api_key_id: ctx.key.id,
      user_id: ctx.key.user_id,
      endpoint,
      status_code: statusCode,
    });
  } catch (error) {
    console.error("api_events insert failed:", error);
  }
}
