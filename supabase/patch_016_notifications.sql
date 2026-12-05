-- Run once in the Supabase SQL Editor, after patch_015. Safe to run more than once.
--
-- Part E: every message Growell sends is saved, can be seen again in the
-- app, and reaches the farmer the way they chose.
--   1. notifications: one row per message, written BEFORE anything is sent,
--      so the history exists even when sending fails. The same dedupe_key
--      is never saved twice for one farmer.
--   2. notification_deliveries: one row per channel attempt (push to each
--      device, in the app, later email and SMS), with status and errors.
--   3. notification_preferences: per type, which channels are on; quiet
--      hours (default 21:00 to 07:00 Kampala time); language.
--   4. Read state stays in step with the alerts and weed notes: reading one
--      marks the other read too.
--   5. Live updates (Realtime) for the notification list.
--   6. Old alerts and weed notes are copied in, so the history is not empty.
--   7. archive_old_notifications(): the daily job archives anything older
--      than 90 days.
--   8. Setup for the dispatcher schedule (at the bottom).
--
-- Nothing here deletes data. The old farmers.notify_alerts and
-- notify_weekly settings are copied into the new preferences and then left
-- alone; nothing reads them any more.

-- ---------------------------------------------------------------------------
-- 1. Notifications
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id               uuid primary key default gen_random_uuid(),
  farmer_id        uuid not null references public.farmers(id) on delete cascade,
  type             text not null check (type in ('alert', 'advisory', 'weekly_report', 'new_image',
                                                 'harvest_reminder', 'planting_reminder', 'account', 'system')),
  title            text not null check (length(title) <= 160),
  body             text not null check (length(body) <= 1000),
  -- Where tapping it goes. In-app routes only, so a message can never send
  -- a farmer to another website.
  link             text check (link is null or (link like '/%' and link not like '//%')),
  field_id         uuid references public.fields(id) on delete set null,
  anomaly_id       uuid references public.anomalies(id) on delete set null,
  weed_advisory_id uuid references public.weed_advisories(id) on delete set null,
  priority         text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  created_at       timestamptz not null default now(),
  read_at          timestamptz,
  archived_at      timestamptz,
  dedupe_key       text not null,
  unique (farmer_id, dedupe_key)
);
create index if not exists notifications_farmer_created on public.notifications (farmer_id, created_at desc);
create index if not exists notifications_unread on public.notifications (farmer_id) where read_at is null and archived_at is null;
create index if not exists notifications_anomaly on public.notifications (anomaly_id) where anomaly_id is not null;
create index if not exists notifications_advisory on public.notifications (weed_advisory_id) where weed_advisory_id is not null;

alter table public.notifications enable row level security;

drop policy if exists "farmers see their own notifications" on public.notifications;
create policy "farmers see their own notifications"
  on public.notifications for select
  using (farmer_id = auth.uid());

drop policy if exists "farmers mark their own notifications" on public.notifications;
create policy "farmers mark their own notifications"
  on public.notifications for update
  using (farmer_id = auth.uid())
  with check (farmer_id = auth.uid());

-- Farmers may change only read_at and archived_at. Only the server
-- (service role) writes notifications.
revoke insert, update, delete on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at, archived_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Deliveries: one row per channel attempt
-- ---------------------------------------------------------------------------
create table if not exists public.notification_deliveries (
  id               uuid primary key default gen_random_uuid(),
  notification_id  uuid not null references public.notifications(id) on delete cascade,
  farmer_id        uuid not null references public.farmers(id) on delete cascade,
  channel          text not null check (channel in ('push', 'in_app', 'email', 'sms')),
  -- skipped: the farmer turned the channel off, or it is not set up. Kept so
  -- "why didn't I get it?" has an answer.
  status           text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'clicked', 'skipped')),
  subscription_id  uuid references public.push_subscriptions(id) on delete set null,
  attempts         int not null default 0,
  error            text,
  next_attempt_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  sent_at          timestamptz,
  clicked_at       timestamptz
);
create index if not exists notification_deliveries_due on public.notification_deliveries (next_attempt_at) where status = 'queued';
create index if not exists notification_deliveries_notification on public.notification_deliveries (notification_id);

alter table public.notification_deliveries enable row level security;
drop policy if exists "farmers see their own deliveries" on public.notification_deliveries;
create policy "farmers see their own deliveries"
  on public.notification_deliveries for select
  using (farmer_id = auth.uid());
revoke insert, update, delete on public.notification_deliveries from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Preferences
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  farmer_id             uuid primary key references public.farmers(id) on delete cascade,
  -- {"alert": {"push": true, "sms": false}, ...}. Anything missing uses the
  -- defaults in supabase/functions/_shared/notifyRules.ts.
  channels              jsonb not null default '{}'::jsonb,
  quiet_start           time not null default '21:00',
  quiet_end             time not null default '07:00',
  allow_urgent_in_quiet boolean not null default true,
  timezone              text not null default 'Africa/Kampala',
  language              text not null default 'en' check (language in ('en', 'lg')),
  updated_at            timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;
drop policy if exists "farmers read their own preferences" on public.notification_preferences;
create policy "farmers read their own preferences"
  on public.notification_preferences for select
  using (farmer_id = auth.uid());
drop policy if exists "farmers add their own preferences" on public.notification_preferences;
create policy "farmers add their own preferences"
  on public.notification_preferences for insert
  with check (farmer_id = auth.uid());
drop policy if exists "farmers change their own preferences" on public.notification_preferences;
create policy "farmers change their own preferences"
  on public.notification_preferences for update
  using (farmer_id = auth.uid())
  with check (farmer_id = auth.uid());

-- Copy the old on/off settings across, once. A farmer who turned alerts or
-- the weekly report off keeps them off.
insert into public.notification_preferences (farmer_id, channels)
select f.id,
       jsonb_strip_nulls(jsonb_build_object(
         'alert',         case when f.notify_alerts = false then '{"push": false}'::jsonb end,
         'advisory',      case when f.notify_alerts = false then '{"push": false}'::jsonb end,
         'weekly_report', case when f.notify_weekly = false then '{"push": false}'::jsonb end))
from public.farmers f
where f.notify_alerts = false or f.notify_weekly = false
on conflict (farmer_id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Read state in step with alerts and weed notes
-- ---------------------------------------------------------------------------
create or replace function public.sync_alert_read()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.viewed_flag and not coalesce(old.viewed_flag, false) then
    update notifications set read_at = now()
    where anomaly_id = new.anomaly_id and type = 'alert' and read_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_alert_read() from public, anon, authenticated;
drop trigger if exists sync_alert_read on public.alerts;
create trigger sync_alert_read after update of viewed_flag on public.alerts
  for each row execute function public.sync_alert_read();

create or replace function public.sync_advisory_read()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.viewed_flag and not coalesce(old.viewed_flag, false) then
    update notifications set read_at = now()
    where weed_advisory_id = new.id and read_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_advisory_read() from public, anon, authenticated;
drop trigger if exists sync_advisory_read on public.weed_advisories;
create trigger sync_advisory_read after update of viewed_flag on public.weed_advisories
  for each row execute function public.sync_advisory_read();

create or replace function public.sync_notification_read()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.read_at is not null and old.read_at is null then
    if new.anomaly_id is not null and new.type = 'alert' then
      update alerts set viewed_flag = true where anomaly_id = new.anomaly_id and not viewed_flag;
    end if;
    if new.weed_advisory_id is not null then
      update weed_advisories set viewed_flag = true where id = new.weed_advisory_id and not viewed_flag;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_notification_read() from public, anon, authenticated;
drop trigger if exists sync_notification_read on public.notifications;
create trigger sync_notification_read after update of read_at on public.notifications
  for each row execute function public.sync_notification_read();

-- "Mark all as read" in one call.
create or replace function public.mark_all_notifications_read()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  if auth.uid() is null then
    raise exception 'Please log in again.' using errcode = '28000';
  end if;
  update notifications set read_at = now()
  where farmer_id = auth.uid() and read_at is null and archived_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- Opened from a push: read, and the push counts as clicked.
create or replace function public.notification_opened(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  update notifications set read_at = coalesce(read_at, now())
  where id = p_id and farmer_id = auth.uid();
  if found then
    update notification_deliveries set status = 'clicked', clicked_at = now(), updated_at = now()
    where notification_id = p_id and channel = 'push' and status = 'sent';
  end if;
end;
$$;
revoke all on function public.notification_opened(uuid) from public, anon;
grant execute on function public.notification_opened(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Live updates
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. History from before this patch
-- ---------------------------------------------------------------------------
insert into public.notifications (farmer_id, type, title, body, link, field_id, anomaly_id, priority, created_at, read_at, dedupe_key)
select f.farmer_id, 'alert',
       f.field_name || ': crop health dropped',
       al.message_text,
       '/alerts?field=' || f.id || '&alert=' || al.id,
       f.id, a.id,
       case a.severity when 'high' then 'high' when 'low' then 'low' else 'normal' end,
       al.date_sent,
       case when al.viewed_flag then al.date_sent end,
       'alert:' || a.id
from public.alerts al
join public.anomalies a on a.id = al.anomaly_id
join public.fields f on f.id = a.field_id
on conflict (farmer_id, dedupe_key) do nothing;

insert into public.notifications (farmer_id, type, title, body, link, field_id, weed_advisory_id, priority, created_at, read_at, dedupe_key)
select f.farmer_id, 'advisory',
       f.field_name || ': ' || lower(w.title),
       w.message_text,
       '/alerts?field=' || f.id,
       f.id, w.id, 'normal', w.created_at,
       case when w.viewed_flag then w.created_at end,
       'advisory:' || w.id
from public.weed_advisories w
join public.fields f on f.id = w.field_id
on conflict (farmer_id, dedupe_key) do nothing;

-- ---------------------------------------------------------------------------
-- 7. Cleanup: archive after 90 days (the daily job calls this)
-- ---------------------------------------------------------------------------
create or replace function public.archive_old_notifications(p_days int default 90)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  update notifications set archived_at = now()
  where archived_at is null and created_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  -- Attempts that never got anywhere stop being retried after a week.
  update notification_deliveries set status = 'failed', error = coalesce(error, 'expired'), updated_at = now()
  where status = 'queued' and created_at < now() - interval '7 days';
  return n;
end;
$$;
revoke all on function public.archive_old_notifications(int) from public, anon, authenticated;
grant execute on function public.archive_old_notifications(int) to service_role;

-- ---------------------------------------------------------------------------
-- 8. Dispatcher schedule. Run this once, after deploying the notify
--    function. It sends pushes that waited for quiet hours to end, and
--    retries failed ones. Every 15 minutes. It uses the same pipeline_key
--    from the vault as the daily check and the weekly report.
-- ---------------------------------------------------------------------------
-- select cron.unschedule(jobid) from cron.job where jobname = 'notify-dispatch';
-- select cron.schedule('notify-dispatch', '*/15 * * * *', $job$
--   select net.http_post(
--     url := 'https://exoufxrprdsdgurwjqfa.supabase.co/functions/v1/notify',
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-pipeline-key', (select decrypted_secret from vault.decrypted_secrets where name = 'pipeline_key')),
--     body := '{"kind": "dispatch"}'::jsonb)
-- $job$);
