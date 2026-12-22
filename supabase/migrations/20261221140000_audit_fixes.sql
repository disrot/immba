-- Close the remaining checkout, campus-order, and office-list gaps.
-- Apply this after the earlier migrations. Do not re-run the prototype schema files afterward.

alter table public.email_outbox drop constraint if exists email_outbox_status_check;
alter table public.email_outbox add constraint email_outbox_status_check
  check (status in ('pending', 'sending', 'sent', 'failed'));

create table if not exists app_private.analytics_hits (
  visitor_key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (visitor_key, window_start)
);
revoke all on app_private.analytics_hits from public, anon, authenticated;

drop policy if exists profiles_select_staff on public.profiles;
create policy profiles_select_staff on public.profiles
  for select using (
    auth.uid() = id
    or app_private.current_role() = 'super_admin'
  );

create or replace function public.office_list_profiles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform app_private.require_page('access');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'email', p.email,
      'display_name', p.display_name,
      'role', p.role,
      'intent', p.intent,
      'pages', p.pages,
      'created_at', p.created_at
    ) order by p.created_at desc)
    from public.profiles p
  ), '[]'::jsonb);
end;
$$;

create or replace function public.analytics_ingest(p_events jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  accepted integer := 0;
  path text;
  kind text;
  visitor text;
  enabled boolean;
  bucket timestamptz := date_trunc('minute', now());
  seen integer;
begin
  select f.enabled into enabled from public.feature_flags f where f.key = 'analytics';
  if coalesce(enabled, false) = false then
    return 0;
  end if;
  if jsonb_typeof(p_events) <> 'array' then
    raise exception 'Expected an array';
  end if;
  for item in select * from jsonb_array_elements(p_events) limit 20
  loop
    path := left(regexp_replace(coalesce(item->>'path', ''), '[?#].*$', ''), 120);
    kind := case when item->>'event_type' = 'beat' then 'beat' else 'view' end;
    visitor := left(regexp_replace(coalesce(item->>'visitor_key', ''), '[^a-zA-Z0-9-]', '', 'g'), 80);
    if path = '' or visitor = '' or path ~ '@' or visitor ~ '@' then
      continue;
    end if;
    insert into app_private.analytics_hits (visitor_key, window_start, hits)
    values (visitor, bucket, 1)
    on conflict (visitor_key, window_start) do update
      set hits = app_private.analytics_hits.hits + 1
    returning hits into seen;
    if seen > 40 then
      continue;
    end if;
    insert into app_private.analytics_events (path, event_type, referrer_host, lang, device, os_family, country, visitor_key)
    values (
      path, kind,
      left(regexp_replace(coalesce(item->>'referrer_host', ''), '[^a-zA-Z0-9.-]', '', 'g'), 120),
      case when item->>'lang' = 'zh' then 'zh' else 'en' end,
      case when item->>'device' in ('Mobile', 'Tablet', 'Desktop') then item->>'device' else 'Desktop' end,
      left(regexp_replace(coalesce(item->>'os_family', ''), '[^A-Za-z]', '', 'g'), 20),
      left(regexp_replace(coalesce(item->>'country', ''), '[^A-Za-z ]', '', 'g'), 40),
      visitor
    );
    insert into app_private.analytics_daily (day, path, views, beats)
    values ((timezone('Asia/Taipei', now()))::date, path, case when kind = 'view' then 1 else 0 end, case when kind = 'beat' then 1 else 0 end)
    on conflict (day, path) do update set
      views = app_private.analytics_daily.views + excluded.views,
      beats = app_private.analytics_daily.beats + excluded.beats;
    accepted := accepted + 1;
  end loop;
  delete from app_private.analytics_hits where window_start < now() - interval '2 hours';
  return accepted;
end;
$$;

create or replace function public.checkout_prepare()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  enabled boolean;
  cart public.carts;
  item record;
  total integer := 0;
  line jsonb;
  lines jsonb := '[]'::jsonb;
  open_intent public.checkout_intents;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select f.enabled into enabled from public.feature_flags f where f.key = 'checkout';
  if coalesce(enabled, false) = false then
    raise exception 'Checkout is not live yet';
  end if;
  select * into open_intent
  from public.checkout_intents
  where buyer_id = auth.uid()
    and created_at > now() - interval '30 minutes'
    and stripe_session_id is null
  order by created_at desc
  limit 1;
  if found then
    return jsonb_build_object(
      'cart_id', open_intent.cart_id,
      'currency', open_intent.currency,
      'amount_total', open_intent.amount_total,
      'lines', open_intent.lines,
      'intent_id', open_intent.id
    );
  end if;
  select * into cart from public.carts where buyer_id = auth.uid() and status = 'active' for update;
  if not found then raise exception 'Cart is empty'; end if;
  for item in
    select i.quantity, l.id, l.title, l.unit_amount, l.currency, l.inventory_on_hand, l.inventory_reserved, l.seller_id
    from public.cart_items i
    join public.listings l on l.id = i.listing_id
    where i.cart_id = cart.id
    for update of l
  loop
    if item.quantity > item.inventory_on_hand - item.inventory_reserved then
      raise exception 'Not enough inventory for %', item.title;
    end if;
    update public.listings set inventory_reserved = inventory_reserved + item.quantity where id = item.id;
    insert into public.inventory_reservations (listing_id, buyer_id, quantity, expires_at)
    values (item.id, auth.uid(), item.quantity, now() + interval '30 minutes');
    total := total + item.unit_amount * item.quantity;
    line := jsonb_build_object('listing_id', item.id, 'title', item.title, 'quantity', item.quantity, 'unit_amount', item.unit_amount, 'currency', item.currency, 'seller_id', item.seller_id);
    lines := lines || jsonb_build_array(line);
  end loop;
  if total <= 0 then raise exception 'Cart is empty'; end if;
  insert into public.checkout_intents (buyer_id, cart_id, amount_total, currency, lines)
  values (auth.uid(), cart.id, total, 'twd', lines)
  returning * into open_intent;
  return jsonb_build_object('cart_id', cart.id, 'currency', 'twd', 'amount_total', total, 'lines', lines, 'intent_id', open_intent.id);
end;
$$;

create or replace function public.commerce_apply_stripe_event(p_id text, p_type text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing text;
  session_id text;
  buyer uuid;
  intent_id uuid;
  intent public.checkout_intents;
  paid integer;
  order_row public.orders;
  line jsonb;
  lines jsonb;
  released record;
begin
  if app_private.current_role() not in ('admin', 'super_admin') and auth.role() is distinct from 'service_role' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select id into existing from public.stripe_events where id = p_id;
  if existing is not null then
    return jsonb_build_object('duplicate', true);
  end if;
  insert into public.stripe_events (id, type, payload) values (p_id, p_type, p_payload);
  if p_type = 'checkout.session.completed' then
    if coalesce(p_payload #>> '{data,object,payment_status}', '') <> 'paid' then
      return jsonb_build_object('ok', false, 'reason', 'unpaid');
    end if;
    session_id := p_payload #>> '{data,object,id}';
    buyer := nullif(p_payload #>> '{data,object,metadata,buyer_id}', '')::uuid;
    intent_id := nullif(p_payload #>> '{data,object,metadata,intent_id}', '')::uuid;
    select * into intent from public.checkout_intents ci where ci.id = intent_id and ci.buyer_id = buyer;
    if intent.id is null then
      raise exception 'Checkout intent not found';
    end if;
    paid := coalesce((p_payload #>> '{data,object,amount_total}')::int, -1);
    if paid <> intent.amount_total then
      raise exception 'Paid amount does not match the checkout';
    end if;
    lines := intent.lines;
    if exists (select 1 from public.orders where stripe_session_id = session_id) then
      return jsonb_build_object('duplicate', true);
    end if;
    insert into public.orders (buyer_id, status, currency, amount_total, stripe_session_id, stripe_payment_intent)
    values (
      buyer,
      'paid',
      intent.currency,
      intent.amount_total,
      session_id,
      p_payload #>> '{data,object,payment_intent}'
    ) returning * into order_row;
    for line in select * from jsonb_array_elements(coalesce(lines, '[]'::jsonb))
    loop
      insert into public.order_items (order_id, listing_id, seller_id, title, quantity, unit_amount, currency)
      values (
        order_row.id,
        line->>'listing_id',
        nullif(line->>'seller_id', '')::uuid,
        coalesce(line->>'title', 'Item'),
        coalesce((line->>'quantity')::int, 1),
        coalesce((line->>'unit_amount')::int, 0),
        coalesce(line->>'currency', 'twd')
      );
      update public.listings
      set inventory_on_hand = greatest(inventory_on_hand - coalesce((line->>'quantity')::int, 1), 0),
          inventory_reserved = greatest(inventory_reserved - coalesce((line->>'quantity')::int, 1), 0)
      where id = line->>'listing_id';
      insert into public.settlement_ledger (seller_id, order_id, amount, currency, status)
      select nullif(line->>'seller_id', '')::uuid, order_row.id,
        coalesce((line->>'unit_amount')::int, 0) * coalesce((line->>'quantity')::int, 1),
        coalesce(line->>'currency', 'twd'), 'owed'
      where nullif(line->>'seller_id', '') is not null;
    end loop;
    insert into public.order_status_history (order_id, status, note) values (order_row.id, 'paid', 'Stripe checkout completed');
    update public.carts set status = 'checked_out', updated_at = now() where buyer_id = buyer and status = 'active';
    update public.inventory_reservations set status = 'consumed', order_id = order_row.id
    where buyer_id = buyer and status = 'held';
    update public.checkout_intents set stripe_session_id = session_id where id = intent.id;
    insert into public.email_outbox (to_email, template, payload)
    select u.email, 'order_paid', jsonb_build_object('order_id', order_row.id)
    from auth.users u where u.id = buyer and u.email is not null;
  elsif p_type = 'checkout.session.expired' then
    buyer := nullif(p_payload #>> '{data,object,metadata,buyer_id}', '')::uuid;
    for released in
      update public.inventory_reservations
      set status = 'released'
      where buyer_id = buyer and status = 'held'
      returning listing_id, quantity
    loop
      update public.listings
      set inventory_reserved = greatest(inventory_reserved - released.quantity, 0)
      where id = released.listing_id;
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'order_id', order_row.id);
end;
$$;

drop function if exists public.office_list_orders();
create or replace function public.office_list_orders(p_limit integer default 80, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app_private.require_page('orders');
  return coalesce((
    select jsonb_agg(to_jsonb(o) order by o.created_at desc)
    from (
      select * from public.orders
      order by created_at desc
      limit greatest(1, least(coalesce(p_limit, 80), 80))
      offset greatest(coalesce(p_offset, 0), 0)
    ) o
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.my_orders();
create or replace function public.my_orders(p_limit integer default 80, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('order', to_jsonb(o), 'items', (
      select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from public.order_items i where i.order_id = o.id
    )) order by o.created_at desc)
    from (
      select * from public.orders
      where buyer_id = auth.uid()
      order by created_at desc
      limit greatest(1, least(coalesce(p_limit, 80), 80))
      offset greatest(coalesce(p_offset, 0), 0)
    ) o
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.office_applications();
create or replace function public.office_applications(p_limit integer default 80, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform app_private.require_page('workflows');
  return coalesce((
    select jsonb_agg(to_jsonb(a) order by a.updated_at desc)
    from (
      select * from public.applications
      where status <> 'draft'
      order by updated_at desc
      limit greatest(1, least(coalesce(p_limit, 80), 80))
      offset greatest(coalesce(p_offset, 0), 0)
    ) a
  ), '[]'::jsonb);
end;
$$;

create or replace function public.c2c_pull()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if email = '' then
    return jsonb_build_object('orders', '[]'::jsonb, 'stock', '{}'::jsonb);
  end if;
  return jsonb_build_object(
    'orders', coalesce((
      select jsonb_agg(
        case
          when lower(buyer_email) = email and lower(seller_email) <> email
            then body - 'sellerEmail'
          else body
        end
        order by updated_at desc
      )
      from (
        select * from public.c2c_orders
        where lower(buyer_email) = email or (seller_email <> '' and lower(seller_email) = email)
        order by updated_at desc
        limit 80
      ) visible
    ), '[]'::jsonb),
    'stock', coalesce((
      select jsonb_object_agg(listing_id, jsonb_build_object('onHand', on_hand, 'purchased', purchased))
      from public.c2c_stock
    ), '{}'::jsonb)
  );
end;
$$;

create or replace function public.c2c_place(p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  buyer text := lower(coalesce(p_order ->> 'buyerEmail', ''));
  seller text := lower(coalesce(nullif(p_order ->> 'sellerEmail', ''), p_order ->> 'sellerId', ''));
  seller_user text := lower(coalesce(p_order ->> 'sellerUserId', ''));
  oid text := coalesce(p_order ->> 'id', '');
  looked text;
  line jsonb;
  inserted int := 0;
  stored jsonb;
begin
  if email = '' then
    raise exception 'Sign in before placing an order';
  end if;
  if buyer <> email or oid = '' then
    raise exception 'You can only place an order as yourself';
  end if;
  if position('@' in seller) = 0 then
    select lower(p.email) into looked
    from public.profiles p
    where p.id::text = coalesce(nullif(seller_user, ''), nullif(seller, ''))
      and coalesce(p.email, '') <> '';
    seller := coalesce(looked, '');
  end if;
  if seller = '' then
    select lower(p.email) into looked
    from jsonb_array_elements(coalesce(p_order -> 'items', '[]'::jsonb)) item
    join public.listings l on l.id::text = item ->> 'id'
    join public.profiles p on p.id = l.seller_id
    where coalesce(p.email, '') <> ''
    limit 1;
    seller := coalesce(looked, '');
  end if;
  stored := (p_order - 'sellerEmail' - 'status' - 'history')
    || jsonb_build_object(
      'buyerEmail', buyer,
      'status', 'waiting_payment',
      'history', jsonb_build_array(
        jsonb_build_object('status', 'placed', 'at', now()),
        jsonb_build_object('status', 'waiting_payment', 'at', now())
      )
    );
  insert into public.c2c_orders (id, buyer_email, seller_email, body)
  values (oid, buyer, seller, stored)
  on conflict (id) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  for line in select value from jsonb_array_elements(coalesce(p_order -> 'items', '[]'::jsonb))
  loop
    insert into public.c2c_stock (listing_id, purchased)
    values (line ->> 'id', greatest(1, coalesce((line ->> 'qty')::int, 1)))
    on conflict (listing_id) do update
      set purchased = public.c2c_stock.purchased + excluded.purchased,
          updated_at = now();
  end loop;
  insert into public.email_outbox (to_email, template, payload)
  values (
    buyer,
    'order_placed',
    jsonb_build_object('order_id', oid, 'note', 'Your order is saved. Open My orders to follow payment, hand-off, and completion.')
  );
  if seller <> '' then
    insert into public.email_outbox (to_email, template, payload)
    values (
      seller,
      'order_placed',
      jsonb_build_object('order_id', oid, 'note', 'A classmate placed an order. Confirm payment, then mark the hand-off.')
    );
  end if;
  return jsonb_build_object('ok', true, 'id', oid, 'status', 'waiting_payment');
end;
$$;

create or replace function public.c2c_advance(p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  oid text := coalesce(p_order ->> 'id', '');
  status text := coalesce(p_order ->> 'status', '');
  row public.c2c_orders;
  current_status text;
  allowed text;
  template text := 'order_updated';
  note text := 'Your order moved forward. Open My orders for the next step.';
  next_body jsonb;
begin
  if email = '' or oid = '' then
    raise exception 'Sign in before updating an order';
  end if;
  select * into row from public.c2c_orders where id = oid for update;
  if row.id is null then
    raise exception 'Order not found';
  end if;
  if lower(row.seller_email) <> email then
    raise exception 'You can only update orders that belong to you';
  end if;
  current_status := coalesce(row.body ->> 'status', '');
  allowed := case current_status
    when 'waiting_payment' then 'payment_confirmed'
    when 'payment_confirmed' then 'ready_to_ship'
    when 'ready_to_ship' then 'shipped'
    when 'shipped' then 'completed'
    else ''
  end;
  if status = '' or status <> allowed then
    raise exception 'That status change is not allowed';
  end if;
  next_body := row.body || jsonb_build_object(
    'status', status,
    'updatedAt', now(),
    'history', coalesce(row.body -> 'history', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('status', status, 'at', now()))
  );
  update public.c2c_orders
    set body = next_body,
        updated_at = now()
    where id = oid;
  if status = 'payment_confirmed' then
    template := 'payment_received';
    note := 'Payment received. The seller will arrange the campus hand-off. Open My orders for the next step.';
  elsif status = 'ready_to_ship' then
    template := 'ready_for_handoff';
    note := 'Your order is ready for campus hand-off. Open My orders to see where to meet.';
  elsif status = 'shipped' then
    template := 'shipping_notice';
    note := 'The seller marked the hand-off. Open My orders if you still need to confirm completion.';
  elsif status = 'completed' then
    template := 'order_completed';
    note := 'This order is complete.';
  end if;
  if row.buyer_email <> '' then
    insert into public.email_outbox (to_email, template, payload)
    values (
      row.buyer_email,
      template,
      jsonb_build_object('order_id', oid, 'status', status, 'note', note)
    );
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.c2c_hand(p_listing text, p_on_hand integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  owner text;
  listing_owner text;
begin
  if email = '' or coalesce(p_listing, '') = '' then
    raise exception 'Sign in before changing stock';
  end if;
  if p_on_hand < 0 then
    raise exception 'Quantity cannot be negative';
  end if;
  select lower(p.email) into listing_owner
  from public.listings l
  join public.profiles p on p.id = l.seller_id
  where l.id::text = p_listing;
  select lower(owner_email) into owner from public.c2c_stock where listing_id = p_listing;
  if listing_owner is not null and listing_owner <> '' and listing_owner <> email then
    raise exception 'You can only change listings you posted';
  end if;
  if (listing_owner is null or listing_owner = '') and owner is not null and owner <> '' and owner <> email then
    raise exception 'You can only change listings you posted';
  end if;
  if (listing_owner is null or listing_owner = '') and (owner is null or owner = '') and app_private.current_role() not in ('admin', 'super_admin') then
    raise exception 'You can only change listings you posted';
  end if;
  insert into public.c2c_stock (listing_id, on_hand, owner_email)
  values (p_listing, p_on_hand, email)
  on conflict (listing_id) do update
    set on_hand = excluded.on_hand,
        owner_email = case when public.c2c_stock.owner_email = '' then excluded.owner_email else public.c2c_stock.owner_email end,
        updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

drop function if exists public.c2c_office();
create or replace function public.c2c_office(p_limit integer default 80, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if app_private.current_role() not in ('admin', 'super_admin') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(body order by updated_at desc)
    from (
      select body, updated_at from public.c2c_orders
      order by updated_at desc
      limit greatest(1, least(coalesce(p_limit, 80), 80))
      offset greatest(coalesce(p_offset, 0), 0)
    ) page
  ), '[]'::jsonb);
end;
$$;

create or replace function public.market_seller_faces()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_object_agg(
      p.id::text,
      jsonb_build_object(
        'name', coalesce(nullif(trim(p.display_name), ''), 'Seller'),
        'photo', coalesce(p.portrait, '')
      )
    ),
    '{}'::jsonb
  )
  from public.profiles p
  where exists (
    select 1
    from public.listings l
    where l.seller_id = p.id
      and coalesce(l.removed, false) = false
  );
$$;

create or replace function public.market_create_listing(p_row jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  saved public.listings;
begin
  if app_private.current_role() not in ('marketplace', 'admin', 'super_admin') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  insert into public.listings (
    seller_id, title, title_zh, blurb, blurb_zh, format, price, unit_amount, currency,
    kind, tag, image_url, sold, removed, seller_seen, inventory_on_hand, listing_status, bumped
  ) values (
    auth.uid(),
    coalesce(nullif(p_row->>'title', ''), 'Listing'),
    coalesce(p_row->>'title_zh', ''),
    coalesce(p_row->>'blurb', ''),
    coalesce(p_row->>'blurb_zh', ''),
    coalesce(p_row->>'format', ''),
    coalesce((p_row->>'price')::numeric, 0),
    greatest(0, coalesce((p_row->>'unit_amount')::int, round(coalesce((p_row->>'price')::numeric, 0))::int)),
    'twd',
    coalesce(nullif(p_row->>'kind', ''), 'book'),
    coalesce(nullif(p_row->>'tag', ''), 'elective'),
    coalesce(p_row->>'image_url', ''),
    false, false, true,
    greatest(0, coalesce((p_row->>'inventory_on_hand')::int, 1)),
    'active',
    false
  )
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

create or replace function public.claim_email_outbox(p_limit integer default 20)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  return query
  update public.email_outbox o
  set status = 'sending'
  where o.id in (
    select e.id
    from public.email_outbox e
    where e.status = 'pending' and e.attempts < 5
    order by e.created_at
    limit greatest(1, least(coalesce(p_limit, 20), 20))
    for update skip locked
  )
  returning o.*;
end;
$$;

revoke all on function public.office_list_profiles() from public, anon;
grant execute on function public.office_list_profiles() to authenticated;
grant execute on function public.office_list_orders(integer, integer) to authenticated;
grant execute on function public.my_orders(integer, integer) to authenticated;
grant execute on function public.office_applications(integer, integer) to authenticated;
grant execute on function public.c2c_office(integer, integer) to authenticated;
revoke all on function public.claim_email_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_email_outbox(integer) to service_role;
