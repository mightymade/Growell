-- Run once in the Supabase SQL Editor. Safe to run more than once.
--
-- Field diary: what the farmer did on a field and when (planted, weeded,
-- watered, added manure or fertiliser, sprayed, harvested, or a note),
-- and how much they harvested. It helps the farmer remember, and later
-- helps explain drops: a sudden drop the day after a harvest is not a
-- problem.
--
-- Each farmer sees and changes only entries on their own fields. Deleting
-- a field or an account deletes its entries.

create table if not exists public.field_diary (
  id          uuid primary key default gen_random_uuid(),
  field_id    uuid not null references public.fields(id) on delete cascade,
  farmer_id   uuid not null references public.farmers(id) on delete cascade default auth.uid(),
  entry_date  date not null default current_date,
  kind        text not null check (kind in ('planted', 'weeded', 'watered', 'fertilised', 'sprayed', 'harvested', 'note')),
  note        text check (note is null or length(note) <= 500),
  quantity    numeric check (quantity is null or (quantity > 0 and quantity < 1000000)),
  unit        text check (unit is null or unit in ('kg', 'bags', 'bunches', 'basins', 'tonnes')),
  created_at  timestamptz not null default now(),
  -- An amount only for harvests, and always with its unit.
  constraint field_diary_amount check (
    (quantity is null and unit is null) or (kind = 'harvested' and quantity is not null and unit is not null)
  ),
  -- Not in the future (a day of slack for time zones), and not before 2000.
  constraint field_diary_date check (entry_date <= current_date + 1 and entry_date >= date '2000-01-01')
);

create index if not exists field_diary_field_date on public.field_diary (field_id, entry_date desc);

alter table public.field_diary enable row level security;

drop policy if exists "farmers read their own diary" on public.field_diary;
create policy "farmers read their own diary"
  on public.field_diary for select
  using (farmer_id = auth.uid());

drop policy if exists "farmers write their own diary" on public.field_diary;
create policy "farmers write their own diary"
  on public.field_diary for insert
  with check (
    farmer_id = auth.uid()
    and exists (select 1 from public.fields f where f.id = field_id and f.farmer_id = auth.uid() and f.deleted_at is null)
  );

drop policy if exists "farmers change their own diary" on public.field_diary;
create policy "farmers change their own diary"
  on public.field_diary for update
  using (farmer_id = auth.uid())
  with check (
    farmer_id = auth.uid()
    and exists (select 1 from public.fields f where f.id = field_id and f.farmer_id = auth.uid() and f.deleted_at is null)
  );

drop policy if exists "farmers delete their own diary" on public.field_diary;
create policy "farmers delete their own diary"
  on public.field_diary for delete
  using (farmer_id = auth.uid());

grant select, insert, update, delete on public.field_diary to authenticated;
revoke all on public.field_diary from anon;
