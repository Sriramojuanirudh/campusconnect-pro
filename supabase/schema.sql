-- CampusConnect Pro: Supabase schema and access policies
-- Run in the Supabase SQL editor. Never expose a service-role key in the browser.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('lost', 'found')),
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  category text not null default 'other',
  color text,
  brand text,
  location text not null check (char_length(location) between 2 and 120),
  image_url text,
  status text not null default 'open' check (status in ('open', 'claimed', 'resolved', 'flagged')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  proof_description text not null check (char_length(proof_description) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (item_id, claimant_id)
);

create index if not exists items_open_created_idx on public.items (created_at desc) where status = 'open';
create index if not exists items_type_status_idx on public.items (type, status);
create index if not exists claims_item_status_idx on public.claims (item_id, status);

create or replace function public.is_campus_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists items_set_updated_at on public.items;
create trigger items_set_updated_at before update on public.items
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.claims enable row level security;

drop policy if exists "Users can read their profile" on public.profiles;
create policy "Users can read their profile" on public.profiles
for select to authenticated using (id = (select auth.uid()) or public.is_campus_admin());
drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles" on public.profiles
for update to authenticated using (public.is_campus_admin()) with check (public.is_campus_admin());
-- Users cannot insert profiles or change their own role; profile creation is trigger-only.

drop policy if exists "Anyone can view non-flagged items" on public.items;
create policy "Anyone can view non-flagged items" on public.items
for select to anon, authenticated using (status <> 'flagged' or public.is_campus_admin());
drop policy if exists "Signed-in users can create own items" on public.items;
create policy "Signed-in users can create own items" on public.items
for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Owners and admins can update items" on public.items;
create policy "Owners and admins can update items" on public.items
for update to authenticated
using (user_id = (select auth.uid()) or public.is_campus_admin())
with check (user_id = (select auth.uid()) or public.is_campus_admin());
drop policy if exists "Owners and admins can delete items" on public.items;
create policy "Owners and admins can delete items" on public.items
for delete to authenticated using (user_id = (select auth.uid()) or public.is_campus_admin());

drop policy if exists "Claim participants can read claims" on public.claims;
create policy "Claim participants can read claims" on public.claims
for select to authenticated using (
  claimant_id = (select auth.uid())
  or exists (select 1 from public.items i where i.id = item_id and i.user_id = (select auth.uid()))
  or public.is_campus_admin()
);
drop policy if exists "Users can claim another user's open item" on public.claims;
create policy "Users can claim another user's open item" on public.claims
for insert to authenticated with check (
  claimant_id = (select auth.uid())
  and exists (select 1 from public.items i where i.id = item_id and i.status = 'open' and i.user_id <> (select auth.uid()))
);
drop policy if exists "Admins can review claims" on public.claims;
create policy "Admins can review claims" on public.claims
for update to authenticated using (public.is_campus_admin()) with check (public.is_campus_admin());

-- Public read access is intentional for item photos. Uploads are restricted to a user's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
drop policy if exists "Authenticated users upload to own image folder" on storage.objects;
create policy "Authenticated users upload to own image folder" on storage.objects
for insert to authenticated with check (
  bucket_id = 'item-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists "Public can view item photos" on storage.objects;
create policy "Public can view item photos" on storage.objects
for select to anon, authenticated using (bucket_id = 'item-images');
drop policy if exists "Users can delete own item photos" on storage.objects;
create policy "Users can delete own item photos" on storage.objects
for delete to authenticated using (
  bucket_id = 'item-images' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_campus_admin())
);

-- Enable live database events for browser clients; safe to run more than once.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;

grant usage on schema public to anon, authenticated;
grant select on public.items to anon, authenticated;
grant insert, update, delete on public.items to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.claims to authenticated;
