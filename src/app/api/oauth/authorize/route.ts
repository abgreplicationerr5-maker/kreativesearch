import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { getUserFromToken } from "@/lib/auth";
import { randomHex } from "@/lib/crypto";
import { jsonError } from "@/lib/http";
import { OAUTH_SCOPES } from "@/lib/oauth";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: {
    access_token?: string;
    client_id?: string;
    redirect_uri?: string;
    state?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object.");
  }

  let user: User | null = null;
  if (typeof body.access_token === "string" && body.access_token) {
    user = await getUserFromToken(body.access_token);
  }
  if (!user) return jsonError(401, "unauthorized", "Log in to KreativeSearch to authorize this app.");

  const clientId = (body.client_id ?? "").trim();
  const redirectUri = (body.redirect_uri ?? "").trim();
  if (!clientId || !redirectUri) {
    return jsonError(400, "invalid_request", "client_id and redirect_uri are required.");
  }

  try {
    const admin = getAdminClient();
    const { data: app } = await admin
      .from("oauth_apps")
      .select("id, client_id, redirect_uris")
      .eq("client_id", clientId)
      .maybeSingle<{ id: string; client_id: string; redirect_uris: string[] }>();
    if (!app) return jsonError(400, "invalid_client", "Unknown client_id.");

    const allowed = Array.isArray(app.redirect_uris) ? app.redirect_uris : [];
    const normalized = redirectUri.replace(/\/$/, "");
    if (!allowed.includes(redirectUri) && !allowed.includes(normalized)) {
      return jsonError(400, "invalid_redirect_uri", "This redirect_uri is not registered for the app.");
    }

    const code = `ks_code_${randomHex(24)}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const { error } = await admin.from("oauth_codes").insert({
      code,
      client_id: app.client_id,
      user_id: user.id,
      redirect_uri: redirectUri,
      scope: OAUTH_SCOPES,
      expires_at: expiresAt,
      used: false,
    });
    if (error) throw error;

    const redirectUrl = new URL(redirectUri);
    redirectUrl.searchParams.set("code", code);
    if (typeof body.state === "string" && body.state) {
      redirectUrl.searchParams.set("state", body.state);
    }

    return NextResponse.json(
      { redirect_url: redirectUrl.toString(), expires_in: 300 },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth authorize failed:", error);
    return jsonError(500, "authorize_failed", "Could not create the authorization code.");
  }
}
