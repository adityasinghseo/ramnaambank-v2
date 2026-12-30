-- =============================================================================
-- Super Admin RLS, Store Settings & Razorpay Credentials Schema
-- =============================================================================

-- Helper: check admin role from app_metadata (never user_metadata)
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 1. Admin policies on PRODUCTS
drop policy if exists "Admin can manage products" on public.products;
create policy "Admin can manage products"
  on public.products
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 2. Admin policies on POSTS
drop policy if exists "Admin can manage posts" on public.posts;
create policy "Admin can manage posts"
  on public.posts
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 3. Admin policies on ORDERS & ORDER ITEMS
drop policy if exists "Admin can view all orders" on public.orders;
create policy "Admin can view all orders"
  on public.orders
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admin can update orders" on public.orders;
create policy "Admin can update orders"
  on public.orders
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin can view all order items" on public.order_items;
create policy "Admin can view all order items"
  on public.order_items
  for select
  to authenticated
  using (public.is_admin());

-- 4. Admin policies on STORAGE (media bucket uploads)
drop policy if exists "Admin can upload media" on storage.objects;
create policy "Admin can upload media"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'media' and public.is_admin());

drop policy if exists "Admin can update media" on storage.objects;
create policy "Admin can update media"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'media' and public.is_admin())
  with check (bucket_id = 'media' and public.is_admin());

drop policy if exists "Admin can delete media" on storage.objects;
create policy "Admin can delete media"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'media' and public.is_admin());

-- 5. STORE SETTINGS (publicly readable non-secret config like Razorpay Key ID)
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  razorpay_key_id text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.store_settings enable row level security;

drop policy if exists "Public can read store settings" on public.store_settings;
create policy "Public can read store settings"
  on public.store_settings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin can update store settings" on public.store_settings;
create policy "Admin can update store settings"
  on public.store_settings
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.store_settings (id, razorpay_key_id)
values (1, 'rzp_live_S4nsRym42HcEdg')
on conflict (id) do nothing;

-- 6. ADMIN SECRETS (strictly admin-only, never readable by public/anon)
create table if not exists public.admin_secrets (
  id integer primary key default 1 check (id = 1),
  razorpay_key_secret text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.admin_secrets enable row level security;

drop policy if exists "Only admin can access admin secrets" on public.admin_secrets;
create policy "Only admin can access admin secrets"
  on public.admin_secrets
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.admin_secrets (id, razorpay_key_secret)
values (1, 'uBSQ8CFC9UjqkgYuLgb2KJ4k')
on conflict (id) do nothing;
