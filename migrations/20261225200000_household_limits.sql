-- Limits inside a household, after a security review on 25 December 2026.
-- Other households were already out of reach. This is about what one account can do to the people it lives with.

-- ---------- who removed it ----------
-- A late removal keeps the last editor in edited_by, so whoever removed an entry is kept on its own.
alter table public.foods add column removed_by text;
alter table public.reports add column removed_by text;

create or replace function private.settle_food() returns trigger language plpgsql set search_path = '' as $$
declare gone timestamptz; lost timestamptz; who text := (select auth.uid()); remover text;
begin
  new.edited_at := least(new.edited_at, now() + interval '2 minutes');   -- a phone with a wrong clock cannot win forever
  new.edited_by := who;
  remover := case when new.removed_at is not null then who end;           -- never what the phone says
  if tg_op = 'UPDATE' then
    if old.removed_at is not null then remover := old.removed_by; end if; -- the first removal counts
    gone := least(old.removed_at, new.removed_at);   -- least() skips nulls
    lost := case when new.edited_at = old.edited_at then least(old.lost_at, new.lost_at)
                 when new.edited_at > old.edited_at then new.lost_at else old.lost_at end;
    if new.edited_at <= old.edited_at then new := old; end if;
    new.removed_at := gone; new.lost_at := lost; new.household_id := old.household_id;
  end if;
  new.removed_by := remover;
  new.synced_at := clock_timestamp();
  return new;
end $$;

create or replace function private.settle_report() returns trigger language plpgsql set search_path = '' as $$
declare gone timestamptz; who text := (select auth.uid()); remover text;
begin
  new.edited_at := least(new.edited_at, now() + interval '2 minutes');
  new.edited_by := who;
  remover := case when new.removed_at is not null then who end;
  if tg_op = 'UPDATE' then
    if old.removed_at is not null then remover := old.removed_by; end if;
    gone := least(old.removed_at, new.removed_at);
    if new.edited_at <= old.edited_at then new := old; end if;
    new.removed_at := gone; new.household_id := old.household_id;
  end if;
  new.removed_by := remover;
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- ---------- how much one household can store ----------
-- Counted once per request. A full household first lets go of what has been over for 90 days: food that was removed,
-- and old reports. Ordinary use stays far below, so years of use do not lock anyone out.
-- Definer, because nobody may delete food or reports directly.
create function private.keep_to_limit() returns trigger language plpgsql security definer set search_path = '' as $$
declare home uuid; most int := tg_argv[0]::int; n int;
begin
  for home in select distinct household_id from added loop
    execute format('select count(*) from public.%I where household_id = $1', tg_table_name) into n using home;
    continue when n <= most;
    if tg_table_name = 'foods' then
      delete from public.foods where household_id = home and removed_at < now() - interval '90 days' and synced_at < now() - interval '90 days';
    else   -- 'hot' and 'fill' describe the fridge until someone changes them, however old they are
      delete from public.reports where household_id = home and synced_at < now() - interval '90 days'
        and (removed_at is not null or (kind not in ('hot', 'fill') and coalesce(until, at) < now() - interval '90 days'));
    end if;
    execute format('select count(*) from public.%I where household_id = $1', tg_table_name) into n using home;
    if n > most then raise exception 'too_many_entries'; end if;
  end loop;
  return null;
end $$;
revoke execute on function private.keep_to_limit() from public;
create trigger keep_to_limit after insert on public.foods referencing new table as added for each statement execute function private.keep_to_limit('1000');
create trigger keep_to_limit after insert on public.reports referencing new table as added for each statement execute function private.keep_to_limit('10000');

-- ---------- who may invite, and under what name people come in ----------
create or replace function public.new_invite() returns text
  language plpgsql security definer set search_path = '' as $$
declare home uuid := private.my_household(); b bytea := uuid_send(gen_random_uuid()); code text := ''; i int;
begin
  if home is null then raise exception 'no_home'; end if;
  if not exists (select 1 from public.households where id = home and created_by = (select auth.uid())) then raise exception 'not_the_host'; end if;
  -- 10 letters of 5 random bits. Bytes 6 and 8 of a uuid are partly fixed, so they are not used. No 0, O, 1 or I.
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11, 12, 13] loop
    code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, i) % 32 + 1, 1);
  end loop;
  insert into private.invites (household_id, code_hash, expires_at) values (home, sha256(convert_to(code, 'UTF8')), now() + interval '48 hours')
    on conflict (household_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return substr(code, 1, 5) || '-' || substr(code, 6);
end $$;

-- The same name with other capitals, spacing or letter widths is still the same name.
create function private.plain_name(n text) returns text language sql immutable set search_path = ''
  as $$ select lower(btrim(regexp_replace(normalize(n, NFKC), '\s+', ' ', 'g'))) $$;
revoke execute on function private.plain_name(text) from public;

create or replace function public.join_household(p_code text, p_me text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare me text := auth.uid(); mine uuid; home uuid; base text := btrim(left(btrim(p_me), 40)); called text := base; k int := 1;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select household_id into home from private.invites
    where code_hash = sha256(convert_to(regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8')) and expires_at > now();
  if home is null then raise exception 'bad_code'; end if;
  select household_id into mine from public.members where user_id = me;
  if mine = home then return home; end if;
  if mine is not null then raise exception 'already_home'; end if;
  perform 1 from public.households where id = home for update;   -- so two people cannot take the last place, or one name, at once
  if (select count(*) from public.members where household_id = home) >= 12 then raise exception 'home_full'; end if;
  -- Two people called Ana can live together. The second one shows up as "Ana 2", so nobody passes for the first.
  while exists (select 1 from public.members where household_id = home and private.plain_name(name) = private.plain_name(called)) loop
    k := k + 1; called := btrim(left(base, 37)) || ' ' || k;
  end loop;
  insert into public.members (user_id, household_id, name) values (me, home, called);
  return home;
end $$;
