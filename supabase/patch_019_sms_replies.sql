-- Run once in the Supabase SQL Editor, after patch_016. Safe to run more than once.
--
-- Answers to alerts by text message.
--
-- An alert SMS ends with "Reply 1 if right, 2 if wrong." Africa's Talking
-- sends each reply to the sms-reply function, which calls
-- record_sms_reply() below. It:
--   - finds the farmer by phone number (only if exactly one active farmer
--     has that number: a shared number is never guessed);
--   - answers that farmer's newest alert still waiting for an answer, from
--     the last 14 days, the same way the app does: 1 = right, 2 = wrong
--     ("wrong" does not say what really happened, so it is not used to
--     train the cause model);
--   - STOP turns off every text message for that farmer;
--   - keeps a log (sms_inbound), and ignores a reply it has already seen.
--
-- Only the server (service role) can call it.

-- A phone number as 2567XXXXXXXX, or null if it does not look Ugandan.
create or replace function public.phone_key(p text)
returns text
language sql
immutable
as $$
  select case when d ~ '^2567[0-9]{8}$' or d ~ '^2563[0-9]{8}$' then d end
  from (
    select case
      when x like '00%' then substr(x, 3)
      when x like '0%' then '256' || substr(x, 2)
      else x
    end as d
    from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as x) s
  ) t
$$;

create table if not exists public.sms_inbound (
  id           uuid primary key default gen_random_uuid(),
  provider_id  text unique,          -- the provider's message id, to ignore repeats
  received_at  timestamptz not null default now(),
  from_key     text,                 -- the sender as 2567XXXXXXXX
  text         text,
  kind         text,                 -- yes, no, stop, or null (not understood)
  result       text not null,
  farmer_id    uuid references public.farmers(id) on delete set null,
  alert_id     uuid references public.alerts(id) on delete set null
);
alter table public.sms_inbound enable row level security;
-- No policies: farmers and the public cannot read it. Admins use the SQL Editor.
revoke all on public.sms_inbound from public, anon, authenticated;

create or replace function public.record_sms_reply(
  p_from        text,
  p_text        text,
  p_kind        text,
  p_provider_id text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key     text := public.phone_key(p_from);
  v_farmers uuid[];
  v_farmer  uuid;
  v_alert   uuid;
  v_anomaly uuid;
  v_cause   text;
  v_result  text;
  v_types   text[] := array['alert', 'advisory', 'weekly_report', 'new_image', 'harvest_reminder', 'planting_reminder', 'account', 'system'];
begin
  if p_provider_id is not null and exists (select 1 from sms_inbound where provider_id = p_provider_id) then
    return 'repeat';
  end if;

  select array_agg(id) into v_farmers
  from farmers
  where v_key is not null and public.phone_key(phone_number) = v_key and coalesce(is_active, true);

  if v_farmers is null then
    v_result := 'unknown_number';
  elsif array_length(v_farmers, 1) > 1 then
    v_result := 'shared_number';
  else
    v_farmer := v_farmers[1];
    if p_kind = 'stop' then
      insert into notification_preferences (farmer_id) values (v_farmer) on conflict (farmer_id) do nothing;
      update notification_preferences np
      set channels = (
            select jsonb_object_agg(t, coalesce(np.channels -> t, '{}'::jsonb) || '{"sms": false}'::jsonb)
            from unnest(v_types) t
          ) || (np.channels - v_types),
          updated_at = now()
      where np.farmer_id = v_farmer;
      v_result := 'stopped';
    elsif p_kind in ('yes', 'no') then
      -- Newest alert of this farmer still waiting for an answer, from the last 14 days.
      select al.id, a.id into v_alert, v_anomaly
      from alerts al
      join anomalies a on a.id = al.anomaly_id
      join fields f on f.id = a.field_id
      where f.farmer_id = v_farmer and f.deleted_at is null and a.status = 'open'
        and al.date_sent >= now() - interval '14 days'
      order by al.date_sent desc
      limit 1;

      if v_alert is null then
        v_result := 'no_open_alert';
      else
        select c.cause_type into v_cause
        from inferred_causes c where c.anomaly_id = v_anomaly
        order by c.rank nulls last, c.confidence_pct desc nulls last limit 1;

        update anomalies set status = case when p_kind = 'yes' then 'reviewed' else 'dismissed' end where id = v_anomaly;
        update alerts set viewed_flag = true where id = v_alert;
        insert into farmer_feedback (alert_id, farmer_id, actual_cause, actual_cause_key, note, date_submitted)
        values (
          v_alert, v_farmer,
          case when p_kind = 'yes' then v_cause else 'Replied by SMS: not this cause' end,
          case when p_kind = 'yes' then v_cause end,
          case when p_kind = 'no' then 'Replied by SMS: not this cause' end,
          now())
        on conflict (alert_id) do update
          set actual_cause = excluded.actual_cause,
              actual_cause_key = excluded.actual_cause_key,
              note = excluded.note,
              date_submitted = excluded.date_submitted;
        v_result := case when p_kind = 'yes' then 'saved_yes' else 'saved_no' end;
      end if;
    else
      v_result := 'not_understood';
    end if;
  end if;

  insert into sms_inbound (provider_id, from_key, text, kind, result, farmer_id, alert_id)
  values (p_provider_id, v_key, left(p_text, 300), p_kind, v_result, v_farmer, v_alert)
  on conflict (provider_id) do nothing;
  return v_result;
end;
$$;

revoke all on function public.record_sms_reply(text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_sms_reply(text, text, text, text) to service_role;
