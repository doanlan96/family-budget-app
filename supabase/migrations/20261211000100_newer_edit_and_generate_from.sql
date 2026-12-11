-- So Nha: two additive changes.
-- 1. edited_at: when the person made the edit (phone time, never in the future). An update carrying
--    an older edit no longer overwrites a newer one, e.g. from a phone that was offline for days.
-- 2. recurring_rules.generate_from: nothing is generated before this date. A rescheduled rule keeps
--    its start_on, so a rule on the 31st stays on the 31st.

-- Rows that already exist get the epoch, so no edit still waiting on a phone looks older.
alter table public.categories
  add column edited_at timestamptz not null default 'epoch';
alter table public.categories alter column edited_at set default clock_timestamp();
alter table public.recurring_rules
  add column edited_at timestamptz not null default 'epoch';
alter table public.recurring_rules alter column edited_at set default clock_timestamp();
alter table public.transactions
  add column edited_at timestamptz not null default 'epoch';
alter table public.transactions alter column edited_at set default clock_timestamp();
alter table public.budgets
  add column edited_at timestamptz not null default 'epoch';
alter table public.budgets alter column edited_at set default clock_timestamp();

alter table public.recurring_rules add column generate_from date;

-- A stale update keeps the stored row. A delete is the exception: it always applies. The row is
-- still "updated", so updated_at moves and the stale phone pulls the stored values again.
-- Trigger order is alphabetical: *_immutable, *_keep_newer, *_updated_at.
create function public.keep_newer_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  incoming_deleted_at timestamptz;
begin
  new.edited_at := least(new.edited_at, clock_timestamp());
  if tg_op = 'INSERT' or new.edited_at >= old.edited_at then
    return new;
  end if;
  incoming_deleted_at := new.deleted_at;
  new := old;
  if new.deleted_at is null then
    new.deleted_at := incoming_deleted_at;
  end if;
  return new;
end;
$$;
revoke all on function public.keep_newer_edit() from public, anon, authenticated;

create trigger categories_keep_newer
  before insert or update on public.categories
  for each row execute function public.keep_newer_edit();
create trigger recurring_rules_keep_newer
  before insert or update on public.recurring_rules
  for each row execute function public.keep_newer_edit();
create trigger transactions_keep_newer
  before insert or update on public.transactions
  for each row execute function public.keep_newer_edit();
create trigger budgets_keep_newer
  before insert or update on public.budgets
  for each row execute function public.keep_newer_edit();
