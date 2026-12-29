import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { randomHex, sha256Hex } from "@/lib/crypto";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";
import type { OAuthAppPublic } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLIC_COLUMNS = "id, app_name, client_id, redirect_uris, created_at";

function normalizeRedirectUri(value: string): string | null {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const host = parsed.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1";
    if (parsed.protocol === "http:" && !isLocal) return null;
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to manage OAuth apps.");
  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("oauth_apps")
      .select(PUBLIC_COLUMNS)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json(
      { apps: (data ?? []) as OAuthAppPublic[] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth apps GET failed:", error);
    return jsonError(500, "apps_load_failed", "Could not load OAuth apps.");
  }
}

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to register an OAuth app.");

  let body: { app_name?: string; redirect_uris?: unknown; redirect_uri?: string };
  try {
    body = (await req.json()) as { app_name?: string; redirect_uris?: unknown; redirect_uri?: string };
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object.");
  }

  const appName = (body.app_name ?? "").trim().slice(0, 80);
  if (appName.length < 2) {
    return jsonError(400, "invalid_app_name", "Enter an app name with at least 2 characters.");
  }

  let rawUris: string[] = [];
  if (Array.isArray(body.redirect_uris)) {
    rawUris = body.redirect_uris.filter((u): u is string => typeof u === "string");
  } else if (typeof body.redirect_uri === "string") {
    rawUris = [body.redirect_uri];
  }

  const redirectUris: string[] = [];
  for (const raw of rawUris) {
    const normalized = normalizeRedirectUri(raw);
    if (!normalized) {
      return jsonError(
        400,
        "invalid_redirect_uri",
        "Redirect URIs must be https:// URLs (http:// is allowed only for localhost)."
      );
    }
    if (!redirectUris.includes(normalized)) redirectUris.push(normalized);
  }
  if (redirectUris.length === 0) {
    return jsonError(400, "missing_redirect_uri", "Add at least one redirect URI.");
  }
  if (redirectUris.length > 10) {
    return jsonError(400, "too_many_redirect_uris", "Keep at most 10 redirect URIs.");
  }

  try {
    const admin = getAdminClient();
    const clientId = `ks_client_${randomHex(12)}`;
    const clientSecret = `ks_secret_${randomHex(24)}`;
    const { data, error } = await admin
      .from("oauth_apps")
      .insert({
        user_id: user.id,
        app_name: appName,
        client_id: clientId,
        client_secret_hash: sha256Hex(clientSecret),
        redirect_uris: redirectUris,
      })
      .select(PUBLIC_COLUMNS)
      .single<OAuthAppPublic>();
    if (error) throw error;

    return NextResponse.json(
      { app: data, client_secret: clientSecret },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("oauth apps POST failed:", error);
    return jsonError(500, "app_create_failed", "Could not register the OAuth app.");
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to manage OAuth apps.");

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return jsonError(400, "missing_id", "Add the app id with ?id=...");

  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("oauth_apps")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) return jsonError(404, "not_found", "OAuth app not found.");
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("oauth apps DELETE failed:", error);
    return jsonError(500, "app_delete_failed", "Could not delete the OAuth app.");
  }
}
