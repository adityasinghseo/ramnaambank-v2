-- RPC to mark a pending order as failed when Razorpay payment fails
create or replace function public.mark_order_failed(
  p_order_id bigint,
  p_reason text default 'Payment failed'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.orders%rowtype;
begin
  if p_order_id is null then
    raise exception 'Invalid order_id';
  end if;

  update public.orders
  set
    status = 'failed',
    is_paid = false,
    notes = 'Payment Failed: ' || coalesce(nullif(trim(p_reason), ''), 'Unknown error')
  where id = p_order_id
    and status = 'pending'
  returning * into v_updated;

  if not found then
    return jsonb_build_object('id', p_order_id, 'status', 'unchanged');
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'status', v_updated.status
  );
end;
$$;

grant execute on function public.mark_order_failed(bigint, text) to anon, authenticated;
