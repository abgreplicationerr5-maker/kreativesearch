import { NextRequest, NextResponse } from "next/server";
import { displayNameOf } from "@/lib/auth";
import { verifyAccessToken } from "@/lib/oauth";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

function unauthorized(description: string) {
  return NextResponse.json(
    { error: "invalid_token", error_description: description },
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        "WWW-Authenticate": 'Bearer error="invalid_token"',
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(req: NextRequest) {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() ?? "";
  if (!token) return unauthorized("Send the access token as: Authorization: Bearer <access_token>");

  const claims = await verifyAccessToken(token);
  if (!claims) return unauthorized("The access token is invalid or expired.");

  try {
    const admin = getAdminClient();
    const { data: stored } = await admin
      .from("oauth_tokens")
      .select("id, revoked_at")
      .eq("token_id", claims.jti)
      .maybeSingle<{ id: string; revoked_at: string | null }>();
    if (!stored || stored.revoked_at) {
      return unauthorized("This access token has been revoked.");
    }

    const { data: userData } = await admin.auth.admin.getUserById(claims.sub);
    if (!userData.user) return unauthorized("The user no longer exists.");

    return NextResponse.json(
      {
        sub: userData.user.id,
        email: userData.user.email ?? claims.email,
        name: displayNameOf(userData.user),
        provider: "KreativeSearch",
      },
      { headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth userinfo failed:", error);
    return NextResponse.json(
      { error: "server_error", error_description: "Could not load user info." },
      { status: 500, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}
