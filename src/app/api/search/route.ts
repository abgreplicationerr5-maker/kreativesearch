import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { runSearch } from "@/lib/search";
import { clampInt, isRegion, normalizeQuery } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (!q) return jsonError(400, "missing_query", "Add a search query with ?q=...");
  if (normalizeQuery(q).length > 300) {
    return jsonError(400, "query_too_long", "Keep the query under 300 characters.");
  }

  const limit = clampInt(sp.get("limit"), 1, 30, 10);
  const safeSearch = sp.get("safe") !== "0";
  const bypassCache = sp.get("bypass") === "1";
  const regionParam = sp.get("region");
  const region = isRegion(regionParam) ? regionParam : "global";

  const user = await getUserFromRequest(req);

  try {
    const outcome = await runSearch({
      query: q,
      limit,
      safeSearch,
      bypassCache,
      region,
      userId: user?.id ?? null,
    });
    return NextResponse.json(
      {
        query: outcome.query,
        cache_status: outcome.cacheStatus,
        latency_ms: outcome.latencyMs,
        results: outcome.results,
        total: outcome.total,
      },
      {
        headers: {
          "X-Cache": outcome.cacheStatus,
          "X-Latency-Ms": String(outcome.latencyMs),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("search failed:", error);
    return jsonError(500, "search_failed", "The search could not be completed. Please try again.");
  }
}
