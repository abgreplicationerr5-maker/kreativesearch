-- KreativeSearch initial schema
-- 6 core tables + supporting telemetry tables + search/quota functions + RLS

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. search_cache
-- ---------------------------------------------------------------------------
create table if not exists public.search_cache (
  id uuid primary key default gen_random_uuid(),
  query_normalized text not null unique,
  results jsonb not null default '[]'::jsonb,
  source text not null default 'exa',
  hit_count int not null default 1,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create index if not exists search_cache_query_normalized_idx on public.search_cache (query_normalized);
create index if not exists search_cache_expires_at_idx on public.search_cache (expires_at);

-- ---------------------------------------------------------------------------
-- 2. indexed_pages
-- ---------------------------------------------------------------------------
create table if not exists public.indexed_pages (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  title text not null default '',
  domain text not null default '',
  snippet text not null default '',
  published_date text,
  markdown text,
  extracted_at timestamptz,
  created_at timestamptz not null default now(),
  tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(snippet, '')), 'B')
  ) stored
);

create index if not exists indexed_pages_tsv_idx on public.indexed_pages using gin (tsv);
create index if not exists indexed_pages_domain_idx on public.indexed_pages (domain);

-- ---------------------------------------------------------------------------
-- 3. user_settings
-- ---------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  safe_search boolean not null default true,
  results_per_page int not null default 10,
  open_in_new_tab boolean not null default true,
  region text not null default 'global',
  cache_preference text not null default 'cache_first',
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. api_keys
-- ---------------------------------------------------------------------------
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key_hash text not null unique,
  key_prefix text not null,
  label text not null default 'Default key',
  scopes text[] not null default '{search,suggest,extract}',
  requests_today int not null default 0,
  daily_limit int not null default 250,
  last_reset_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists api_keys_user_id_idx on public.api_keys (user_id);

-- ---------------------------------------------------------------------------
-- 5. oauth_apps
-- ---------------------------------------------------------------------------
create table if not exists public.oauth_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_name text not null,
  client_id text not null unique,
  client_secret_hash text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create index if not exists oauth_apps_user_id_idx on public.oauth_apps (user_id);

-- ---------------------------------------------------------------------------
-- 6. oauth_codes
-- ---------------------------------------------------------------------------
create table if not exists public.oauth_codes (
  code text primary key,
  client_id text not null references public.oauth_apps(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  scope text not null default 'openid email profile',
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists oauth_codes_client_id_idx on public.oauth_codes (client_id);

-- ---------------------------------------------------------------------------
-- Supporting tables: telemetry + issued OAuth tokens (for revocation)
-- ---------------------------------------------------------------------------
create table if not exists public.search_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  query_normalized text not null,
  cache_status text not null,
  latency_ms int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists search_events_user_id_idx on public.search_events (user_id);
create index if not exists search_events_created_at_idx on public.search_events (created_at desc);

create table if not exists public.api_events (
  id uuid primary key default gen_random_uuid(),
  api_key_id uuid references public.api_keys(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  endpoint text not null,
  status_code int not null default 200,
  created_at timestamptz not null default now()
);

create index if not exists api_events_user_id_idx on public.api_events (user_id);
create index if not exists api_events_api_key_id_idx on public.api_events (api_key_id);

create table if not exists public.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  token_id text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null references public.oauth_apps(client_id) on delete cascade,
  scope text not null default 'openid email profile',
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists oauth_tokens_user_id_idx on public.oauth_tokens (user_id);
create index if not exists oauth_tokens_client_id_idx on public.oauth_tokens (client_id);

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- PostgreSQL full-text search over indexed_pages
create or replace function public.search_indexed_pages(
  search_query text,
  max_results int default 10,
  safe_filter boolean default true
)
returns table (
  id uuid,
  url text,
  title text,
  domain text,
  snippet text,
  published_date text,
  rank real,
  total_matches int
)
language sql
stable
as $$
  with q as (
    select websearch_to_tsquery('english', coalesce(search_query, '')) as query
  )
  select
    p.id,
    p.url,
    p.title,
    p.domain,
    p.snippet,
    p.published_date,
    ts_rank(p.tsv, q.query) as rank,
    count(*) over ()::int as total_matches
  from public.indexed_pages p, q
  where q.query <> ''::tsquery
    and p.tsv @@ q.query
    and (
      not coalesce(safe_filter, true)
      or (
        p.domain not ilike '%porn%'
        and p.domain not ilike '%xxx%'
        and p.domain not ilike '%adult%'
        and p.title not ilike '%porn%'
        and p.title not ilike '%xxx%'
      )
    )
  order by rank desc, p.published_date desc nulls last, p.created_at desc
  limit greatest(1, least(coalesce(max_results, 10), 50));
$$;

-- Atomically bump the cache hit counter
create or replace function public.increment_search_cache_hit(p_id uuid)
returns void
language sql
as $$
  update public.search_cache set hit_count = hit_count + 1 where id = p_id;
$$;

-- Atomically reset the daily counter and consume one request of quota
create or replace function public.consume_api_quota(p_api_key_id uuid)
returns table (allowed boolean, requests_today int, daily_limit int)
language plpgsql
as $$
declare
  v_key public.api_keys%rowtype;
  v_today date := (now() at time zone 'utc')::date;
begin
  select * into v_key from public.api_keys where id = p_api_key_id for update;
  if not found then
    return query select false, 0, 0;
    return;
  end if;

  if (v_key.last_reset_at at time zone 'utc')::date < v_today then
    update public.api_keys set requests_today = 0, last_reset_at = now() where id = p_api_key_id;
    v_key.requests_today := 0;
  end if;

  if v_key.requests_today >= v_key.daily_limit then
    return query select false, v_key.requests_today, v_key.daily_limit;
    return;
  end if;

  update public.api_keys set requests_today = v_key.requests_today + 1 where id = p_api_key_id;
  return query select true, v_key.requests_today + 1, v_key.daily_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.search_cache enable row level security;
alter table public.indexed_pages enable row level security;
alter table public.user_settings enable row level security;
alter table public.api_keys enable row level security;
alter table public.oauth_apps enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.search_events enable row level security;
alter table public.api_events enable row level security;
alter table public.oauth_tokens enable row level security;

drop policy if exists "search_cache_public_read" on public.search_cache;
create policy "search_cache_public_read" on public.search_cache
  for select using (true);

drop policy if exists "indexed_pages_public_read" on public.indexed_pages;
create policy "indexed_pages_public_read" on public.indexed_pages
  for select using (true);

drop policy if exists "user_settings_owner_all" on public.user_settings;
create policy "user_settings_owner_all" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "api_keys_owner_all" on public.api_keys;
create policy "api_keys_owner_all" on public.api_keys
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "oauth_apps_owner_all" on public.oauth_apps;
create policy "oauth_apps_owner_all" on public.oauth_apps
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "oauth_codes_owner_read" on public.oauth_codes;
create policy "oauth_codes_owner_read" on public.oauth_codes
  for select using (auth.uid() = user_id);

drop policy if exists "search_events_owner_read" on public.search_events;
create policy "search_events_owner_read" on public.search_events
  for select using (auth.uid() = user_id);

drop policy if exists "api_events_owner_read" on public.api_events;
create policy "api_events_owner_read" on public.api_events
  for select using (auth.uid() = user_id);

drop policy if exists "oauth_tokens_owner_all" on public.oauth_tokens;
create policy "oauth_tokens_owner_all" on public.oauth_tokens
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select on public.search_cache, public.indexed_pages to anon, authenticated;
grant all on public.search_cache, public.indexed_pages to service_role;
grant all on public.user_settings, public.api_keys, public.oauth_apps, public.oauth_codes,
  public.search_events, public.api_events, public.oauth_tokens to service_role;
grant select, insert, update, delete on public.user_settings, public.api_keys, public.oauth_apps,
  public.oauth_tokens to authenticated;

grant execute on function public.search_indexed_pages(text, int, boolean) to anon, authenticated, service_role;
grant execute on function public.increment_search_cache_hit(uuid) to anon, authenticated, service_role;
grant execute on function public.consume_api_quota(uuid) to service_role;
