-- So Nha: signup trigger and RPCs (security definer, pinned search_path, authenticated only).
-- RPC errors are raised as plain message codes the client can switch on:
--   not_authenticated, already_in_household, not_in_household, invalid_name,
--   invalid_invite, invite_used, invite_expired, household_full

-- ---------------------------------------------------------------------------
-- A profile for every new auth user
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)), 60)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts created before this migration ran
insert into public.profiles (id, display_name)
select u.id, left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(u.email, ''), '@', 1)), 60)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- create_household(name): household + membership + default categories, atomically
-- ---------------------------------------------------------------------------
create function public.create_household(p_name text)
returns public.households
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hh public.households;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 60 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  insert into public.households (name, created_by) values (btrim(p_name), uid) returning * into hh;
  insert into public.household_members (household_id, user_id) values (hh.id, uid);

  -- Defaults exactly as design/prototype/js/data.js: name, icon key, colour slot, order, hidden.
  insert into public.categories (household_id, kind, name, icon, color, sort_order, hidden)
  select hh.id, d.kind, d.name, d.icon, d.color, d.ord, d.hidden
  from (values
    ('expense', 'Ăn uống',      'utensils', 1,  1, false),
    ('expense', 'Đi chợ',       'cart',     4,  2, false),
    ('expense', 'Cà phê',       'coffee',   2,  3, false),
    ('expense', 'Đi lại',       'car',      6,  4, false),
    ('expense', 'Nhà cửa',      'home',     7,  5, false),
    ('expense', 'Điện nước',    'bolt',     3,  6, false),
    ('expense', 'Con cái',      'baby',     9,  7, false),
    ('expense', 'Mua sắm',      'bag',      8,  8, false),
    ('expense', 'Sức khoẻ',     'heart',    5,  9, false),
    ('expense', 'Giải trí',     'film',     7, 10, false),
    ('expense', 'Quà tặng',     'gift',     9, 11, false),
    ('expense', 'Học tập',      'book',     6, 12, false),
    ('expense', 'Du lịch',      'plane',    5, 13, true),
    ('expense', 'Khác',         'dots',    10, 14, false),
    ('income',  'Lương',        'wallet',   6,  1, false),
    ('income',  'Thưởng',       'sparkle',  2,  2, false),
    ('income',  'Bán hàng',     'tag',      5,  3, false),
    ('income',  'Lãi tiết kiệm','trend',    4,  4, false),
    ('income',  'Thu khác',     'dots',    10,  5, false)
  ) as d (kind, name, icon, color, ord, hidden);

  return hh;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_invite(): member only; replaces earlier unused invites; plaintext returned once
-- ---------------------------------------------------------------------------
create function public.create_invite()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  hid uuid;
  plain text;
  exp timestamptz := now() + interval '7 days';
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select m.household_id into hid from public.household_members m where m.user_id = uid;
  if hid is null then
    raise exception 'not_in_household' using errcode = 'P0001';
  end if;
  perform 1 from public.households where id = hid for update;
  if (select count(*) from public.household_members where household_id = hid) >= 2 then
    raise exception 'household_full' using errcode = 'P0001', hint = 'rpc_check';
  end if;

  delete from public.invites i where i.household_id = hid and i.used_at is null;

  -- 80 random bits (20 hex chars) from two v4 UUIDs: the first 12 hex chars of a v4 UUID are random.
  plain := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
        || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);

  insert into public.invites (household_id, code_hash, created_by, expires_at)
  values (hid, encode(sha256(convert_to(plain, 'UTF8')), 'hex'), uid, exp);

  return query select plain, exp;
end;
$$;

-- ---------------------------------------------------------------------------
-- accept_invite(code): single use; returns the household id
-- ---------------------------------------------------------------------------
create function public.accept_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  inv public.invites;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception 'already_in_household' using errcode = 'P0001';
  end if;

  -- Lock order is household -> invite everywhere (create_invite does the same), so the two
  -- RPCs cannot deadlock. First read the invite WITHOUT a lock just to learn its household.
  select * into inv
  from public.invites i
  where i.code_hash = encode(sha256(convert_to(lower(btrim(coalesce(p_code, ''))), 'UTF8')), 'hex');
  if not found then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;

  perform 1 from public.households where id = inv.household_id for update;

  -- now lock the invite row and re-read it: it may have been used or replaced while we waited
  select * into inv from public.invites i where i.id = inv.id for update;
  if not found then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  if inv.used_at is not null then
    raise exception 'invite_used' using errcode = 'P0001';
  end if;
  if inv.expires_at <= now() then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;

  -- also enforced by the household_members trigger; checked here for a clean error message
  if (select count(*) from public.household_members where household_id = inv.household_id) >= 2 then
    raise exception 'household_full' using errcode = 'P0001', hint = 'rpc_check';
  end if;

  insert into public.household_members (household_id, user_id) values (inv.household_id, uid);
  update public.invites set used_by = uid, used_at = now() where id = inv.id;
  return inv.household_id;
end;
$$;

revoke all on function public.create_household(text) from public, anon;
revoke all on function public.create_invite() from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_invite() to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
