-- Run once in the Supabase SQL Editor, after patch_014. Safe to run more than once.
--
-- Part D: possible weeds (crops that look green because of weeds).
--   1. weed_checks: the result of the weed check for each new clear image,
--      with the numbers it used. The next check compares with the last one
--      ("the field got patchier"), and Part G learns from them.
--   2. weed_advisories: a calm "possible weeds" note when there is no drop.
--      Kept apart from alerts on purpose: alerts belong to drops (anomalies),
--      and the admin accuracy figures count drops. An advisory is not a drop.
--   3. create_weed_advisory(): used by the daily job only. At most one
--      advisory per field every 21 days.
--   4. answer_weed_advisory(): the farmer answers "Yes, weeds", "No weeds" or
--      "Not sure", with an optional note. Labelled data for Part G.
--   5. mark_weed_advisories_seen(): clears the "new" mark.
--   6. nearby_weed_reports(): how many farmers growing the same crop within
--      5 km found weeds in the last 30 days. Returns a count only, to the
--      daily job only, so nobody's fields or answers are shared.
--
-- Nothing here changes or deletes existing data.

-- ---------------------------------------------------------------------------
-- 1. Every weed check
-- ---------------------------------------------------------------------------
create table if not exists public.weed_checks (
  id                  uuid primary key default gen_random_uuid(),
  field_id            uuid not null references public.fields(id) on delete cascade,
  image_date          date not null,
  crop_type           text,
  days_since_planting int,
  ndvi                numeric,
  ndre                numeric,
  ndvi_sd             numeric,
  cloud_pct           numeric,
  score               numeric not null default 0 check (score between 0 and 1),
  level               text not null default 'none' check (level in ('none', 'low', 'medium')),
  signals             jsonb not null default '[]'::jsonb,  -- [{key, score, reason}]
  skipped             text,                                -- why the image was not judged
  created_at          timestamptz not null default now(),
  unique (field_id, image_date)
);
create index if not exists weed_checks_field_date on public.weed_checks (field_id, image_date desc);

alter table public.weed_checks enable row level security;
drop policy if exists "weed checks via own field" on public.weed_checks;
create policy "weed checks via own field"
  on public.weed_checks for select
  using (public.owns_live_field(field_id));

-- ---------------------------------------------------------------------------
-- 2. Advisories
-- ---------------------------------------------------------------------------
create table if not exists public.weed_advisories (
  id            uuid primary key default gen_random_uuid(),
  field_id      uuid not null references public.fields(id) on delete cascade,
  image_date    date not null,
  score         numeric not null check (score between 0 and 1),
  level         text not null check (level in ('low', 'medium')),
  signals       jsonb not null default '[]'::jsonb,
  title         text not null,
  message_text  text not null,
  viewed_flag   boolean not null default false,
  answer        text check (answer is null or answer in ('yes', 'no', 'not_sure')),
  answer_note   text check (answer_note is null or length(answer_note) <= 500),
  answered_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (field_id, image_date)
);
create index if not exists weed_advisories_field_created on public.weed_advisories (field_id, created_at desc);

alter table public.weed_advisories enable row level security;
drop policy if exists "weed advisories via own field" on public.weed_advisories;
create policy "weed advisories via own field"
  on public.weed_advisories for select
  using (public.owns_live_field(field_id));
-- No insert, update or delete policies: farmers change advisories only
-- through the functions below.

-- ---------------------------------------------------------------------------
-- 3. create_weed_advisory: daily job only (service role).
-- ---------------------------------------------------------------------------
create or replace function public.create_weed_advisory(
  p_field_id   uuid,
  p_image_date date,
  p_score      numeric,
  p_level      text,
  p_signals    jsonb,
  p_title      text,
  p_message    text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_id   uuid;
begin
  -- One run at a time per field, so two runs can't both pass the 21-day check.
  perform pg_advisory_xact_lock(hashtext('weed-advisory:' || p_field_id::text));

  if exists (select 1 from weed_advisories where field_id = p_field_id and image_date = p_image_date) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  select max(created_at) into v_last from weed_advisories where field_id = p_field_id;
  if v_last is not null and v_last > now() - interval '21 days' then
    return jsonb_build_object('status', 'too_soon', 'last', v_last);
  end if;

  insert into weed_advisories (field_id, image_date, score, level, signals, title, message_text)
  values (p_field_id, p_image_date, p_score, p_level, coalesce(p_signals, '[]'::jsonb), p_title, p_message)
  returning id into v_id;

  return jsonb_build_object('status', 'created', 'id', v_id);
end;
$$;
revoke all on function public.create_weed_advisory(uuid, date, numeric, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.create_weed_advisory(uuid, date, numeric, text, jsonb, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. The farmer's answer
-- ---------------------------------------------------------------------------
create or replace function public.answer_weed_advisory(
  p_advisory_id uuid,
  p_answer      text,
  p_note        text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Please log in again.' using errcode = '28000';
  end if;
  if p_answer is null or p_answer not in ('yes', 'no', 'not_sure') then
    raise exception 'Please pick one of the answers.' using errcode = '22023';
  end if;
  if length(v_note) > 500 then
    raise exception 'Please keep your note under 500 characters.' using errcode = '22001';
  end if;

  update weed_advisories w
  set answer = p_answer, answer_note = v_note, answered_at = now(), viewed_flag = true
  from fields f
  where w.id = p_advisory_id and f.id = w.field_id and f.farmer_id = auth.uid() and f.deleted_at is null;

  if not found then
    raise exception 'That note could not be found.' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.answer_weed_advisory(uuid, text, text) from public, anon;
grant execute on function public.answer_weed_advisory(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Seen
-- ---------------------------------------------------------------------------
create or replace function public.mark_weed_advisories_seen(p_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update weed_advisories w
  set viewed_flag = true
  from fields f
  where w.id = any (p_ids) and f.id = w.field_id and f.farmer_id = auth.uid() and not w.viewed_flag;
$$;
revoke all on function public.mark_weed_advisories_seen(uuid[]) from public, anon;
grant execute on function public.mark_weed_advisories_seen(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Weed reports nearby (a count, for the daily job only)
-- ---------------------------------------------------------------------------
-- The middle of a field's drawn boundary (GeoJSON, [lon, lat] points).
create or replace function public.field_centre(p_boundary jsonb, out lat double precision, out lon double precision)
language sql
immutable
as $$
  select avg((pt->>1)::double precision), avg((pt->>0)::double precision)
  from jsonb_array_elements(coalesce(p_boundary->'coordinates'->0, '[]'::jsonb)) pt
$$;

create or replace function public.nearby_weed_reports(p_field_id uuid, p_km numeric default 5)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_crop   text;
  v_farmer uuid;
  v_lat    double precision;
  v_lon    double precision;
  v_count  int;
begin
  select lower(btrim(f.crop_type)), f.farmer_id, c.lat, c.lon
  into v_crop, v_farmer, v_lat, v_lon
  from fields f, lateral public.field_centre(f.boundary_coords) c
  where f.id = p_field_id;
  if v_crop is null or v_lat is null then
    return 0;
  end if;

  with near as (
    select f.id
    from fields f, lateral public.field_centre(f.boundary_coords) c
    where f.deleted_at is null
      and f.farmer_id <> v_farmer
      and lower(btrim(f.crop_type)) = v_crop
      and c.lat is not null
      -- Distance in km, flat-earth estimate: fine at 5 km.
      and sqrt(power((c.lat - v_lat) * 110.57, 2) + power((c.lon - v_lon) * 111.32 * cos(radians(v_lat)), 2)) <= p_km
  ),
  reports as (
    select w.field_id from weed_advisories w
    where w.field_id in (select id from near) and w.answer = 'yes' and w.answered_at > now() - interval '30 days'
    union
    select a.field_id from farmer_feedback fb
    join alerts al on al.id = fb.alert_id
    join anomalies a on a.id = al.anomaly_id
    where a.field_id in (select id from near) and fb.actual_cause_key = 'weeds' and fb.date_submitted > now() - interval '30 days'
  )
  select count(*) into v_count from reports;  -- one per field, however many answers
  return v_count;
end;
$$;
revoke all on function public.nearby_weed_reports(uuid, numeric) from public, anon, authenticated;
grant execute on function public.nearby_weed_reports(uuid, numeric) to service_role;
