import type { User } from "@supabase/supabase-js";
import { getAdminClient, isSupabaseConfigured } from "./supabase/admin";

export async function getUserFromToken(token: string): Promise<User | null> {
  if (!token || !isSupabaseConfigured()) return null;
  try {
    const admin = getAdminClient();
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function getUserFromRequest(req: Request): Promise<User | null> {
  const header = req.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  return getUserFromToken(header.slice(7).trim());
}

export function displayNameOf(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = meta.full_name ?? meta.name;
  if (typeof name === "string" && name.trim()) return name.trim();
  return user.email?.split("@")[0] ?? "KreativeSearch user";
}
