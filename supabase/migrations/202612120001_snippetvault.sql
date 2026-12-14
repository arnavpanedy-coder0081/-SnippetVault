create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  stripe_customer_id text unique,
  stripe_subscription_id text,
  stripe_event_created bigint not null default 0,
  subscription_status text not null default 'inactive',
  current_period_end timestamptz,
  pro_active boolean not null default false
);

alter table public.profiles
  add column if not exists stripe_event_created bigint not null default 0;

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, update on public.profiles to service_role;

create policy "users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create or replace function public.handle_new_snippetvault_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_snippetvault_user() from public, anon, authenticated;

drop trigger if exists on_snippetvault_user_created on auth.users;
create trigger on_snippetvault_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_snippetvault_user();

create or replace function public.is_snippetvault_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and pro_active = true
      and (current_period_end is null or current_period_end > now())
  );
$$;

revoke all on function public.is_snippetvault_pro() from public, anon;
grant execute on function public.is_snippetvault_pro() to authenticated;

create table if not exists public.snippets (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 100),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.snippets enable row level security;
revoke all on public.snippets from anon, authenticated;
grant select, insert, update, delete on public.snippets to authenticated;
grant all on public.snippets to service_role;

create policy "pro users can read their own snippets"
  on public.snippets for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_snippetvault_pro()));
create policy "pro users can create their own snippets"
  on public.snippets for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_snippetvault_pro()));
create policy "pro users can update their own snippets"
  on public.snippets for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_snippetvault_pro()))
  with check ((select auth.uid()) = user_id and (select public.is_snippetvault_pro()));
create policy "pro users can delete their own snippets"
  on public.snippets for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_snippetvault_pro()));
