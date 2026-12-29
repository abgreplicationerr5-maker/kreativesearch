import { getAdminClient } from "./supabase/admin";
import type { Suggestion } from "./types";
import { cleanForLike, normalizeQuery } from "./utils";

export async function getSuggestions(prefixRaw: string, limit = 8): Promise<Suggestion[]> {
  const prefix = cleanForLike(normalizeQuery(prefixRaw));
  if (!prefix) return [];
  const admin = getAdminClient();
  const [{ data: cacheRows }, { data: pageRows }] = await Promise.all([
    admin
      .from("search_cache")
      .select("query_normalized")
      .ilike("query_normalized", `${prefix}%`)
      .order("hit_count", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(6),
    admin
      .from("indexed_pages")
      .select("title, url, domain")
      .or(`title.ilike.%${prefix}%,domain.ilike.%${prefix}%`)
      .limit(6),
  ]);

  const suggestions: Suggestion[] = [];
  const seen = new Set<string>();

  for (const row of (cacheRows ?? []) as Array<{ query_normalized: string }>) {
    const text = row.query_normalized;
    if (text && !seen.has(text)) {
      seen.add(text);
      suggestions.push({ text, type: "query" });
    }
  }
  for (const row of (pageRows ?? []) as Array<{ title: string; url: string; domain: string }>) {
    const text = (row.title ?? "").trim();
    const key = text.toLowerCase();
    if (text && !seen.has(key)) {
      seen.add(key);
      suggestions.push({ text, type: "page", url: row.url, domain: row.domain });
    }
  }
  return suggestions.slice(0, limit);
}
