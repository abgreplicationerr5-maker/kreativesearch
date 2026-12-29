import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserFromRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { getAdminClient } from "@/lib/supabase/admin";
import type { UserSettings } from "@/lib/types";
import { DEFAULT_SETTINGS, sanitizeSettings } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SettingsRow extends UserSettings {
  user_id: string;
  updated_at: string;
}

function toSettings(row: Partial<SettingsRow> | null): UserSettings | null {
  if (!row) return null;
  return sanitizeSettings(row as Record<string, unknown>, DEFAULT_SETTINGS);
}

async function loadSettings(admin: SupabaseClient, userId: string): Promise<SettingsRow | null> {
  const { data } = await admin
    .from("user_settings")
    .select("user_id, safe_search, results_per_page, open_in_new_tab, region, cache_preference, updated_at")
    .eq("user_id", userId)
    .maybeSingle<SettingsRow>();
  return data ?? null;
}

export async function GET(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to load your synced settings.");
  try {
    const admin = getAdminClient();
    const row = await loadSettings(admin, user.id);
    return NextResponse.json(
      { settings: toSettings(row) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("settings GET failed:", error);
    return jsonError(500, "settings_load_failed", "Could not load settings.");
  }
}

export async function PUT(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user) return jsonError(401, "unauthorized", "Sign in to save settings.");
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "invalid_json", "Send a JSON object with your settings.");
  }

  const input = (body.settings ?? body) as Record<string, unknown>;
  const settings = sanitizeSettings(input, DEFAULT_SETTINGS);

  try {
    const admin = getAdminClient();
    const { data, error } = await admin
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          ...settings,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      )
      .select("user_id, safe_search, results_per_page, open_in_new_tab, region, cache_preference, updated_at")
      .single<SettingsRow>();
    if (error) throw error;
    return NextResponse.json({ settings: toSettings(data) });
  } catch (error) {
    console.error("settings PUT failed:", error);
    return jsonError(500, "settings_save_failed", "Could not save settings.");
  }
}
