-- Run once in the Supabase SQL Editor, after patch_016. Safe to run more than once.
--
-- Part F: an anonymous export of Growell's own data for training (ml/).
--
-- Everything lives in a separate schema, `ml`, that the app's API does not
-- serve and app users cannot read. Only you, in the SQL Editor (or a
-- service key), can query it. Then download the result as CSV.
--
-- What is left out on purpose:
--   - names, phone numbers, emails, photos, notes and any free text;
--   - field ids: each field gets a hash instead, salted with a secret
--     random value kept in ml.config, so it cannot be matched back to a field;
--   - boundaries and exact places: only the field's centre, rounded to
--     0.05 degrees (about 5 km);
--   - deleted fields and deactivated accounts.
--
-- Views:
--   ml.drop_events   one row per drop: the Part C evidence, the rules' top
--                    cause and the farmer's answer (the label)
--   ml.ndvi_series   every saved NDVI reading with days since planting
--                    (for crop curves, notebook 02)
--   ml.ndre_series   red-edge readings from the weed checks (Part D)
--   ml.weed_labels   weed checks with the farmer's yes / no / not sure
--   ml.label_counts  how many answers there are, per cause (for DATA_REPORT)
--
-- Use (SQL Editor): select * from ml.drop_events;  then "Download CSV".

create schema if not exists ml;
revoke all on schema ml from public, anon, authenticated;

create table if not exists ml.config (
  id   boolean primary key default true check (id),
  salt text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into ml.config (id) values (true) on conflict (id) do nothing;
revoke all on ml.config from public, anon, authenticated;

create or replace function ml.field_hash(p_field uuid)
returns text
language sql
stable
as $$
  select substr(md5((select salt from ml.config) || ':' || p_field::text), 1, 16)
$$;

create or replace function ml.round_loc(v double precision)
returns numeric
language sql
immutable
as $$
  select round((round(v / 0.05) * 0.05)::numeric, 2)
$$;

-- Fields that may be used: not deleted, owner still active.
create or replace view ml.usable_fields as
select f.id, f.crop_type, f.planted_date, f.area_hectares, c.lat, c.lon
from public.fields f
join public.farmers fa on fa.id = f.farmer_id and coalesce(fa.is_active, true)
cross join lateral public.field_centre(f.boundary_coords) c
where f.deleted_at is null;

create or replace view ml.drop_events as
select
  ml.field_hash(f.id)                                  as field_hash,
  a.date_detected,
  ml.round_loc(f.lat)                                  as lat_r,
  ml.round_loc(f.lon)                                  as lon_r,
  f.crop_type,
  round(f.area_hectares::numeric, 1)                   as area_ha,
  e.ndvi, e.baseline_ndvi, e.drop_pct, e.cloud_pct, e.clear_pixels,
  e.is_approximate                                     as approximate,
  e.ndvi_sd, e.share_below, e.ndmi, e.ndre,
  e.rain_7d as rain_7, e.rain_14d as rain_14, e.rain_30d as rain_30,
  e.rain_14d_normal as rain_14_normal, e.rain_30d_normal as rain_30_normal,
  e.days_since_rain, e.tmax_7d as tmax_7,
  e.stage_fraction, e.days_since_planting,
  (select (d->>'mm')::numeric from jsonb_array_elements(e.rain_daily) d
    where d->>'date' = a.date_detected::text limit 1)  as rain_1d,
  (select w.score from public.weed_checks w
    where w.field_id = a.field_id and w.image_date = a.date_detected limit 1) as weed_score,
  top.cause_type                                       as rules_top_cause,
  top.confidence_pct                                   as rules_top_pct,
  coalesce(top.source, 'rules')                        as prediction_source,
  a.status                                             as alert_status,
  fb.actual_cause_key,
  -- Old answers written as free text, with no cause picked: counted, never exported.
  (fb.id is not null and fb.actual_cause_key is null)  as answered_free_text_only,
  fb.date_submitted::date                              as answered_on
from public.anomalies a
join ml.usable_fields f on f.id = a.field_id
left join public.drop_evidence e on e.anomaly_id = a.id
left join lateral (
  select c.cause_type, c.confidence_pct, c.source from public.inferred_causes c
  where c.anomaly_id = a.id order by c.rank limit 1
) top on true
left join lateral (
  select fb.* from public.alerts al
  join public.farmer_feedback fb on fb.alert_id = al.id
  where al.anomaly_id = a.id order by fb.date_submitted desc limit 1
) fb on true;

create or replace view ml.ndvi_series as
select
  ml.field_hash(f.id)                                  as field_hash,
  f.crop_type,
  ml.round_loc(f.lat) as lat_r, ml.round_loc(f.lon) as lon_r,
  s.capture_date,
  case when f.planted_date is not null then s.capture_date - f.planted_date end as days_since_planting,
  s.ndvi_value                                         as ndvi,
  s.cloud_cover_pct                                    as cloud_pct,
  coalesce(s.is_approximate, false)                    as is_approximate
from public.satellite_images s
join ml.usable_fields f on f.id = s.field_id;

create or replace view ml.ndre_series as
select
  ml.field_hash(f.id) as field_hash, w.crop_type, w.image_date as capture_date,
  w.days_since_planting, w.ndvi, w.ndre, w.ndvi_sd, w.cloud_pct
from public.weed_checks w
join ml.usable_fields f on f.id = w.field_id
where w.skipped is null;

create or replace view ml.weed_labels as
select
  ml.field_hash(f.id) as field_hash, w.crop_type, w.image_date, w.days_since_planting,
  w.ndvi, w.ndre, w.ndvi_sd, w.cloud_pct, w.score, w.level,
  (select array_agg(s->>'key') from jsonb_array_elements(w.signals) s) as signals,
  adv.answer
from public.weed_checks w
join ml.usable_fields f on f.id = w.field_id
left join public.weed_advisories adv on adv.field_id = w.field_id and adv.image_date = w.image_date
where w.skipped is null;

create or replace view ml.label_counts as
select coalesce(actual_cause_key, case when answered_free_text_only then '(free text only)' else '(no answer)' end) as label,
       count(*) as drops
from ml.drop_events
group by 1
order by 2 desc;

revoke all on all tables in schema ml from public, anon, authenticated;
revoke all on all functions in schema ml from public, anon, authenticated;
