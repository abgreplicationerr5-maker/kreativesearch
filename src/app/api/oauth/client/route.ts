import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public lookup used by the /oauth/authorize consent screen to show the app name.
export async function GET(req: NextRequest) {
  const clientId = (req.nextUrl.searchParams.get("client_id") ?? "").trim();
  if (!clientId) return jsonError(400, "missing_client_id", "Add ?client_id=...");

  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("oauth_apps")
      .select("app_name, client_id, redirect_uris")
      .eq("client_id", clientId)
      .maybeSingle<{ app_name: string; client_id: string; redirect_uris: string[] }>();
    if (error) throw error;
    if (!data) return jsonError(404, "invalid_client", "No OAuth application matches this client_id.");
    return NextResponse.json(
      {
        app_name: data.app_name,
        client_id: data.client_id,
        redirect_uris: Array.isArray(data.redirect_uris) ? data.redirect_uris : [],
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth client lookup failed:", error);
    return jsonError(500, "lookup_failed", "Could not load the application.");
  }
}
