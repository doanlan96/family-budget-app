-- So Nha: core schema (tables, constraints, indexes, triggers).
-- Money is an integer number of dong (bigint). Rows are created offline with client-generated UUIDs.
-- Deletes are soft (deleted_at). Row Level Security is enabled in the next migration.

-- ---------------------------------------------------------------------------
-- Generic trigger functions
-- ---------------------------------------------------------------------------

-- Server-side updated_at. clock_timestamp() (not now()) so a long transaction cannot
-- stamp a row with a time earlier than a sync pull that already happened.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

-- Columns that must never change after insert. Arguments (TG_ARGV) are column names.
-- Implemented with to_jsonb so one function serves every table.
create function public.forbid_column_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  col text;
begin
  foreach col in array tg_argv loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      raise exception 'column % of %.% is immutable', col, tg_table_schema, tg_table_name
        using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  -- per-person synced theme: { preset, scheme, customAccent }
  theme jsonb not null default '{}'::jsonb
    check (jsonb_typeof(theme) = 'object' and octet_length(theme::text) <= 1000),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- households, household_members, invites
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- v1: a user belongs to at most one household
  constraint household_members_one_household_per_user unique (user_id)
);

-- At most 2 members per household. The household row is locked first so two
-- concurrent inserts cannot both see "1 member" and both succeed.
create function public.enforce_household_member_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.households where id = new.household_id for update;
  if (select count(*) from public.household_members where household_id = new.household_id) >= 2 then
    raise exception 'household_full' using errcode = 'P0001', hint = 'member_limit_trigger';
  end if;
  return new;
end;
$$;

create trigger household_members_limit
  before insert on public.household_members
  for each row execute function public.enforce_household_member_limit();

create trigger household_members_immutable
  before update on public.household_members
  for each row execute function public.forbid_column_change('household_id', 'user_id');

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- sha256 (hex) of the lower-case code. The plaintext is returned once by create_invite().
  code_hash text not null unique,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid references auth.users (id),
  used_at timestamptz,
  check ((used_by is null) = (used_at is null))
);
create index invites_household_idx on public.invites (household_id);

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text not null check (char_length(icon) between 1 and 32),
  -- colour slot 1..10, maps to the --cat-N design tokens (so it follows light/dark themes)
  color smallint not null check (color between 1 and 10),
  sort_order integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  -- targets for composite foreign keys (same household, same kind)
  constraint categories_household_id_key unique (household_id, id),
  constraint categories_household_id_kind_key unique (household_id, id, kind)
);
create index categories_sync_idx on public.categories (household_id, updated_at);

create trigger categories_updated_at
  before insert or update on public.categories
  for each row execute function public.set_updated_at();
create trigger categories_immutable
  before update on public.categories
  for each row execute function public.forbid_column_change('id', 'household_id', 'kind');

-- ---------------------------------------------------------------------------
-- recurring_rules (before transactions: transactions reference them)
-- ---------------------------------------------------------------------------
create table public.recurring_rules (
  id uuid primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount_vnd bigint not null check (amount_vnd > 0),
  category_id uuid not null,
  note text not null default '' check (char_length(note) <= 200),
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  start_on date not null,
  end_on date,
  active boolean not null default true,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  check (end_on is null or end_on >= start_on),
  constraint recurring_rules_household_id_key unique (household_id, id),
  -- category must be in the same household AND of the same kind
  constraint recurring_rules_category_fk
    foreign key (household_id, category_id, kind) references public.categories (household_id, id, kind)
);
create index recurring_rules_sync_idx on public.recurring_rules (household_id, updated_at);
create index recurring_rules_category_idx on public.recurring_rules (category_id);

create trigger recurring_rules_updated_at
  before insert or update on public.recurring_rules
  for each row execute function public.set_updated_at();
create trigger recurring_rules_immutable
  before update on public.recurring_rules
  for each row execute function public.forbid_column_change('id', 'household_id', 'created_by');

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key,  -- supplied by the client (offline-first)
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount_vnd bigint not null check (amount_vnd > 0),
  category_id uuid not null,
  occurred_on date not null,
  note text not null default '' check (char_length(note) <= 200),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  recurring_rule_id uuid,
  recurring_date date,
  check ((recurring_rule_id is null) = (recurring_date is null)),
  constraint transactions_category_fk
    foreign key (household_id, category_id, kind) references public.categories (household_id, id, kind),
  -- MATCH SIMPLE: skipped while recurring_rule_id is null
  constraint transactions_rule_fk
    foreign key (household_id, recurring_rule_id) references public.recurring_rules (household_id, id)
);

-- Two phones generating the same recurring item never duplicate (use insert ... on conflict do nothing).
-- A plain unique index is equivalent to "unique where both not null": NULLs are distinct, and the
-- check above forces both columns to be null together. Being non-partial, it can be named as an
-- ON CONFLICT target by PostgREST/supabase-js upsert (a partial index needs its predicate repeated).
-- Soft-deleted rows still count, so deleting a generated item does not make it come back.
create unique index transactions_recurring_unique
  on public.transactions (recurring_rule_id, recurring_date);
create index transactions_household_date_idx on public.transactions (household_id, occurred_on desc);
create index transactions_sync_idx on public.transactions (household_id, updated_at);
create index transactions_category_idx on public.transactions (category_id);

create trigger transactions_updated_at
  before insert or update on public.transactions
  for each row execute function public.set_updated_at();
create trigger transactions_immutable
  before update on public.transactions
  for each row execute function public.forbid_column_change('id', 'household_id', 'created_by', 'recurring_rule_id', 'recurring_date');

-- ---------------------------------------------------------------------------
-- budgets (category_id null = the whole-household total limit)
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  category_id uuid,
  limit_vnd bigint not null check (limit_vnd > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz,
  -- MATCH SIMPLE: not checked for the total budget (category_id null)
  constraint budgets_category_fk
    foreign key (household_id, category_id) references public.categories (household_id, id)
);

-- Exactly one live budget per category, and exactly one live total per household.
-- Two partial indexes because a plain unique index treats NULLs as distinct.
create unique index budgets_one_per_category
  on public.budgets (household_id, category_id)
  where deleted_at is null and category_id is not null;
create unique index budgets_one_total
  on public.budgets (household_id)
  where deleted_at is null and category_id is null;
create index budgets_sync_idx on public.budgets (household_id, updated_at);

create trigger budgets_updated_at
  before insert or update on public.budgets
  for each row execute function public.set_updated_at();
create trigger budgets_immutable
  before update on public.budgets
  for each row execute function public.forbid_column_change('id', 'household_id');
