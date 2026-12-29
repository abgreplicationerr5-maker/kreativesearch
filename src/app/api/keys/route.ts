import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { randomHex, sha256Hex } from "@/lib/crypto";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";
import type { ApiKeyPublic, ApiScope } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALL_SCOPES: ApiScope[] = ["search", "suggest", "extract"];
const PUBLIC_COLUMNS =
  "id, label, key_prefix, scopes, requests_today, daily_limit, last_reset_at, is_active, created_at";

export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to manage API keys.");
  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("api_keys")
      .select(PUBLIC_COLUMNS)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json(
      { keys: (data ?? []) as ApiKeyPublic[] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("keys GET failed:", error);
    return jsonError(500, "keys_load_failed", "Could not load API keys.");
  }
}

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to create API keys.");

  let body: { label?: string; scopes?: unknown };
  try {
    body = (await req.json()) as { label?: string; scopes?: unknown };
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object.");
  }

  const label = (body.label ?? "").trim().slice(0, 60) || "Default key";
  const requested = Array.isArray(body.scopes)
    ? body.scopes.filter((s): s is string => typeof s === "string")
    : ALL_SCOPES;
  const scopes = ALL_SCOPES.filter((scope) => requested.includes(scope));
  if (scopes.length === 0) {
    return jsonError(400, "invalid_scopes", "Choose at least one scope: search, suggest, or extract.");
  }

  try {
    const admin = getAdminClient();
    const { count } = await admin
      .from("api_keys")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if ((count ?? 0) >= 25) {
      return jsonError(400, "key_limit_reached", "You can keep up to 25 API keys. Delete one first.");
    }

    const rawKey = `ks_live_${randomHex(16)}`;
    const keyHash = sha256Hex(rawKey);
    const keyPrefix = rawKey.slice(0, 16);

    const { data, error } = await admin
      .from("api_keys")
      .insert({
        user_id: user.id,
        key_hash: keyHash,
        key_prefix: keyPrefix,
        label,
        scopes,
      })
      .select(PUBLIC_COLUMNS)
      .single<ApiKeyPublic>();
    if (error) throw error;

    return NextResponse.json(
      { key: rawKey, api_key: data },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("keys POST failed:", error);
    return jsonError(500, "key_create_failed", "Could not create the API key.");
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to manage API keys.");

  let body: { id?: string; is_active?: boolean };
  try {
    body = (await req.json()) as { id?: string; is_active?: boolean };
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object.");
  }
  if (!body.id || typeof body.is_active !== "boolean") {
    return jsonError(400, "invalid_request", "Send { id, is_active }.");
  }

  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("api_keys")
      .update({ is_active: body.is_active })
      .eq("id", body.id)
      .eq("user_id", user.id)
      .select(PUBLIC_COLUMNS)
      .maybeSingle<ApiKeyPublic>();
    if (error) throw error;
    if (!data) return jsonError(404, "not_found", "API key not found.");
    return NextResponse.json({ api_key: data });
  } catch (error) {
    console.error("keys PATCH failed:", error);
    return jsonError(500, "key_update_failed", "Could not update the API key.");
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to manage API keys.");

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return jsonError(400, "missing_id", "Add the key id with ?id=...");

  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("api_keys")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) return jsonError(404, "not_found", "API key not found.");
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("keys DELETE failed:", error);
    return jsonError(500, "key_delete_failed", "Could not delete the API key.");
  }
}
