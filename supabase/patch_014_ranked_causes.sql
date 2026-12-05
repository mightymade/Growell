-- Run once in the Supabase SQL Editor, after patch_013. Safe to run more than once.
--
-- Part C: several possible causes for every drop, with the evidence behind them.
--   1. drop_evidence: everything measured about one drop (moisture, red edge,
--      how patchy the field is, rain compared with normal, heat, growth stage).
--   2. inferred_causes: now several rows per drop, ranked, each with the
--      plain-English reasons (evidence) and where it came from (rules or model).
--   3. farmer_feedback.actual_cause_key: the farmer picks what really happened
--      from the same list of causes. This is the labelled data a model needs.
--   4. create_alert_v2(): the daily job saves the drop, every ranked cause with
--      its advice, the evidence and the alert in one transaction.
--   5. submit_alert_feedback(): takes the picked cause as well as a note.
--   6. Admin pages and the audit trail read the top cause (rank 1) only, so a
--      drop with three causes is not counted three times.
--
-- Nothing here deletes data. Old alerts keep working: their single cause
-- becomes rank 1.

-- ---------------------------------------------------------------------------
-- 0. The causes, in one place.
-- ---------------------------------------------------------------------------
create or replace function public.cause_keys()
returns text[]
language sql
immutable
as $$
  select array['drought', 'excess_rainfall', 'pest_disease', 'nutrient', 'weeds',
               'natural_senescence', 'harvest_or_clearing', 'data_problem', 'boundary', 'unknown']
$$;

-- ---------------------------------------------------------------------------
-- 1. Evidence for each drop
-- ---------------------------------------------------------------------------
create table if not exists public.drop_evidence (
  anomaly_id          uuid primary key references public.anomalies(id) on delete cascade,
  ndvi                numeric,
  baseline_ndvi       numeric,
  drop_pct            numeric,
  cloud_pct           numeric,
  clear_pixels        int,
  is_approximate      boolean not null default false,
  ndvi_sd             numeric,   -- how uneven the field is
  share_below         numeric,   -- share of the field more than 20% below usual, 0 to 1
  ndmi                numeric,   -- leaf moisture (B8A, B11)
  ndre                numeric,   -- red edge, chlorophyll (B8A, B05)
  rain_7d             numeric,
  rain_14d            numeric,
  rain_30d            numeric,
  rain_14d_normal     numeric,   -- usual rain for the same 14 days, last 10 years
  rain_30d_normal     numeric,
  days_since_rain     int,       -- days since a day with 5 mm or more
  tmax_7d             numeric,   -- hottest day in the last 7 days
  stage_fraction      numeric,   -- share of the season gone, 0 = planting, 1 = harvest
  days_since_planting int,
  rain_daily          jsonb not null default '[]'::jsonb,  -- [{date, mm}] for the last 30 days
  created_at          timestamptz not null default now()
);

alter table public.drop_evidence enable row level security;

drop policy if exists "drop evidence via own field" on public.drop_evidence;
create policy "drop evidence via own field"
  on public.drop_evidence for select
  using (exists (select 1 from public.anomalies a where a.id = anomaly_id and public.owns_live_field(a.field_id)));

-- ---------------------------------------------------------------------------
-- 2. Ranked causes
-- ---------------------------------------------------------------------------
alter table public.inferred_causes add column if not exists rank smallint not null default 1;
alter table public.inferred_causes add column if not exists evidence jsonb not null default '[]'::jsonb;
alter table public.inferred_causes add column if not exists source text not null default 'rules';
alter table public.inferred_causes add column if not exists model_version text;

alter table public.inferred_causes drop constraint if exists inferred_causes_source_check;
alter table public.inferred_causes add constraint inferred_causes_source_check check (source in ('rules', 'model'));

alter table public.inferred_causes drop constraint if exists inferred_causes_cause_type_check;
alter table public.inferred_causes add constraint inferred_causes_cause_type_check check (cause_type = any (public.cause_keys()));

alter table public.inferred_causes drop constraint if exists inferred_causes_rank_check;
alter table public.inferred_causes add constraint inferred_causes_rank_check check (rank between 1 and 9);

create unique index if not exists inferred_causes_anomaly_rank_key on public.inferred_causes (anomaly_id, rank);

-- ---------------------------------------------------------------------------
-- 3. The farmer's answer as a cause, not only free text
-- ---------------------------------------------------------------------------
alter table public.farmer_feedback add column if not exists actual_cause_key text;
alter table public.farmer_feedback drop constraint if exists farmer_feedback_actual_cause_key_check;
alter table public.farmer_feedback add constraint farmer_feedback_actual_cause_key_check
  check (actual_cause_key is null or actual_cause_key = any (public.cause_keys() || array['not_sure']));
-- A note written with the answer, separate from the cause.
alter table public.farmer_feedback add column if not exists note text;

-- Old answers: a confirmed alert's answer was the cause itself, so it can
-- be copied across. "Something else" answers were free text and stay as
-- they were (actual_cause), readable but without a key.
update public.farmer_feedback f
set actual_cause_key = f.actual_cause
from public.alerts al
join public.anomalies an on an.id = al.anomaly_id
where al.id = f.alert_id
  and an.status = 'reviewed'
  and f.actual_cause_key is null
  and f.actual_cause = any (public.cause_keys());

-- ---------------------------------------------------------------------------
-- 4. create_alert_v2: used only by the daily job (service role).
--    p_causes: [{cause_type, confidence_pct, rank, evidence: [text], solution_text}]
--    p_evidence: the drop_evidence columns as one object.
-- ---------------------------------------------------------------------------
create or replace function public.create_alert_v2(
  p_field_id      uuid,
  p_date_detected date,
  p_drop_pct      numeric,
  p_severity      text,
  p_causes        jsonb,
  p_evidence      jsonb,
  p_message_text  text,
  p_quiet_days    int default 14
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_open    record;
  v_anomaly uuid;
  v_cause   uuid;
  v_alert   uuid;
  c         jsonb;
begin
  if jsonb_typeof(p_causes) is distinct from 'array' or jsonb_array_length(p_causes) = 0 then
    raise exception 'At least one cause is needed.' using errcode = '22023';
  end if;

  -- Same repeat rules as create_alert (patch_009).
  if exists (select 1 from anomalies where field_id = p_field_id and date_detected = p_date_detected) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  select id, date_detected into v_open
  from anomalies
  where field_id = p_field_id
    and status = 'open'
    and date_detected >= p_date_detected - p_quiet_days
  order by date_detected desc
  limit 1;
  if found then
    return jsonb_build_object('status', 'suppressed', 'open_since', v_open.date_detected);
  end if;

  insert into anomalies (field_id, date_detected, ndvi_drop_pct, severity)
  values (p_field_id, p_date_detected, p_drop_pct, p_severity)
  returning id into v_anomaly;

  for c in select value from jsonb_array_elements(p_causes) loop
    insert into inferred_causes (anomaly_id, cause_type, confidence_pct, rank, evidence, source, model_version)
    values (
      v_anomaly,
      c->>'cause_type',
      (c->>'confidence_pct')::numeric,
      coalesce((c->>'rank')::smallint, 1),
      coalesce(c->'evidence', '[]'::jsonb),
      coalesce(c->>'source', 'rules'),
      c->>'model_version'
    )
    returning id into v_cause;

    if coalesce(c->>'solution_text', '') <> '' then
      insert into recommendations (cause_id, solution_text) values (v_cause, c->>'solution_text');
    end if;
  end loop;

  if p_evidence is not null and jsonb_typeof(p_evidence) = 'object' then
    insert into drop_evidence (
      anomaly_id, ndvi, baseline_ndvi, drop_pct, cloud_pct, clear_pixels, is_approximate,
      ndvi_sd, share_below, ndmi, ndre, rain_7d, rain_14d, rain_30d, rain_14d_normal, rain_30d_normal,
      days_since_rain, tmax_7d, stage_fraction, days_since_planting, rain_daily)
    values (
      v_anomaly,
      (p_evidence->>'ndvi')::numeric,
      (p_evidence->>'baseline_ndvi')::numeric,
      (p_evidence->>'drop_pct')::numeric,
      (p_evidence->>'cloud_pct')::numeric,
      (p_evidence->>'clear_pixels')::int,
      coalesce((p_evidence->>'is_approximate')::boolean, false),
      (p_evidence->>'ndvi_sd')::numeric,
      (p_evidence->>'share_below')::numeric,
      (p_evidence->>'ndmi')::numeric,
      (p_evidence->>'ndre')::numeric,
      (p_evidence->>'rain_7d')::numeric,
      (p_evidence->>'rain_14d')::numeric,
      (p_evidence->>'rain_30d')::numeric,
      (p_evidence->>'rain_14d_normal')::numeric,
      (p_evidence->>'rain_30d_normal')::numeric,
      (p_evidence->>'days_since_rain')::int,
      (p_evidence->>'tmax_7d')::numeric,
      (p_evidence->>'stage_fraction')::numeric,
      (p_evidence->>'days_since_planting')::int,
      coalesce(p_evidence->'rain_daily', '[]'::jsonb));
  end if;

  insert into alerts (anomaly_id, message_text)
  values (v_anomaly, p_message_text)
  returning id into v_alert;

  return jsonb_build_object('status', 'created', 'alert_id', v_alert, 'anomaly_id', v_anomaly);
end;
$$;

revoke all on function public.create_alert_v2(uuid, date, numeric, text, jsonb, jsonb, text, int) from public, anon, authenticated;
grant execute on function public.create_alert_v2(uuid, date, numeric, text, jsonb, jsonb, text, int) to service_role;

-- ---------------------------------------------------------------------------
-- 5. submit_alert_feedback with a cause key.
--    The old three-argument version is removed: with both in place the API
--    could not tell which one a call meant.
-- ---------------------------------------------------------------------------
drop function if exists public.submit_alert_feedback(uuid, boolean, text);

create or replace function public.submit_alert_feedback(
  p_alert_id   uuid,
  p_accurate   boolean,
  p_correction text default null,
  p_cause_key  text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer  uuid := auth.uid();
  v_anomaly uuid;
  v_cause   text;
  v_key     text := nullif(btrim(coalesce(p_cause_key, '')), '');
  v_note    text := nullif(btrim(coalesce(p_correction, '')), '');
  v_status  text;
begin
  if v_farmer is null then
    raise exception 'Please log in again.' using errcode = '28000';
  end if;

  -- The top cause (rank 1) is the one the alert was about.
  select a.id, c.cause_type into v_anomaly, v_cause
  from alerts al
  join anomalies a on a.id = al.anomaly_id
  join fields f on f.id = a.field_id
  left join inferred_causes c on c.anomaly_id = a.id
  where al.id = p_alert_id and f.farmer_id = v_farmer
  order by c.rank nulls last, c.confidence_pct desc nulls last
  limit 1;

  if v_anomaly is null then
    raise exception 'That alert could not be found.' using errcode = 'P0002';
  end if;
  if v_key is not null and not (v_key = any (public.cause_keys() || array['not_sure'])) then
    raise exception 'That is not one of the causes.' using errcode = '22023';
  end if;
  if not p_accurate and v_key is null and v_note is null then
    raise exception 'Please say what actually happened.' using errcode = '22023';
  end if;
  if length(v_note) > 500 then
    raise exception 'Please keep your answer under 500 characters.' using errcode = '22001';
  end if;

  -- "Yes" confirms the top cause. Picking the top cause from the list
  -- counts as "yes" too.
  if p_accurate then
    v_key := coalesce(v_key, v_cause);
  end if;
  v_status := case when p_accurate or (v_key is not null and v_key = v_cause) then 'reviewed' else 'dismissed' end;

  update anomalies set status = v_status where id = v_anomaly;
  update alerts set viewed_flag = true where id = p_alert_id;

  insert into farmer_feedback (alert_id, farmer_id, actual_cause, actual_cause_key, note, date_submitted)
  values (p_alert_id, v_farmer, coalesce(v_note, v_key), v_key, v_note, now())
  on conflict (alert_id) do update
    set actual_cause = excluded.actual_cause,
        actual_cause_key = excluded.actual_cause_key,
        note = excluded.note,
        date_submitted = excluded.date_submitted;

  return v_status;
end;
$$;

revoke all on function public.submit_alert_feedback(uuid, boolean, text, text) from public, anon;
grant execute on function public.submit_alert_feedback(uuid, boolean, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Admin and audit: top cause only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_alert_accuracy()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform require_admin();
  with a as (
    select an.status, coalesce(c.cause_type, 'unknown') as cause
    from anomalies an
    join alerts al on al.anomaly_id = an.id
    left join inferred_causes c on c.anomaly_id = an.id and c.rank = 1
  )
  select jsonb_build_object(
    'alerts',    (select count(*) from a),
    'answered',  (select count(*) from a where status in ('reviewed', 'dismissed')),
    'confirmed', (select count(*) from a where status = 'reviewed'),
    'by_cause',  coalesce((
      select jsonb_agg(jsonb_build_object('cause', cause, 'answered', answered, 'confirmed', confirmed) order by answered desc, cause)
      from (
        select cause,
               count(*) filter (where status in ('reviewed', 'dismissed')) as answered,
               count(*) filter (where status = 'reviewed') as confirmed
        from a group by cause
      ) x
      where answered > 0), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.admin_alert_accuracy() from public, anon;
grant execute on function public.admin_alert_accuracy() to authenticated;

create or replace function public.audit_feedback()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_id   uuid;
  v_field_name text;
  v_status     text;
  v_cause      text;
begin
  select f.id, f.field_name, an.status, c.cause_type
    into v_field_id, v_field_name, v_status, v_cause
  from alerts al
  join anomalies an on an.id = al.anomaly_id
  join fields f on f.id = an.field_id
  left join inferred_causes c on c.anomaly_id = an.id and c.rank = 1
  where al.id = new.alert_id
  limit 1;

  perform write_audit(
    new.farmer_id, 'alert.answered', 'alert', new.alert_id::text, v_field_name,
    jsonb_build_object(
      'field_id', v_field_id,
      'field_name', v_field_name,
      'accurate', v_status = 'reviewed',
      'suggested_cause', v_cause,
      'answer_cause', new.actual_cause_key,
      'answer', left(new.actual_cause, 500)),
    'database');
  return new;
end;
$$;
revoke all on function public.audit_feedback() from public, anon, authenticated;

create or replace function public.admin_field(p_field_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform require_admin();

  select jsonb_build_object(
    'id', fl.id,
    'name', fl.field_name,
    'crop', fl.crop_type,
    'area_ha', round(fl.area_hectares::numeric, 2),
    'planting_date', fl.planted_date,
    'created_at', fl.created_at,
    'deleted_at', fl.deleted_at,
    'boundary', fl.boundary_coords,
    'owner_id', fl.farmer_id,
    'owner_name', coalesce(fm.name, au.email),
    'owner_email', au.email,
    'ndvi', coalesce((
      select jsonb_agg(jsonb_build_object('capture_date', capture_date, 'ndvi_value', ndvi_value, 'is_approximate', is_approximate)
             order by capture_date)
      from satellite_images where field_id = fl.id), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', al.id,
               'date_detected', an.date_detected,
               'severity', an.severity,
               'status', an.status,
               'drop_pct', an.ndvi_drop_pct,
               'cause', c.cause_type,
               'message', al.message_text,
               'answer', fb.actual_cause)
             order by an.date_detected desc)
      from anomalies an
      join alerts al on al.anomaly_id = an.id
      left join inferred_causes c on c.anomaly_id = an.id and c.rank = 1
      left join farmer_feedback fb on fb.alert_id = al.id
      where an.field_id = fl.id), '[]'::jsonb)
  ) into v
  from fields fl
  left join farmers fm on fm.id = fl.farmer_id
  left join auth.users au on au.id = fl.farmer_id
  where fl.id = p_field_id;

  if v is null then
    raise exception 'That field could not be found.' using errcode = 'P0002';
  end if;
  return v;
end;
$$;
