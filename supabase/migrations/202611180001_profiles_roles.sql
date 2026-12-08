-- PawCare Phase 1: profile identity and role foundation.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  role text not null default 'user' check (role in ('user', 'veterinarian', 'administrator')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

create or replace function public.is_pawcare_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'administrator'
  );
$$;

revoke all on function public.is_pawcare_admin() from public;
grant execute on function public.is_pawcare_admin() to authenticated;

create or replace function public.create_pawcare_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 100)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_pawcare_profile on auth.users;
create trigger on_auth_user_created_pawcare_profile
  after insert on auth.users
  for each row execute procedure public.create_pawcare_profile();

create or replace function public.protect_pawcare_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and (select auth.uid()) is not null
     and not public.is_pawcare_admin() then
    raise exception 'Only a PawCare administrator can change account roles.'
      using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists protect_pawcare_profile_role on public.profiles;
create trigger protect_pawcare_profile_role
  before update on public.profiles
  for each row execute procedure public.protect_pawcare_profile_role();

create or replace function public.admin_set_pawcare_role(target_user uuid, target_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_pawcare_admin() then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  if target_role not in ('user', 'veterinarian', 'administrator') then
    raise exception 'Invalid PawCare role.' using errcode = '22023';
  end if;
  update public.profiles set role = target_role where id = target_user;
  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_set_pawcare_role(uuid, text) from public;
grant execute on function public.admin_set_pawcare_role(uuid, text) to authenticated;

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

drop policy if exists "Users read own profile or admins read all" on public.profiles;
create policy "Users read own profile or admins read all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_pawcare_admin()));

drop policy if exists "Users update own profile or admins update all" on public.profiles;
create policy "Users update own profile or admins update all"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.is_pawcare_admin()))
  with check (id = (select auth.uid()) or (select public.is_pawcare_admin()));
