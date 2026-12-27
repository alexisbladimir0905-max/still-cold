-- One fridge, shared by the people who eat from it.
-- Phones work without internet and send their changes later, so two of them can arrive out of order.
-- The triggers below decide what survives: the latest edit wins, a removal is final and a spoiled food stays spoiled.

create schema private;   -- not served by the Data API

create table public.households (
  id          uuid primary key,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  cuts        jsonb not null default '[]' check (jsonb_typeof(cuts) = 'array' and pg_column_size(cuts) < 4000),  -- planned cuts, [[from, to]] in minutes of the day
  cuts_set_at timestamptz,
  earlier     text check (earlier in ('no', 'lt2', 'gt2')),   -- answer to "were there other cuts in the last 24 hours?"
  created_by  text references auth."user"(id) on delete set null,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz not null default now(),   -- when a person changed it, by their phone
  synced_at   timestamptz not null default now()    -- when it reached the database
);

-- One fridge per account: user_id is the key.
create table public.members (
  user_id      text primary key references auth."user"(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  joined_at    timestamptz not null default now()
);
create index members_household_idx on public.members (household_id);

create table public.foods (
  id           uuid primary key,   -- made on the phone, so food can be added offline
  household_id uuid not null references public.households(id) on delete cascade,
  kind         text not null check (kind ~ '^[a-z]{2,24}$'),
  place        text not null check (place in ('fridge', 'freezer')),
  added_at     timestamptz,
  placed_at    timestamptz,        -- in its current place since then; null if it was there before we heard of it
  history      jsonb not null default '[]' check (jsonb_typeof(history) = 'array' and pg_column_size(history) < 8000),
  lost_at      timestamptz,        -- when it ran out of cold
  removed_at   timestamptz,        -- eaten or thrown out
  edited_at    timestamptz not null,
  edited_by    text,
  synced_at    timestamptz not null default now()
);
create index foods_sync_idx on public.foods (household_id, synced_at, id);

create table public.reports (
  id           uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  kind         text not null check (kind in ('power', 'door', 'reading', 'hot', 'fill', 'cut')),
  at           timestamptz not null,
  until        timestamptz,        -- only for a cut that is already over
  value        double precision,   -- power: 1 on, 0 out. reading: °C. hot: 1 or 0. fill: 0 to 1
  removed_at   timestamptz,
  edited_at    timestamptz not null,
  edited_by    text,
  synced_at    timestamptz not null default now(),
  check ((kind = 'cut') = (until is not null) and (until is null or until >= at)),
  check (case kind when 'power' then value in (0, 1) when 'hot' then value in (0, 1) when 'fill' then value between 0 and 1
                   when 'reading' then value between -30 and 60 else value is null end is true)
);
create index reports_sync_idx on public.reports (household_id, synced_at, id);

-- Only a hash of the code is kept. No grants: people reach it through the functions below.
create table private.invites (
  household_id uuid primary key references public.households(id) on delete cascade,
  code_hash    bytea not null unique,
  expires_at   timestamptz not null
);
alter table private.invites enable row level security;

-- ---------- what survives when two phones disagree (src/sync.js has the same rules) ----------

create function private.settle_food() returns trigger language plpgsql set search_path = '' as $$
declare gone timestamptz; lost timestamptz;
begin
  new.edited_at := least(new.edited_at, now() + interval '2 minutes');   -- a phone with a wrong clock cannot win forever
  new.edited_by := (select auth.uid());
  if tg_op = 'UPDATE' then
    gone := least(old.removed_at, new.removed_at);   -- least() skips nulls
    lost := case when new.edited_at = old.edited_at then least(old.lost_at, new.lost_at)
                 when new.edited_at > old.edited_at then new.lost_at else old.lost_at end;
    if new.edited_at <= old.edited_at then new := old; end if;
    new.removed_at := gone; new.lost_at := lost; new.household_id := old.household_id;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

create function private.settle_report() returns trigger language plpgsql set search_path = '' as $$
declare gone timestamptz;
begin
  new.edited_at := least(new.edited_at, now() + interval '2 minutes');
  new.edited_by := (select auth.uid());
  if tg_op = 'UPDATE' then
    gone := least(old.removed_at, new.removed_at);
    if new.edited_at <= old.edited_at then new := old; end if;
    new.removed_at := gone; new.household_id := old.household_id;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

create function private.settle_household() returns trigger language plpgsql set search_path = '' as $$
begin
  new.edited_at := least(new.edited_at, now() + interval '2 minutes');
  if new.edited_at < old.edited_at then return old; end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

create trigger settle before insert or update on public.foods for each row execute function private.settle_food();
create trigger settle before insert or update on public.reports for each row execute function private.settle_report();
create trigger settle before update on public.households for each row execute function private.settle_household();

-- ---------- who sees what ----------

-- Definer, because a policy on members that reads members would recurse. It only answers about the caller.
create function private.my_household() returns uuid language sql stable security definer set search_path = ''
  as $$ select household_id from public.members where user_id = (select auth.uid()) $$;
revoke execute on function private.my_household() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_household() to authenticated;

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.foods enable row level security;
alter table public.reports enable row level security;

create policy "home_select" on public.households for select to authenticated using (id = (select private.my_household()));
create policy "home_update" on public.households for update to authenticated
  using (id = (select private.my_household())) with check (id = (select private.my_household()));

create policy "members_select" on public.members for select to authenticated using (household_id = (select private.my_household()));
-- Leave, or be removed by whoever runs the household.
create policy "members_delete" on public.members for delete to authenticated using (
  user_id = (select auth.uid())
  or (household_id = (select private.my_household())
      and exists (select 1 from public.households h where h.id = household_id and h.created_by = (select auth.uid()))));

create policy "foods_select" on public.foods for select to authenticated using (household_id = (select private.my_household()));
create policy "foods_insert" on public.foods for insert to authenticated with check (household_id = (select private.my_household()));
create policy "foods_update" on public.foods for update to authenticated
  using (household_id = (select private.my_household())) with check (household_id = (select private.my_household()));

create policy "reports_select" on public.reports for select to authenticated using (household_id = (select private.my_household()));
create policy "reports_insert" on public.reports for insert to authenticated with check (household_id = (select private.my_household()));
create policy "reports_update" on public.reports for update to authenticated
  using (household_id = (select private.my_household())) with check (household_id = (select private.my_household()));

-- Nothing is granted to anon. Food and reports are never deleted by the app, only marked as removed.
grant select on public.households, public.members to authenticated;
grant update (name, cuts, cuts_set_at, earlier, edited_at) on public.households to authenticated;
grant delete on public.members to authenticated;
grant select, insert, update on public.foods, public.reports to authenticated;

-- ---------- starting, inviting, joining, leaving ----------
-- Definer, because nobody may write a membership directly. Each one works for the caller only.

create function public.start_household(p_id uuid, p_name text, p_me text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare me text := auth.uid(); mine uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select household_id into mine from public.members where user_id = me;
  if mine = p_id then return p_id; end if;          -- the same request sent twice
  if mine is not null then raise exception 'already_home'; end if;
  insert into public.households (id, name, created_by, edited_at) values (p_id, btrim(p_name), me, '-infinity'::timestamptz);
  insert into public.members (user_id, household_id, name) values (me, p_id, left(btrim(p_me), 40));
  return p_id;
end $$;

create function public.new_invite() returns text
  language plpgsql security definer set search_path = '' as $$
declare home uuid := private.my_household(); b bytea := uuid_send(gen_random_uuid()); code text := ''; i int;
begin
  if home is null then raise exception 'no_home'; end if;
  -- 10 letters of 5 random bits. Bytes 6 and 8 of a uuid are partly fixed, so they are not used. No 0, O, 1 or I.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11, 12, 13] loop
    code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1);
  end loop;
  insert into private.invites (household_id, code_hash, expires_at) values (home, sha256(convert_to(code, 'UTF8')), now() + interval '48 hours')
    on conflict (household_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return substr(code, 1, 5) || '-' || substr(code, 6);
end $$;

create function public.join_household(p_code text, p_me text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare me text := auth.uid(); mine uuid; home uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select household_id into home from private.invites
    where code_hash = sha256(convert_to(regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8')) and expires_at > now();
  if home is null then raise exception 'bad_code'; end if;
  select household_id into mine from public.members where user_id = me;
  if mine = home then return home; end if;
  if mine is not null then raise exception 'already_home'; end if;
  perform 1 from public.households where id = home for update;   -- so two people cannot take the last place at once
  if (select count(*) from public.members where household_id = home) >= 12 then raise exception 'home_full'; end if;
  insert into public.members (user_id, household_id, name) values (me, home, left(btrim(p_me), 40));
  return home;
end $$;

revoke execute on function public.start_household(uuid, text, text), public.new_invite(), public.join_household(text, text) from public, anon;
grant execute on function public.start_household(uuid, text, text), public.new_invite(), public.join_household(text, text) to authenticated;

-- When someone goes, their old invitation stops working. The last one out takes the fridge with them.
create function private.after_leaving() returns trigger language plpgsql security definer set search_path = '' as $$
declare heir text;
begin
  delete from private.invites where household_id = old.household_id;
  select user_id into heir from public.members where household_id = old.household_id order by joined_at, user_id limit 1;
  if heir is null then delete from public.households where id = old.household_id;
  else update public.households set created_by = heir where id = old.household_id
    and (created_by is null or created_by = old.user_id);
  end if;
  return null;
end $$;
revoke execute on function private.after_leaving() from public;
create trigger after_leaving after delete on public.members for each row execute function private.after_leaving();
