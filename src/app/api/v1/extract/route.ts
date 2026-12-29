import { NextRequest, NextResponse } from "next/server";
import { apiJson, authenticateApiKey, logApiEvent } from "@/lib/apiAuth";
import { extractPage } from "@/lib/firecrawl";
import { getAdminClient } from "@/lib/supabase/admin";
import { domainFromUrl, isValidHttpUrl, stripMarkdown, truncate } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ExtractedRow {
  url: string;
  title: string;
  markdown: string | null;
  extracted_at: string | null;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateApiKey(req, "extract");
  if (!auth.ok) return auth.response;
  const ctx = auth.ctx;

  let body: { url?: string };
  try {
    body = (await req.json()) as { url?: string };
  } catch {
    await logApiEvent(ctx, "/api/v1/extract", 400);
    return apiJson(
      ctx,
      { error: { code: "invalid_json", message: "Send a JSON body: { \"url\": \"https://...\" }." } },
      400
    );
  }

  const url = (body.url ?? "").trim();
  if (!url || !isValidHttpUrl(url)) {
    await logApiEvent(ctx, "/api/v1/extract", 400);
    return apiJson(
      ctx,
      { error: { code: "invalid_url", message: "Provide a valid http(s) URL in the url field." } },
      400
    );
  }

  const started = performance.now();
  const admin = getAdminClient();

  try {
    const { data: cached } = await admin
      .from("indexed_pages")
      .select("url, title, markdown, extracted_at")
      .eq("url", url)
      .not("markdown", "is", null)
      .maybeSingle<ExtractedRow>();

    if (cached && cached.markdown) {
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      await logApiEvent(ctx, "/api/v1/extract", 200);
      return apiJson(ctx, {
        url: cached.url,
        title: cached.title,
        markdown: cached.markdown,
        summary: truncate(stripMarkdown(cached.markdown), 400),
        cached: true,
        source: "cache",
        latency_ms: latencyMs,
        remaining_quota: ctx.quota.remaining,
      });
    }

    const extracted = await extractPage(url);
    const summary = truncate(stripMarkdown(extracted.markdown), 400);

    try {
      await admin.from("indexed_pages").upsert(
        {
          url,
          title: extracted.title,
          domain: domainFromUrl(url),
          snippet: truncate(stripMarkdown(extracted.markdown), 300),
          markdown: extracted.markdown,
          extracted_at: new Date().toISOString(),
        },
        { onConflict: "url" }
      );
    } catch (cacheError) {
      console.error("extract cache upsert failed:", cacheError);
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    await logApiEvent(ctx, "/api/v1/extract", 200);
    return apiJson(ctx, {
      url,
      title: extracted.title,
      markdown: extracted.markdown,
      summary,
      cached: false,
      source: extracted.source,
      latency_ms: latencyMs,
      remaining_quota: ctx.quota.remaining,
    });
  } catch (error) {
    console.error("/api/v1/extract failed:", error);
    await logApiEvent(ctx, "/api/v1/extract", 502);
    return apiJson(
      ctx,
      {
        error: {
          code: "extract_failed",
          message: error instanceof Error ? error.message : "Could not extract this page.",
        },
      },
      502
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}
