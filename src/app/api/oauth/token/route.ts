import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { displayNameOf } from "@/lib/auth";
import { safeEqual, sha256Hex } from "@/lib/crypto";
import { getAdminClient } from "@/lib/supabase/admin";
import { OAUTH_TOKEN_TTL_SECONDS, signAccessToken } from "@/lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function oauthError(status: number, error: string, description: string) {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

async function readParams(req: NextRequest): Promise<Record<string, string>> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const json = (await req.json()) as Record<string, unknown>;
      const output: Record<string, string> = {};
      for (const [key, value] of Object.entries(json)) {
        if (typeof value === "string") output[key] = value;
      }
      return output;
    } catch {
      return {};
    }
  }
  try {
    const form = await req.formData();
    const output: Record<string, string> = {};
    form.forEach((value, key) => {
      output[key] = String(value);
    });
    return output;
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  const params = await readParams(req);

  // Also accept HTTP Basic client authentication.
  const authHeader = req.headers.get("authorization") ?? "";
  if (authHeader.toLowerCase().startsWith("basic ")) {
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
      const idx = decoded.indexOf(":");
      if (idx > 0) {
        params.client_id = params.client_id || decodeURIComponent(decoded.slice(0, idx));
        params.client_secret = params.client_secret || decodeURIComponent(decoded.slice(idx + 1));
      }
    } catch {
      // ignore malformed basic header
    }
  }

  if (params.grant_type && params.grant_type !== "authorization_code") {
    return oauthError(400, "unsupported_grant_type", "Only grant_type=authorization_code is supported.");
  }

  const code = (params.code ?? "").trim();
  const clientId = (params.client_id ?? "").trim();
  const clientSecret = (params.client_secret ?? "").trim();
  const redirectUri = (params.redirect_uri ?? "").trim();

  if (!code || !clientId || !clientSecret) {
    return oauthError(400, "invalid_request", "code, client_id and client_secret are required.");
  }

  try {
    const admin = getAdminClient();
    const { data: app } = await admin
      .from("oauth_apps")
      .select("id, client_id, client_secret_hash, app_name")
      .eq("client_id", clientId)
      .maybeSingle<{ id: string; client_id: string; client_secret_hash: string }>();

    if (!app || !safeEqual(sha256Hex(clientSecret), app.client_secret_hash)) {
      return oauthError(401, "invalid_client", "client_id or client_secret is incorrect.");
    }

    const { data: codeRow } = await admin
      .from("oauth_codes")
      .select("code, client_id, user_id, redirect_uri, scope, expires_at, used")
      .eq("code", code)
      .maybeSingle<{
        code: string;
        client_id: string;
        user_id: string;
        redirect_uri: string;
        scope: string;
        expires_at: string;
        used: boolean;
      }>();

    if (!codeRow) return oauthError(400, "invalid_grant", "The authorization code is invalid.");
    if (codeRow.used) return oauthError(400, "invalid_grant", "The authorization code was already used.");
    if (codeRow.client_id !== clientId) {
      return oauthError(400, "invalid_grant", "The authorization code was issued to another client.");
    }
    if (new Date(codeRow.expires_at).getTime() <= Date.now()) {
      return oauthError(400, "invalid_grant", "The authorization code has expired.");
    }
    if (redirectUri && redirectUri.replace(/\/$/, "") !== codeRow.redirect_uri.replace(/\/$/, "")) {
      return oauthError(400, "invalid_grant", "redirect_uri does not match the authorization request.");
    }

    // Single-use: consume atomically
    const { data: consumed } = await admin
      .from("oauth_codes")
      .update({ used: true })
      .eq("code", code)
      .eq("used", false)
      .select("code");
    if (!consumed || consumed.length === 0) {
      return oauthError(400, "invalid_grant", "The authorization code was already used.");
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(codeRow.user_id);
    if (userError || !userData.user) {
      return oauthError(400, "invalid_grant", "The user for this authorization no longer exists.");
    }
    const user = userData.user;
    const email = user.email ?? "";
    const name = displayNameOf(user);
    const scope = codeRow.scope || "openid email profile";
    const jti = crypto.randomUUID();
    const issuer = req.nextUrl.origin;

    let accessToken: string;
    try {
      accessToken = await signAccessToken(
        { sub: user.id, email, name, client_id: clientId, scope, jti },
        issuer
      );
    } catch (signError) {
      console.error("JWT signing failed:", signError);
      return oauthError(500, "server_error", "OAuth signing is not configured on the server.");
    }

    const { error: tokenInsertError } = await admin.from("oauth_tokens").insert({
      token_id: jti,
      user_id: user.id,
      client_id: clientId,
      scope,
    });
    if (tokenInsertError) {
      console.error("oauth_tokens insert failed:", tokenInsertError);
      return oauthError(500, "server_error", "Could not store the access token.");
    }

    return NextResponse.json(
      {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: OAUTH_TOKEN_TTL_SECONDS,
        scope,
        provider: "KreativeSearch",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth token failed:", error);
    return oauthError(500, "server_error", "Could not exchange the authorization code.");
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
