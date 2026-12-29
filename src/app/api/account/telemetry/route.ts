import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";
import type { OAuthAuthorization, Telemetry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TokenRow {
  id: string;
  client_id: string;
  scope: string;
  created_at: string;
  revoked_at: string | null;
}

export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to view account telemetry.");

  try {
    const admin = getAdminClient();
    const [searchCount, apiCount, appCount, tokensResult, appsResult] = await Promise.all([
      admin.from("search_events").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      admin.from("api_events").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      admin.from("oauth_apps").select("id", { count: "exact", head: true }).eq("user_id", user.id),
      admin
        .from("oauth_tokens")
        .select("id, client_id, scope, created_at, revoked_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100),
      admin.from("oauth_apps").select("client_id, app_name").eq("user_id", user.id),
    ]);

    const appNames = new Map<string, string>();
    for (const app of (appsResult.data ?? []) as Array<{ client_id: string; app_name: string }>) {
      appNames.set(app.client_id, app.app_name);
    }

    const tokens = (tokensResult.data ?? []) as TokenRow[];
    const authorizations: OAuthAuthorization[] = tokens.map((token) => ({
      id: token.id,
      client_id: token.client_id,
      app_name: appNames.get(token.client_id) ?? "Unknown app",
      scope: token.scope,
      created_at: token.created_at,
      revoked_at: token.revoked_at,
    }));

    const telemetry: Telemetry = {
      total_searches: searchCount.count ?? 0,
      total_api_calls: apiCount.count ?? 0,
      active_oauth_apps: appCount.count ?? 0,
      connected_authorizations: authorizations.filter((a) => !a.revoked_at).length,
      authorizations,
    };

    return NextResponse.json({ telemetry }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("telemetry failed:", error);
    return jsonError(500, "telemetry_failed", "Could not load account telemetry.");
  }
}
