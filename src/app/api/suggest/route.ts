import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { getSuggestions } from "@/lib/suggest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json({ suggestions: [] }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const suggestions = await getSuggestions(q, 8);
    return NextResponse.json({ suggestions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("suggest failed:", error);
    return jsonError(500, "suggest_failed", "Suggestions are not available right now.");
  }
}
