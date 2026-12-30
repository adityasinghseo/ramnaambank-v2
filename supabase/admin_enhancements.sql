-- =============================================================================
-- Admin User Management, Google Auth Profile Sync & Old Order Sync
-- =============================================================================

-- 1. Admin policies on PROFILES (so Admin can view & manage customers)
drop policy if exists "Admin can view all profiles" on public.profiles;
create policy "Admin can view all profiles"
  on public.profiles
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admin can update profiles" on public.profiles;
create policy "Admin can update profiles"
  on public.profiles
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 2. Enhance handle_new_user() to handle Google OAuth full_name & link old orders
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_first_name text;
  v_last_name text;
begin
  v_full_name := trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''));
  v_first_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(split_part(v_full_name, ' ', 1), ''),
    ''
  );
  v_last_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''),
    nullif(trim(substring(v_full_name from position(' ' in v_full_name) + 1)), ''),
    ''
  );
  if position(' ' in v_full_name) = 0 and coalesce(new.raw_user_meta_data ->> 'last_name', '') = '' then
    v_last_name := '';
  end if;

  insert into public.profiles (id, email, first_name, last_name, username)
  values (
    new.id,
    coalesce(new.email, ''),
    v_first_name,
    v_last_name,
    coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do update set
    email = excluded.email,
    first_name = case when public.profiles.first_name = '' then excluded.first_name else public.profiles.first_name end,
    last_name = case when public.profiles.last_name = '' then excluded.last_name else public.profiles.last_name end,
    updated_at = now();

  -- Link any past guest orders placed with the same email
  if coalesce(new.email, '') <> '' then
    update public.orders
      set user_id = new.id
      where user_id is null
        and lower(customer_email) = lower(new.email);
  end if;

  return new;
end;
$$;

-- 3. RPC to sync any guest/old orders on every login (Google or Manual)
create or replace function public.sync_my_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_email text;
  v_count integer;
begin
  v_uid := auth.uid();
  v_email := coalesce(auth.jwt() ->> 'email', '');

  if v_uid is null or v_email = '' then
    return 0;
  end if;

  update public.orders
    set user_id = v_uid
    where user_id is null
      and lower(customer_email) = lower(v_email);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.sync_my_orders() to authenticated;
