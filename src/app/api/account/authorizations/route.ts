import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to revoke access.");

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return jsonError(400, "missing_id", "Add the authorization id with ?id=...");

  try {
    const admin = getAdminClient();
    const { data: token } = await admin
      .from("oauth_tokens")
      .select("id, client_id, user_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<{ id: string; client_id: string; user_id: string }>();
    if (!token) return jsonError(404, "not_found", "Authorization not found.");

    const now = new Date().toISOString();
    const { error } = await admin
      .from("oauth_tokens")
      .update({ revoked_at: now })
      .eq("user_id", user.id)
      .eq("client_id", token.client_id)
      .is("revoked_at", null);
    if (error) throw error;

    return NextResponse.json(
      { revoked: true, client_id: token.client_id },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("revoke authorization failed:", error);
    return jsonError(500, "revoke_failed", "Could not revoke access.");
  }
}
