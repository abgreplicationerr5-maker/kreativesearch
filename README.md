# KreativeSearch

KreativeSearch is a cache-first web search engine, a developer search API, and an OAuth 2.0 identity provider ("Log In with KreativeSearch" / "Sign Up with KreativeSearch"). It is built with Next.js App Router, TypeScript, Tailwind CSS, Framer Motion, and Supabase.

## Pages

- `/` — Search with cache-first pipeline (search_cache → PostgreSQL full-text index → live Exa), autocomplete, telemetry badge, `/` shortcut.
- `/settings` — SafeSearch, results per page, new-tab behavior, region, cache mode, clear local search history. Saved to localStorage and Supabase `user_settings`.
- `/account` — Supabase Auth (sign up, log in, log out, display name, password update) and live telemetry with OAuth authorization revocation.
- `/api-portal` — API key management, quotas, three public endpoints, and an interactive playground + code generator.
- `/oauth-studio` — OAuth app registration, button customizer, live preview popup, and embed code generator.
- `/oauth/authorize` — Consent screen for external apps (login + signup).
- `/oauth/callback` — Built-in test callback that completes code → token → userinfo.

## API

All endpoints require `Authorization: Bearer ks_live_<32 hex>`.

| Endpoint | Scope | Notes |
| --- | --- | --- |
| `GET /api/v1/search?q=<query>&limit=<1-10>` | `search` | Returns `{ query, cache_status, latency_ms, remaining_quota, results }` |
| `GET /api/v1/suggest?q=<prefix>` | `suggest` | Suggestions from `search_cache` and `indexed_pages` |
| `POST /api/v1/extract` | `extract` | Body `{ "url": "https://..." }`; cache in `indexed_pages`, then Firecrawl markdown scrape |

Limits: 15 requests/minute burst per key (`X-RateLimit-*` headers) and 250 requests/day per key (`X-Quota-*` headers). Daily counters reset at 00:00 UTC.

## OAuth 2.0

- Authorize: `GET /oauth/authorize?client_id=...&redirect_uri=...&mode=login|signup&state=...`
- Token: `POST /api/oauth/token` with `grant_type=authorization_code`, `code`, `client_id`, `client_secret`, `redirect_uri`. Returns a signed JWT `access_token` (1 hour).
- UserInfo: `GET /api/oauth/userinfo` with `Authorization: Bearer <access_token>`. Returns `{ sub, email, name, provider: "KreativeSearch" }`.

## Environment variables

See `.env.example`:

```
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
EXA_API_KEY
FIRECRAWL_API_KEY
OAUTH_JWT_SECRET
```

## Setup

1. Apply `supabase/migrations/0001_init.sql` to your Supabase project (tables: `search_cache`, `indexed_pages`, `user_settings`, `api_keys`, `oauth_apps`, `oauth_codes`, plus telemetry tables and SQL functions).
2. Copy `.env.example` to `.env.local` and fill the values.
3. `npm install`
4. `npm run seed` — fetches real Exa results for 15 broad queries into `indexed_pages`.
5. `npm run dev` or `npm run build && npm start`.

## Search pipeline

1. Normalize the query (`trim().toLowerCase()`). Return an unexpired `search_cache` entry with `X-Cache: HIT`.
2. Run `search_indexed_pages` (PostgreSQL full-text search, GIN index). With 5 or more matches, cache and return `X-Cache: DB-INDEX`.
3. Otherwise call Exa (standard search, max 10 results, lightweight highlights), upsert into `indexed_pages`, cache in `search_cache`, and return `X-Cache: LIVE-EXA`.
