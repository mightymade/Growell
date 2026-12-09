-- Run once in the Supabase SQL Editor, after patch_017. Safe to run more than once.
--
-- Part G: farmers' answers are only used to train Growell's cause model if
-- the farmer has accepted the privacy policy version that says so
-- (TERMS_VERSION 2026-12-09 in src/lib/legal.ts, or later).
--
-- Answers from farmers who have not accepted it yet are held back: the
-- export shows the drop, but with no label (answer_held_back = true), and
-- ml.label_counts counts them separately. Everyone is asked to accept the
-- new policy the next time they open Growell, so the held-back answers
-- become usable as people accept.

create or replace function ml.may_train(p_version text)
returns boolean
language sql
immutable
as $$
  -- Versions are dates (YYYY-MM-DD), so text order is date order.
  select coalesce(p_version >= '2026-12-09', false)
$$;

-- Same as patch_017, plus the farmer's accepted policy version at the end.
create or replace view ml.usable_fields as
select f.id, f.crop_type, f.planted_date, f.area_hectares, c.lat, c.lon, fa.terms_version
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
  case when ml.may_train(f.terms_version) then fb.actual_cause_key end as actual_cause_key,
  -- Old answers written as free text, with no cause picked: counted, never exported.
  (fb.id is not null and fb.actual_cause_key is null)  as answered_free_text_only,
  fb.date_submitted::date                              as answered_on,
  -- Picked a cause, but under a policy version that did not mention training: not used.
  (fb.actual_cause_key is not null and not ml.may_train(f.terms_version)) as answer_held_back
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

create or replace view ml.weed_labels as
select
  ml.field_hash(f.id) as field_hash, w.crop_type, w.image_date, w.days_since_planting,
  w.ndvi, w.ndre, w.ndvi_sd, w.cloud_pct, w.score, w.level,
  (select array_agg(s->>'key') from jsonb_array_elements(w.signals) s) as signals,
  case when ml.may_train(f.terms_version) then adv.answer end as answer
from public.weed_checks w
join ml.usable_fields f on f.id = w.field_id
left join public.weed_advisories adv on adv.field_id = w.field_id and adv.image_date = w.image_date
where w.skipped is null;

create or replace view ml.label_counts as
select coalesce(actual_cause_key,
                case when answer_held_back then '(held back: policy not yet accepted)'
                     when answered_free_text_only then '(free text only)'
                     else '(no answer)' end) as label,
       count(*) as drops
from ml.drop_events
group by 1
order by 2 desc;

revoke all on all tables in schema ml from public, anon, authenticated;
revoke all on all functions in schema ml from public, anon, authenticated;
