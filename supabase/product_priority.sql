-- Add display priority column to products (lower number = shown first on /shop, e.g. 1, 2, 3...)
alter table public.products
  add column if not exists sort_order integer not null default 999;

create index if not exists idx_products_status_sort_order
  on public.products (status, sort_order asc, id asc);
