-- Cancel order and failed delivery attempts (P1d).
-- Builds on 20261216090000_order_delivery_payment_survey.sql (applied). Does not modify it.
--
--   * public.cancel_order(): admin only. Cancels an order that is not delivered yet, with a
--     reason and an explicit confirmation. An order that was not shipped releases its stock
--     reservation; for a shipped order the admin states whether the goods came back to stock
--     (on_hand is increased with a 'return' movement) or not (lost or damaged). The customer is
--     emailed. Unsent emails of the order are stopped. Repeat calls change nothing.
--   * public.record_failed_delivery(): admin only, shipped orders. Counts a failed delivery
--     attempt (optimistic check on the expected count makes retries safe) and emails the customer
--     after the first failure. The order stays shipped: deliver it later or cancel it.
--   * Staff notes are kept in public.order_events, readable by admins only (customers can read
--     their own order rows, so notes are not stored there).
--   * mark_order_shipped / mark_order_delivered now refuse a cancelled order (order_cancelled).

-- ---------------------------------------------------------------- types
alter type public.order_status add value if not exists 'cancelled';
alter type public.order_email_kind add value if not exists 'cancelled';
alter type public.order_email_kind add value if not exists 'delivery_failed';
alter type public.stock_movement_kind add value if not exists 'return';
create type public.order_cancel_reason as enum ('customer_request', 'delivery_failed', 'out_of_stock', 'other');
create type public.order_event_kind as enum ('delivery_failed', 'cancelled');

-- ---------------------------------------------------------------- orders
alter table public.orders
  add column delivery_attempts        smallint not null default 0 check (delivery_attempts between 0 and 50),
  add column last_delivery_attempt_at timestamptz,
  add column cancelled_at             timestamptz,
  add column cancelled_by             uuid,
  add column cancel_reason            public.order_cancel_reason,
  add column restocked                boolean;

-- New enum values cannot be used as literals in this transaction, so compare as text.
-- A cancelled order keeps its shipping details if it had shipped.
alter table public.orders drop constraint orders_shipped_consistent;
alter table public.orders
  add constraint orders_shipped_consistent check (
    (status::text <> 'placed' or shipped_at is null)
    and (status::text not in ('shipped', 'delivered') or shipped_at is not null)
    and (shipped_at is null) = (shipped_by is null)),
  add constraint orders_cancelled_consistent check (
    (status::text = 'cancelled') = (cancelled_at is not null)
    and (cancelled_at is null) = (cancelled_by is null)
    and (cancelled_at is null) = (cancel_reason is null)
    and (restocked is null or cancelled_at is not null)),
  add constraint orders_attempts_consistent check (
    (delivery_attempts = 0) = (last_delivery_attempt_at is null));

-- ---------------------------------------------------------------- staff notes (admin only)
create table public.order_events (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders (id) on delete restrict,
  kind        public.order_event_kind not null,
  note        text check (note is null or char_length(note) <= 500),
  created_by  uuid not null,
  created_at  timestamptz not null default now()
);
create index order_events_order_idx on public.order_events (order_id, created_at);
revoke all on public.order_events from anon, authenticated, service_role;
grant select on public.order_events to authenticated;
alter table public.order_events enable row level security;
create policy order_events_admin_read on public.order_events for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- admin: failed delivery attempt
create function public.record_failed_delivery(
  p_order_id uuid, p_expected_attempts integer, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_order record;
  v_email text;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_order_id is null or p_expected_attempts is null or p_expected_attempts < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception using errcode = 'P0001', message = 'invalid_note';
  end if;

  select o.id, o.order_number, o.customer_id, o.status::text as status, o.delivery_attempts,
         o.last_delivery_attempt_at
    into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_order.status = 'cancelled' then
    raise exception using errcode = 'P0001', message = 'order_cancelled';
  end if;
  if v_order.status <> 'shipped' then
    raise exception using errcode = 'P0001', message = 'order_not_shipped';
  end if;
  -- A retry of an attempt that was already recorded changes nothing.
  if v_order.delivery_attempts <> p_expected_attempts then
    return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                              'delivery_attempts', v_order.delivery_attempts,
                              'last_delivery_attempt_at', v_order.last_delivery_attempt_at,
                              'changed', false);
  end if;

  select u.email into v_email from auth.users u where u.id = v_order.customer_id;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'customer_email_missing';
  end if;

  update public.orders
     set delivery_attempts = delivery_attempts + 1, last_delivery_attempt_at = now()
   where id = v_order.id;
  insert into public.order_events (order_id, kind, note, created_by)
  values (v_order.id, 'delivery_failed', v_note, v_uid);
  -- The customer is emailed once, after the first failed attempt; the team follows up by phone.
  insert into public.order_emails (order_id, kind, customer_id, recipient)
  values (v_order.id, 'delivery_failed', v_order.customer_id, v_email)
  on conflict (order_id, kind) do nothing;

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                            'delivery_attempts', v_order.delivery_attempts + 1,
                            'last_delivery_attempt_at', now(), 'changed', true);
end $$;
revoke all on function public.record_failed_delivery(uuid, integer, text) from public, anon;
grant execute on function public.record_failed_delivery(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------- admin: cancel order
create function public.cancel_order(
  p_order_id uuid, p_reason public.order_cancel_reason, p_confirmed boolean,
  p_restock boolean default null, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_order record;
  v_email text;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_restocked boolean;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_order_id is null or p_reason is null then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  if p_confirmed is not true then
    raise exception using errcode = 'P0001', message = 'cancel_not_confirmed';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception using errcode = 'P0001', message = 'invalid_note';
  end if;

  select o.id, o.order_number, o.customer_id, o.status::text as status, o.cancelled_at
    into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_order.status = 'cancelled' then
    return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                              'status', 'cancelled', 'cancelled_at', v_order.cancelled_at,
                              'changed', false);
  end if;
  if v_order.status = 'delivered' then
    raise exception using errcode = 'P0001', message = 'order_already_delivered';
  end if;
  if p_reason = 'other' and v_note is null then
    raise exception using errcode = 'P0001', message = 'note_required';
  end if;
  if v_order.status = 'shipped' and p_restock is null then
    raise exception using errcode = 'P0001', message = 'restock_not_specified';
  end if;

  select u.email into v_email from auth.users u where u.id = v_order.customer_id;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'customer_email_missing';
  end if;

  if v_order.status = 'placed' then
    -- Not shipped: the reserved quantities become available again.
    update public.inventory_levels l
       set reserved = l.reserved - i.quantity, updated_at = now()
      from (select variant_id, sum(quantity)::integer as quantity
              from public.order_items where order_id = v_order.id group by variant_id) i
     where l.variant_id = i.variant_id;
    insert into public.stock_movements (variant_id, kind, reserved_delta, order_id, created_by)
    select variant_id, 'release', -sum(quantity)::integer, v_order.id, v_uid
      from public.order_items where order_id = v_order.id group by variant_id;
    v_restocked := true;
  elsif p_restock then
    -- Shipped and the goods came back: they are counted on hand again.
    update public.inventory_levels l
       set on_hand = l.on_hand + i.quantity, updated_at = now()
      from (select variant_id, sum(quantity)::integer as quantity
              from public.order_items where order_id = v_order.id group by variant_id) i
     where l.variant_id = i.variant_id;
    insert into public.stock_movements (variant_id, kind, on_hand_delta, order_id, created_by)
    select variant_id, 'return', sum(quantity)::integer, v_order.id, v_uid
      from public.order_items where order_id = v_order.id group by variant_id;
    v_restocked := true;
  else
    v_restocked := false;
  end if;

  update public.orders
     set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
         cancel_reason = p_reason, restocked = v_restocked
   where id = v_order.id;
  insert into public.order_events (order_id, kind, note, created_by)
  values (v_order.id, 'cancelled', v_note, v_uid);

  -- Stop any email that was not sent yet (for example a failed shipping notice being retried).
  update public.order_emails
     set attempts = 8, last_error = 'order cancelled'
   where order_id = v_order.id and status <> 'sent';
  insert into public.order_emails (order_id, kind, customer_id, recipient)
  values (v_order.id, 'cancelled', v_order.customer_id, v_email);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                            'status', 'cancelled', 'cancelled_at', now(),
                            'restocked', v_restocked, 'changed', true);
end $$;
revoke all on function public.cancel_order(uuid, public.order_cancel_reason, boolean, boolean, text) from public, anon;
grant execute on function public.cancel_order(uuid, public.order_cancel_reason, boolean, boolean, text) to authenticated;

-- ---------------------------------------------------------------- ship / deliver: refuse cancelled
create or replace function public.mark_order_shipped(
  p_order_id uuid, p_dispatched boolean,
  p_carrier text default null, p_tracking_number text default null, p_tracking_url text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_order    record;
  v_email    text;
  v_carrier  text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_tracking text := nullif(btrim(coalesce(p_tracking_number, '')), '');
  v_url      text := nullif(btrim(coalesce(p_tracking_url, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_order_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'order_id';
  end if;
  if p_dispatched is not true then
    raise exception using errcode = 'P0001', message = 'dispatch_not_confirmed';
  end if;
  if char_length(coalesce(v_carrier, '')) > 80 then
    raise exception using errcode = 'P0001', message = 'invalid_shipping', detail = 'carrier';
  end if;
  if char_length(coalesce(v_tracking, '')) > 120 then
    raise exception using errcode = 'P0001', message = 'invalid_shipping', detail = 'tracking_number';
  end if;
  if v_url is not null and (char_length(v_url) > 500 or v_url !~ '^https://[^[:space:]]+$') then
    raise exception using errcode = 'P0001', message = 'invalid_shipping', detail = 'tracking_url';
  end if;

  select o.id, o.order_number, o.customer_id, o.status, o.shipped_at into v_order
    from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_order.status::text = 'cancelled' then
    raise exception using errcode = 'P0001', message = 'order_cancelled';
  end if;
  if v_order.status <> 'placed' then
    return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                              'status', v_order.status, 'shipped_at', v_order.shipped_at, 'changed', false);
  end if;

  select u.email into v_email from auth.users u where u.id = v_order.customer_id;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'customer_email_missing';
  end if;

  update public.orders
     set status = 'shipped', shipped_at = now(), shipped_by = v_uid,
         shipping_carrier = v_carrier, tracking_number = v_tracking, tracking_url = v_url
   where id = v_order.id;

  update public.inventory_levels l
     set on_hand = l.on_hand - i.quantity, reserved = l.reserved - i.quantity, updated_at = now()
    from (select variant_id, sum(quantity)::integer as quantity
            from public.order_items where order_id = v_order.id group by variant_id) i
   where l.variant_id = i.variant_id;

  insert into public.stock_movements (variant_id, kind, on_hand_delta, reserved_delta, order_id, created_by)
  select variant_id, 'shipment', -sum(quantity)::integer, -sum(quantity)::integer, v_order.id, v_uid
    from public.order_items where order_id = v_order.id group by variant_id;

  -- The notice goes to the customer's account email, as the confirmation did.
  insert into public.order_emails (order_id, kind, customer_id, recipient)
  values (v_order.id, 'shipped', v_order.customer_id, v_email);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                            'status', 'shipped', 'shipped_at', now(), 'changed', true);
end $$;

create or replace function public.mark_order_delivered(
  p_order_id uuid, p_delivered boolean, p_payment_collected boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_order record;
  v_email text;
  v_delay interval;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_order_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'order_id';
  end if;
  if p_delivered is not true then
    raise exception using errcode = 'P0001', message = 'delivery_not_confirmed';
  end if;
  if p_payment_collected is not true then
    raise exception using errcode = 'P0001', message = 'payment_not_confirmed';
  end if;

  select o.id, o.order_number, o.customer_id, o.status::text as status, o.total_lyd, o.delivered_at
    into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'order_not_found';
  end if;
  if v_order.status = 'delivered' then
    return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                              'status', 'delivered', 'delivered_at', v_order.delivered_at, 'changed', false);
  end if;
  if v_order.status = 'cancelled' then
    raise exception using errcode = 'P0001', message = 'order_cancelled';
  end if;
  if v_order.status <> 'shipped' then
    raise exception using errcode = 'P0001', message = 'order_not_shipped';
  end if;

  select u.email into v_email from auth.users u where u.id = v_order.customer_id;
  if v_email is null then
    raise exception using errcode = 'P0001', message = 'customer_email_missing';
  end if;
  select coalesce((select s.value::interval from app_private.order_settings s where s.key = 'survey_delay'),
                  interval '2 days') into v_delay;

  update public.orders
     set status = 'delivered', delivered_at = now(), delivered_by = v_uid,
         payment_status = 'paid', paid_at = now(), amount_collected_lyd = v_order.total_lyd
   where id = v_order.id;

  insert into public.order_surveys (order_id, customer_id, token)
  values (v_order.id, v_order.customer_id,
          replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));

  insert into public.order_emails (order_id, kind, customer_id, recipient, send_after) values
    (v_order.id, 'delivered', v_order.customer_id, v_email, now()),
    (v_order.id, 'survey',    v_order.customer_id, v_email, now() + v_delay);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                            'status', 'delivered', 'delivered_at', now(), 'changed', true);
end $$;

-- ---------------------------------------------------------------- email payload: cancellation
create or replace function public.claim_order_email(p_order_id uuid, p_kind public.order_email_kind)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_row public.order_emails;
begin
  update public.order_emails e
     set status = 'sending', attempts = e.attempts + 1, last_attempt_at = now()
   where e.order_id = p_order_id and e.kind = p_kind
     and e.attempts < 8
     and e.send_after <= now()
     and (e.status in ('pending', 'failed')
          or (e.status = 'sending' and e.last_attempt_at < now() - interval '5 minutes'))
  returning * into v_row;

  if not found then
    select * into v_row from public.order_emails e where e.order_id = p_order_id and e.kind = p_kind;
    return jsonb_build_object('state', case
      when not found then 'not_found'
      when v_row.status = 'sent' then 'already_sent'
      when v_row.status = 'sending' and v_row.last_attempt_at >= now() - interval '5 minutes' then 'in_progress'
      when v_row.attempts >= 8 then 'gave_up'
      when v_row.send_after > now() then 'not_due'
      else 'in_progress' end);
  end if;

  return jsonb_build_object(
    'state', 'claimed',
    'email', (
      select jsonb_build_object(
        'kind', v_row.kind, 'order_id', o.id, 'order_number', o.order_number, 'locale', o.locale,
        'placed_at', o.placed_at, 'recipient', v_row.recipient, 'attempt', v_row.attempts,
        'contact_name', o.contact_name, 'company', o.company, 'contact_phone', o.contact_phone,
        'delivery_city', o.delivery_city, 'delivery_address', o.delivery_address,
        'subtotal_lyd', o.subtotal_lyd, 'total_lyd', o.total_lyd,
        'payment_method', o.payment_method, 'payment_status', o.payment_status,
        'amount_collected_lyd', o.amount_collected_lyd,
        'shipped_at', o.shipped_at, 'shipping_carrier', o.shipping_carrier,
        'tracking_number', o.tracking_number, 'tracking_url', o.tracking_url,
        'delivered_at', o.delivered_at,
        'cancelled_at', o.cancelled_at, 'cancel_reason', o.cancel_reason,
        'delivery_attempts', o.delivery_attempts,
        'survey_token', case when v_row.kind = 'survey'
                             then (select s.token from public.order_surveys s where s.order_id = o.id) end,
        'items', (select jsonb_agg(jsonb_build_object(
                    'sku', i.sku, 'name_en', i.product_name_en, 'name_ar', i.product_name_ar,
                    'quantity', i.quantity, 'unit_price_lyd', i.unit_price_lyd,
                    'line_total_lyd', i.line_total_lyd) order by i.line_no)
                    from public.order_items i where i.order_id = o.id))
      from public.orders o where o.id = p_order_id));
end $$;
