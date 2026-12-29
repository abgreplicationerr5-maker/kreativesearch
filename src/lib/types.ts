export type Region = "global" | "uk" | "us" | "eu";
export type CachePreference = "cache_first" | "bypass";
export type ApiScope = "search" | "suggest" | "extract";

export interface UserSettings {
  safe_search: boolean;
  results_per_page: number;
  open_in_new_tab: boolean;
  region: Region;
  cache_preference: CachePreference;
}

export interface SearchResultItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  published_date: string | null;
  source: "db-index" | "exa";
  score?: number;
}

export type CacheStatus = "HIT" | "DB-INDEX" | "LIVE-EXA";

export interface SearchApiResponse {
  query: string;
  cache_status: CacheStatus;
  latency_ms: number;
  remaining_quota?: number;
  results: SearchResultItem[];
  total: number;
}

export interface Suggestion {
  text: string;
  type: "query" | "page";
  url?: string;
  domain?: string;
}

export interface ApiKeyPublic {
  id: string;
  label: string;
  key_prefix: string;
  scopes: string[];
  requests_today: number;
  daily_limit: number;
  last_reset_at: string;
  is_active: boolean;
  created_at: string;
}

export interface OAuthAppPublic {
  id: string;
  app_name: string;
  client_id: string;
  redirect_uris: string[];
  created_at: string;
}

export interface OAuthAuthorization {
  id: string;
  client_id: string;
  app_name: string;
  scope: string;
  created_at: string;
  revoked_at: string | null;
}

export interface Telemetry {
  total_searches: number;
  total_api_calls: number;
  active_oauth_apps: number;
  connected_authorizations: number;
  authorizations: OAuthAuthorization[];
}

export interface ExtractResponse {
  url: string;
  title: string;
  markdown: string;
  summary: string;
  cached: boolean;
  source: "cache" | "firecrawl" | "direct";
  latency_ms: number;
  remaining_quota?: number;
  error?: { code: string; message: string };
}
