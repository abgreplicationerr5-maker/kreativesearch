import { NextRequest, NextResponse } from "next/server";
import { apiJson, authenticateApiKey, logApiEvent } from "@/lib/apiAuth";
import { getSuggestions } from "@/lib/suggest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateApiKey(req, "suggest");
  if (!auth.ok) return auth.response;
  const ctx = auth.ctx;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) {
    await logApiEvent(ctx, "/api/v1/suggest", 400);
    return apiJson(
      ctx,
      { error: { code: "missing_query", message: "Add a prefix with ?q=<prefix>." } },
      400
    );
  }

  const started = performance.now();
  try {
    const suggestions = await getSuggestions(q, 8);
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    await logApiEvent(ctx, "/api/v1/suggest", 200);
    return apiJson(ctx, {
      query: q,
      latency_ms: latencyMs,
      remaining_quota: ctx.quota.remaining,
      suggestions,
    });
  } catch (error) {
    console.error("/api/v1/suggest failed:", error);
    await logApiEvent(ctx, "/api/v1/suggest", 500);
    return apiJson(
      ctx,
      { error: { code: "suggest_failed", message: "Suggestions are not available right now." } },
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
