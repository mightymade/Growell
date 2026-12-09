-- Run once in the Supabase SQL Editor. Safe to run more than once.
--
-- 1. A monthly budget for Copernicus (Sentinel Hub) requests.
--    Every request is counted per month and kind. If monthly_requests is
--    set, requests stop for the rest of the month once it is reached, and
--    the daily check reports it. No limit is set at first: look at a few
--    months of sentinel_usage, then set one a little under your free quota.
--
-- 2. A shared cache for place search (Add field). Searches go through the
--    place-search function, which answers repeats from this cache and
--    keeps calls to OpenStreetMap's Nominatim to at most one per second
--    for the whole app, as its usage policy requires.
--
-- Only the server (service role) can use these.

create table if not exists public.sentinel_usage (
  month     date not null,              -- first day of the month (UTC)
  kind      text not null check (kind in ('statistics', 'process')),
  requests  int not null default 0,
  primary key (month, kind)
);

create table if not exists public.sentinel_budget (
  id               boolean primary key default true check (id),
  monthly_requests int check (monthly_requests is null or monthly_requests > 0)
);
insert into public.sentinel_budget (id) values (true) on conflict (id) do nothing;

-- Counts one request. False (and not counted) when the month's limit is reached.
create or replace function public.use_sentinel_request(p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_limit int := (select monthly_requests from sentinel_budget where id);
  v_used  int;
begin
  if p_kind not in ('statistics', 'process') then
    raise exception 'unknown kind %', p_kind using errcode = '22023';
  end if;
  -- One at a time, so two checks at once can't both take the last request.
  perform pg_advisory_xact_lock(hashtext('growell:sentinel_budget'));
  select coalesce(sum(requests), 0) into v_used from sentinel_usage where month = v_month;
  if v_limit is not null and v_used >= v_limit then
    return false;
  end if;
  insert into sentinel_usage (month, kind, requests) values (v_month, p_kind, 1)
  on conflict (month, kind) do update set requests = sentinel_usage.requests + 1;
  return true;
end;
$$;

create table if not exists public.place_search_cache (
  query       text primary key,           -- lower case, single spaces
  results     jsonb not null,
  fetched_at  timestamptz not null default now()
);

create table if not exists public.place_search_clock (
  id         boolean primary key default true check (id),
  last_call  timestamptz not null default 'epoch'
);
insert into public.place_search_clock (id) values (true) on conflict (id) do nothing;

-- Books this app's next turn to call Nominatim: at most one call per second.
-- Returns how many milliseconds to wait before calling (0 = now), or -1 if
-- the queue is over 3 seconds long (then the caller says "try again").
create or replace function public.take_place_search_turn()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next timestamptz;
begin
  update place_search_clock
  set last_call = greatest(clock_timestamp(), last_call + interval '1 second')
  where id and last_call + interval '1 second' <= clock_timestamp() + interval '3 seconds'
  returning last_call into v_next;
  if v_next is null then
    return -1;
  end if;
  return greatest(0, ceil(extract(epoch from (v_next - clock_timestamp())) * 1000))::int;
end;
$$;

alter table public.sentinel_usage enable row level security;
alter table public.sentinel_budget enable row level security;
alter table public.place_search_cache enable row level security;
alter table public.place_search_clock enable row level security;
revoke all on public.sentinel_usage, public.sentinel_budget, public.place_search_cache, public.place_search_clock from public, anon, authenticated;
revoke all on function public.use_sentinel_request(text) from public, anon, authenticated;
revoke all on function public.take_place_search_turn() from public, anon, authenticated;
grant execute on function public.use_sentinel_request(text) to service_role;
grant execute on function public.take_place_search_turn() to service_role;
