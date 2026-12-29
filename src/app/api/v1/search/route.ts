import { NextRequest, NextResponse } from "next/server";
import { apiJson, authenticateApiKey, logApiEvent } from "@/lib/apiAuth";
import { runSearch } from "@/lib/search";
import { clampInt } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "search");
  if (!auth.ok) return auth.response;
  const ctx = auth.ctx;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (!q) {
    await logApiEvent(ctx, "/api/v1/search", 400);
    return apiJson(
      ctx,
      { error: { code: "missing_query", message: "Add a search query with ?q=<query>." } },
      400
    );
  }
  if (q.length > 300) {
    await logApiEvent(ctx, "/api/v1/search", 400);
    return apiJson(
      ctx,
      { error: { code: "query_too_long", message: "Keep the query under 300 characters." } },
      400
    );
  }

  const limit = clampInt(sp.get("limit"), 1, 10, 10);
  const bypass = sp.get("bypass") === "1";

  try {
    const outcome = await runSearch({
      query: q,
      limit,
      safeSearch: true,
      bypassCache: bypass,
      region: "global",
      userId: ctx.key.user_id,
    });
    await logApiEvent(ctx, "/api/v1/search", 200);
    return apiJson(ctx, {
      query: q,
      cache_status: outcome.cacheStatus,
      latency_ms: outcome.latencyMs,
      remaining_quota: ctx.quota.remaining,
      results: outcome.results,
    });
  } catch (error) {
    console.error("/api/v1/search failed:", error);
    await logApiEvent(ctx, "/api/v1/search", 500);
    return apiJson(
      ctx,
      { error: { code: "search_failed", message: "The search could not be completed." } },
      500
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}
