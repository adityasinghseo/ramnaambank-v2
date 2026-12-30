-- =============================================================================
-- Shri Ram Naam Vishwa Bank - Supabase Schema
-- Run this in Supabase Dashboard -> SQL Editor
-- =============================================================================

-- 1. PRODUCTS TABLE (CSV-friendly flat columns)
create table if not exists public.products (
  id bigint generated always as identity primary key,
  name text not null,
  slug text unique not null,
  english_title text,
  description text default '',
  english_description text default '',
  short_description text default '',
  price numeric(10, 2) not null default 0,
  regular_price numeric(10, 2),
  sale_price numeric(10, 2),
  image_url text,
  gallery_urls jsonb not null default '[]'::jsonb,
  category_name text not null default 'Uncategorized',
  category_slug text not null default 'uncategorized',
  stock_status text not null default 'instock' check (stock_status in ('instock', 'outofstock')),
  status text not null default 'publish' check (status in ('publish', 'draft')),
  created_at timestamptz not null default now()
);

create index if not exists idx_products_status_created_at
  on public.products (status, created_at desc);

create index if not exists idx_products_category_slug
  on public.products (category_slug) where status = 'publish';

alter table public.products enable row level security;

drop policy if exists "Public can read published products" on public.products;
create policy "Public can read published products"
  on public.products
  for select
  to anon, authenticated
  using (status = 'publish');

-- 2. BLOG / NEWS POSTS TABLE
create table if not exists public.posts (
  id bigint generated always as identity primary key,
  title text not null,
  slug text unique not null,
  excerpt text not null default '',
  content text not null default '',
  featured_image_url text,
  author_name text not null default 'Shri Ram Naam Vishwa Bank',
  language text not null default 'hindi' check (language in ('hindi', 'english')),
  status text not null default 'publish' check (status in ('publish', 'draft')),
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_posts_status_lang_published
  on public.posts (status, language, published_at desc);

alter table public.posts enable row level security;

drop policy if exists "Public can read published posts" on public.posts;
create policy "Public can read published posts"
  on public.posts
  for select
  to anon, authenticated
  using (status = 'publish');

-- 3. CUSTOMER PROFILES TABLE (linked to Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  username text not null default '',
  billing jsonb not null default '{}'::jsonb,
  shipping jsonb not null default '{}'::jsonb,
  saved_cart jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Trigger to auto-create profile on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, first_name, last_name, username)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 4. ORDERS & ORDER ITEMS TABLES
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  customer_email text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'cancelled', 'failed')),
  currency text not null default 'INR',
  total numeric(10, 2) not null default 0,
  payment_method text not null default 'razorpay',
  payment_method_title text not null default 'Online Payment',
  transaction_id text,
  is_paid boolean not null default false,
  billing jsonb not null default '{}'::jsonb,
  shipping jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_user_created
  on public.orders (user_id, created_at desc);

create index if not exists idx_orders_email_created
  on public.orders (customer_email, created_at desc);

alter table public.orders enable row level security;

drop policy if exists "Authenticated users can view own orders" on public.orders;
create policy "Authenticated users can view own orders"
  on public.orders
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or lower(customer_email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  product_id bigint references public.products (id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10, 2) not null default 0,
  total numeric(10, 2) not null default 0
);

create index if not exists idx_order_items_order_id
  on public.order_items (order_id);

alter table public.order_items enable row level security;

drop policy if exists "Users can view items of own orders" on public.order_items;
create policy "Users can view items of own orders"
  on public.order_items
  for select
  to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (
          o.user_id = (select auth.uid())
          or lower(o.customer_email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
        )
    )
  );

-- 5. SECURE CHECKOUT RPCs (works for both guests & logged-in users, computes total server-side)
create or replace function public.create_checkout_order(
  p_billing jsonb,
  p_shipping jsonb,
  p_items jsonb,
  p_payment_method text default 'razorpay',
  p_payment_method_title text default 'Online Payment'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_email text;
  v_order_id bigint;
  v_total numeric(10, 2) := 0;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_line_total numeric(10, 2);
begin
  v_user_id := auth.uid();
  v_email := coalesce(p_billing ->> 'email', '');

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  insert into public.orders (
    user_id,
    customer_email,
    status,
    currency,
    total,
    payment_method,
    payment_method_title,
    billing,
    shipping
  )
  values (
    v_user_id,
    v_email,
    'pending',
    'INR',
    0,
    coalesce(p_payment_method, 'razorpay'),
    coalesce(p_payment_method_title, 'Online Payment'),
    coalesce(p_billing, '{}'::jsonb),
    coalesce(p_shipping, '{}'::jsonb)
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce((v_item ->> 'quantity')::integer, 1));

    select id, name, price
      into v_product
      from public.products
      where id = (v_item ->> 'product_id')::bigint
        and status = 'publish';

    if not found then
      raise exception 'Product % not found or unavailable', (v_item ->> 'product_id');
    end if;

    v_line_total := v_product.price * v_qty;
    v_total := v_total + v_line_total;

    insert into public.order_items (
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price,
      total
    )
    values (
      v_order_id,
      v_product.id,
      v_product.name,
      v_qty,
      v_product.price,
      v_line_total
    );
  end loop;

  update public.orders
    set total = v_total
    where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'total', to_char(v_total, 'FM999999990.00'),
    'currency', 'INR',
    'status', 'pending'
  );
end;
$$;

grant execute on function public.create_checkout_order(jsonb, jsonb, jsonb, text, text) to anon, authenticated;

create or replace function public.mark_order_paid(
  p_order_id bigint,
  p_payment_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.orders%rowtype;
begin
  if p_order_id is null or coalesce(trim(p_payment_id), '') = '' then
    raise exception 'Invalid order_id or payment_id';
  end if;

  update public.orders
  set
    status = 'processing',
    transaction_id = p_payment_id,
    is_paid = true,
    notes = 'Payment Successful via Razorpay. Payment ID: ' || p_payment_id
  where id = p_order_id
    and status = 'pending'
  returning * into v_updated;

  if not found then
    raise exception 'Order % not found or already processed', p_order_id;
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'status', v_updated.status,
    'transaction_id', v_updated.transaction_id
  );
end;
$$;

grant execute on function public.mark_order_paid(bigint, text) to anon, authenticated;

-- 6. PUBLIC STORAGE BUCKET FOR PRODUCT & BLOG IMAGES
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists "Public can view media" on storage.objects;
create policy "Public can view media"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'media');
