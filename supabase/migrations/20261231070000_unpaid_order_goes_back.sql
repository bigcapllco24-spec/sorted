-- Cart, bill, pay (asked for by Big Caps, 31 Dec): leaving without paying puts the things back in
-- the cart by itself. Zepto's old payment link may still work after that, so an order that was put
-- back is asked about for 30 minutes more. Paid after all: it is a paid order like any other, and
-- its things leave the cart again, so nobody buys them twice.

alter table public.zepto_orders add column watch_until timestamptz, add column kept_lines jsonb;
comment on column public.zepto_orders.watch_until is 'Put back unpaid: Zepto is still asked until then whether the money came after all.';
comment on column public.zepto_orders.kept_lines is 'What was in the order when it was put back. Its cart lines go back to the cart and may change there.';

-- An unpaid order is over: its things go back to the cart, and it is watched for a late payment.
create function public.zepto_srv_order_drop(p_order uuid, p_why text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare o public.zepto_orders;
begin
  select * into o from public.zepto_orders where id = p_order for update;
  if o.id is null or o.status <> 'awaiting_payment' then return; end if;
  update public.zepto_orders set watch_until = now() + interval '30 minutes',
    kept_lines = coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.zepto_cart_lines l where l.order_id = o.id), '[]'::jsonb)
  where id = o.id;
  perform public.zepto_srv_order_status(o.id, 'failed', p_why);
end;
$$;

-- Orders put back a short while ago, of one home or of all. In no fixed order, as zepto_srv_orders_waiting.
create function public.zepto_srv_orders_dropped(p_household uuid default null)
returns table (id uuid, household_id uuid, zepto_order_id text)
language sql volatile security definer set search_path = ''
as $$
  select o.id, o.household_id, o.zepto_order_id from public.zepto_orders o
  where o.status = 'failed' and o.watch_until > now() and (p_household is null or o.household_id = p_household)
  order by random();
$$;

-- An order that was put back turns out to be paid. Returns its total, and the cart lines that
-- changed because of it with how many are left of each, so Zepto's own cart can follow. Null when it was dealt with already.
create function public.zepto_srv_late_paid(p_order uuid, p_zepto_status text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.zepto_orders;
  l public.zepto_cart_lines;
  v_other uuid;
  v_bought int;
  v_left int;
  v_changed jsonb := '[]'::jsonb;
begin
  select * into o from public.zepto_orders where id = p_order for update;
  if o.id is null or o.status <> 'failed' or o.kept_lines is null then return null; end if;

  -- The same things may be in a newer order that nobody has paid yet: that one goes back first.
  for v_other in select x.id from public.zepto_orders x where x.household_id = o.household_id and x.status = 'awaiting_payment' loop
    perform public.zepto_srv_order_drop(v_other, 'An earlier order was paid');
  end loop;

  -- What was bought is what was in the order, whatever happened to those lines since.
  delete from public.zepto_cart_lines x where x.order_id = o.id;
  insert into public.zepto_cart_lines
  select r.* from jsonb_array_elements(o.kept_lines) k,
    lateral jsonb_populate_record(null::public.zepto_cart_lines, k || jsonb_build_object('id', gen_random_uuid(), 'order_id', o.id, 'removed_at', null,
      'list_row', (select s.id from public.shopping_items s where s.id = (k ->> 'list_row')::uuid))) r;

  for l in select * from public.zepto_cart_lines x where x.household_id = o.household_id and x.order_id is null and x.removed_at is null for update loop
    select sum((k ->> 'quantity')::int) into v_bought from jsonb_array_elements(o.kept_lines) k where k ->> 'variant_id' = l.variant_id;
    if v_bought is null then
      -- Another pack picked since for the same thing on the list: that thing is bought now.
      continue when l.list_row is null or not exists (select 1 from jsonb_array_elements(o.kept_lines) k where k ->> 'list_row' = l.list_row::text);
      v_left := 0;
    else
      v_left := greatest(l.quantity - v_bought, 0);
    end if;
    update public.zepto_cart_lines x set quantity = greatest(v_left, 1), removed_at = case when v_left = 0 then now() end where x.id = l.id;
    v_changed := v_changed || (to_jsonb(l) || jsonb_build_object('quantity', v_left));
  end loop;
  update private.zepto_connections set quote = null where household_id = o.household_id;

  -- From here it is any order whose money arrives: the list, the kitchen and the notice follow.
  update public.zepto_orders set status = 'awaiting_payment', watch_until = null, kept_lines = null where id = o.id;
  perform public.zepto_srv_order_status(o.id, 'paid', p_zepto_status);
  return jsonb_build_object('total_paise', o.total_paise, 'changed', v_changed);
end;
$$;

create or replace function public.zepto_srv_expire_orders(p_checked uuid[] default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare r record;
begin
  for r in select id from public.zepto_orders where status = 'awaiting_payment'
             and ((created_at < now() - interval '30 minutes' and id = any (p_checked)) or created_at < now() - interval '2 hours') loop
    perform public.zepto_srv_order_drop(r.id, 'Not paid in time');
  end loop;
end;
$$;

revoke execute on function public.zepto_srv_order_drop(uuid, text), public.zepto_srv_orders_dropped(uuid), public.zepto_srv_late_paid(uuid, text), public.zepto_srv_expire_orders(uuid[]) from public, anon, authenticated;
grant execute on function public.zepto_srv_order_drop(uuid, text), public.zepto_srv_orders_dropped(uuid), public.zepto_srv_late_paid(uuid, text), public.zepto_srv_expire_orders(uuid[]) to service_role;

-- Who placed it, so that looking at the cart never takes away an order someone else is paying.
create or replace function private.zepto_order_json(o public.zepto_orders)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'total_paise', o.total_paise, 'bill', o.bill, 'pay_link', o.pay_link,
    'placed_by', o.placed_by_name, 'placed_by_id', o.placed_by, 'created_at', o.created_at, 'paid_at', o.paid_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', l.product_name, 'pack', l.pack, 'quantity', l.quantity, 'price_paise', l.price_paise,
                                                           'wanted', l.wanted, 'list_row', l.list_row) order by l.created_at)
                       from public.zepto_cart_lines l where l.order_id = o.id), '[]'::jsonb));
$$;

-- The same as before, but "order" is the one being paid, else the last one paid: an order that was
-- put back is over, and must not hide an earlier one whose money came late.
create or replace function public.zepto_facts(p_household uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare c private.zepto_connections;
begin
  perform private.require_member(p_household);
  select * into c from private.zepto_connections where household_id = p_household;
  return jsonb_build_object(
    'connected', c.household_id is not null,
    'needs_signin', coalesce(c.needs_signin, false),
    'address_label', c.address_label,
    'has_address', c.address_id is not null,
    'connected_by', private.member_name(c.connected_by),
    'lines', private.zepto_open_lines(p_household),
    'usuals', public.zepto_srv_usuals(p_household),
    'quote', case when c.quote is not null and (c.quote ->> 'at')::timestamptz > now() - interval '10 minutes' then c.quote end,
    'order', (select private.zepto_order_json(o) from public.zepto_orders o
              where o.household_id = p_household and o.created_at > now() - interval '24 hours' and o.status <> 'failed'
              order by (o.status = 'awaiting_payment') desc, coalesce(o.paid_at, o.created_at) desc limit 1),
    'orders', coalesce((select jsonb_agg(private.zepto_order_json(o) order by o.created_at desc)
                        from public.zepto_orders o
                        where o.household_id = p_household and o.status = 'paid' and o.created_at > now() - interval '62 days'), '[]'::jsonb)
  );
end;
$$;
