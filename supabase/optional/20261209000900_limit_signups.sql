-- OPTIONAL hardening. NOT applied automatically (it lives outside supabase/migrations on purpose).
-- Rejects creating more than max_users accounts, so a forgotten "Allow new users to sign up"
-- toggle cannot let a stranger in. Default 2 (the couple).
--
-- Lock-out risk: every row in auth.users counts, including a mistaken or typo'd signup. If that
-- takes the second slot, your spouse cannot sign up until you delete the stray user (Dashboard >
-- Authentication > Users) or raise the limit:
--     update public.signup_limit set max_users = 3;

create table public.signup_limit (
  id boolean primary key default true check (id),   -- single row
  max_users integer not null default 2 check (max_users >= 1)
);
insert into public.signup_limit (id, max_users) values (true, 2) on conflict do nothing;

alter table public.signup_limit enable row level security;
revoke all on public.signup_limit from public, anon, authenticated;
-- no policies: only the owner / service_role (dashboard SQL editor) can read or change it

create function public.enforce_signup_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_n integer;
begin
  -- serialise concurrent signups so two at once cannot both slip under the limit
  perform pg_advisory_xact_lock(hashtext('so_nha_signup_limit'));
  select s.max_users into max_n from public.signup_limit s;
  if (select count(*) from auth.users) >= coalesce(max_n, 2) then
    raise exception 'signup_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_signup_limit() from public, anon, authenticated;

create trigger limit_signups
  before insert on auth.users
  for each row execute function public.enforce_signup_limit();
