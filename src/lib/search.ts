import type { SupabaseClient } from "@supabase/supabase-js";
import { isExaConfigured, searchExa } from "./exa";
import { getAdminClient } from "./supabase/admin";
import type { CacheStatus, Region, SearchResultItem } from "./types";
import { clampInt, isAdultText, normalizeQuery } from "./utils";

export interface SearchOptions {
  query: string;
  limit?: number;
  safeSearch?: boolean;
  bypassCache?: boolean;
  region?: Region;
  userId?: string | null;
}

export interface SearchOutcome {
  query: string;
  normalizedQuery: string;
  cacheStatus: CacheStatus;
  latencyMs: number;
  results: SearchResultItem[];
  total: number;
}

interface CacheRow {
  id: string;
  results: SearchResultItem[] | null;
}

interface IndexRow {
  id: string;
  url: string;
  title: string;
  domain: string;
  snippet: string;
  published_date: string | null;
  rank: number;
  total_matches: number;
}

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function filterResults(items: SearchResultItem[], safeSearch: boolean, limit: number): SearchResultItem[] {
  const seen = new Set<string>();
  const output: SearchResultItem[] = [];
  for (const item of items) {
    if (!item || !item.url) continue;
    if (seen.has(item.url)) continue;
    if (safeSearch && isAdultText(item.url, item.title, item.snippet)) continue;
    seen.add(item.url);
    output.push(item);
    if (output.length >= limit) break;
  }
  return output;
}

async function saveCache(
  admin: SupabaseClient,
  normalizedQuery: string,
  results: SearchResultItem[],
  source: string
): Promise<void> {
  if (results.length === 0) return;
  try {
    await admin.from("search_cache").upsert(
      {
        query_normalized: normalizedQuery,
        results,
        source,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
      },
      { onConflict: "query_normalized" }
    );
  } catch (error) {
    console.error("search_cache upsert failed:", error);
  }
}

async function upsertIndexedPages(admin: SupabaseClient, items: SearchResultItem[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const rows = items.map((item) => ({
      url: item.url,
      title: item.title,
      domain: item.domain,
      snippet: item.snippet,
      published_date: item.published_date,
    }));
    await admin.from("indexed_pages").upsert(rows, { onConflict: "url" });
  } catch (error) {
    console.error("indexed_pages upsert failed:", error);
  }
}

export async function runSearch(options: SearchOptions): Promise<SearchOutcome> {
  const started = performance.now();
  const admin = getAdminClient();
  const query = options.query.trim();
  const normalizedQuery = normalizeQuery(query);
  const limit = clampInt(options.limit, 1, 30, 10);
  const safeSearch = options.safeSearch !== false;
  const bypassCache = options.bypassCache === true;
  const region: Region = options.region ?? "global";

  const finalize = async (cacheStatus: CacheStatus, items: SearchResultItem[]): Promise<SearchOutcome> => {
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const results = filterResults(items, safeSearch, limit);
    try {
      await admin.from("search_events").insert({
        user_id: options.userId ?? null,
        query_normalized: normalizedQuery,
        cache_status: cacheStatus,
        latency_ms: latencyMs,
      });
    } catch (error) {
      console.error("search_events insert failed:", error);
    }
    return { query, normalizedQuery, cacheStatus, latencyMs, results, total: results.length };
  };

  // 1. Cache lookup (skipped when the user asks for a fresh web search)
  if (!bypassCache) {
    try {
      const { data: cached } = await admin
        .from("search_cache")
        .select("id, results")
        .eq("query_normalized", normalizedQuery)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle<CacheRow>();
      if (cached) {
        const items = Array.isArray(cached.results) ? cached.results : [];
        if (items.length > 0) {
          await admin.rpc("increment_search_cache_hit", { p_id: cached.id });
          return finalize("HIT", items);
        }
      }
    } catch (error) {
      console.error("search_cache lookup failed:", error);
    }
  }

  // 2. PostgreSQL full-text search over indexed_pages
  let dbItems: SearchResultItem[] = [];
  let totalMatches = 0;
  try {
    const { data, error } = await admin.rpc("search_indexed_pages", {
      search_query: normalizedQuery,
      max_results: Math.max(limit, 20),
      safe_filter: safeSearch,
    });
    if (error) {
      console.error("search_indexed_pages failed:", error.message);
    } else if (Array.isArray(data)) {
      const rows = data as IndexRow[];
      totalMatches = rows.length > 0 ? Number(rows[0].total_matches ?? rows.length) : 0;
      dbItems = rows.map((row) => ({
        title: row.title || row.domain,
        url: row.url,
        domain: row.domain,
        snippet: row.snippet,
        published_date: row.published_date,
        source: "db-index" as const,
        score: row.rank,
      }));
    }
  } catch (error) {
    console.error("DB index search error:", error);
  }

  if (!bypassCache && totalMatches >= 5) {
    await saveCache(admin, normalizedQuery, dbItems, "db-index");
    return finalize("DB-INDEX", dbItems);
  }

  // 3. Live web search via Exa (only when local matches are below 5 or cache is bypassed)
  if (isExaConfigured()) {
    let exaItems: SearchResultItem[] = [];
    try {
      exaItems = await searchExa(query, 10, region, safeSearch);
    } catch (error) {
      console.error("Exa search failed:", error instanceof Error ? error.message : error);
    }
    if (exaItems.length > 0) {
      await upsertIndexedPages(admin, exaItems);
      const merged: SearchResultItem[] = [];
      const seen = new Set<string>();
      for (const item of [...exaItems, ...dbItems]) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        merged.push(item);
      }
      await saveCache(admin, normalizedQuery, merged, "exa");
      return finalize("LIVE-EXA", merged);
    }
  }

  if (dbItems.length > 0) {
    if (!bypassCache) await saveCache(admin, normalizedQuery, dbItems, "db-index");
    return finalize("DB-INDEX", dbItems);
  }

  return finalize("LIVE-EXA", []);
}
