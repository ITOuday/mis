-- P1b: inventory, orders, order items, the transactional email outbox and the admin
-- "mark as shipped" action.
-- Builds on 20261215120000_catalog_foundation.sql (applied). Does not modify it.
--
-- Security model
--   * Customers never write orders, items, inventory or the outbox directly. The only write path
--     is public.place_order(), a SECURITY DEFINER function executable by `authenticated` only.
--     It authenticates with auth.uid(), requires a verified email, recalculates every price from
--     the catalog, validates availability, reserves stock atomically and snapshots SKU/name/price.
--   * Customers can read only their own orders, items and email status (row-local customer_id).
--     Only active `admin` staff can read other customers' orders and contact details, and only
--     they can run public.mark_order_shipped() (checked in the database, not in the browser).
--   * The public sees stock as a band (product_variants.stock_status), never exact quantities.
--   * The email outbox is claimed/completed only by `service_role` (the Edge Function), so a
--     each email (order confirmation, shipped notice) is sent at most once per order even when
--     the client retries.

-- ---------------------------------------------------------------- inventory
create type public.stock_status as enum ('in_stock', 'low_stock', 'out_of_stock');
create type public.stock_movement_kind as enum ('adjustment', 'reservation', 'release', 'shipment');

alter table public.product_variants
  add column stock_status public.stock_status not null default 'out_of_stock';

create table public.inventory_levels (
  variant_id          uuid primary key references public.product_variants (id) on delete restrict,
  on_hand             integer not null default 0 check (on_hand >= 0),
  reserved            integer not null default 0 check (reserved >= 0),
  low_stock_threshold integer check (low_stock_threshold >= 0),
  updated_at          timestamptz not null default now(),
  constraint inventory_levels_reserved_within_on_hand check (reserved <= on_hand)
);

-- ---------------------------------------------------------------- orders
create type public.order_status as enum ('placed', 'shipped');
create type public.order_email_kind as enum ('confirmation', 'shipped');
create type public.email_delivery_status as enum ('pending', 'sending', 'sent', 'failed');

create sequence public.order_number_seq;

create table public.orders (
  id                  uuid primary key default gen_random_uuid(),
  order_number        text not null unique,
  customer_id         uuid not null references auth.users (id) on delete restrict,
  status              public.order_status not null default 'placed',
  currency            text not null default 'LYD' check (currency = 'LYD'),
  item_count          integer not null check (item_count > 0),
  subtotal_lyd        numeric(12,3) not null check (subtotal_lyd >= 0),
  -- Delivery and tax treatment are not decided yet, so the total equals the subtotal for now.
  total_lyd           numeric(12,3) not null check (total_lyd = subtotal_lyd),
  contact_name        text not null check (char_length(btrim(contact_name)) between 2 and 150),
  contact_email       text not null check (char_length(contact_email) <= 254
                                           and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  contact_phone       text not null check (char_length(btrim(contact_phone)) between 6 and 40),
  company             text check (company is null or char_length(company) <= 150),
  delivery_city       text not null check (char_length(btrim(delivery_city)) between 2 and 80),
  delivery_address    text not null check (char_length(btrim(delivery_address)) between 8 and 500),
  notes               text check (notes is null or char_length(notes) <= 1000),
  locale              text not null default 'en' check (locale in ('en', 'ar')),
  idempotency_key     uuid not null,
  request_fingerprint text not null,
  placed_at           timestamptz not null default now(),
  -- Set only by public.mark_order_shipped() after an admin confirms the order was dispatched.
  shipped_at          timestamptz,
  shipped_by          uuid references auth.users (id) on delete restrict,
  shipping_carrier    text check (shipping_carrier is null or char_length(shipping_carrier) between 1 and 80),
  tracking_number     text check (tracking_number is null or char_length(tracking_number) between 1 and 120),
  tracking_url        text check (tracking_url is null
                                  or (char_length(tracking_url) <= 500 and tracking_url ~ '^https://[^[:space:]]+$')),
  updated_at          timestamptz not null default now(),
  constraint orders_shipped_consistent check (
    (status = 'shipped') = (shipped_at is not null) and (shipped_at is null) = (shipped_by is null)),
  constraint orders_customer_idempotency_key unique (customer_id, idempotency_key),
  constraint orders_id_customer_key unique (id, customer_id)
);
create index orders_customer_idx on public.orders (customer_id, placed_at desc);
create index orders_placed_at_idx on public.orders (placed_at desc);

create table public.order_items (
  order_id        uuid not null,
  customer_id     uuid not null,
  line_no         smallint not null check (line_no > 0),
  variant_id      uuid not null references public.product_variants (id) on delete restrict,
  product_id      uuid not null references public.products (id) on delete restrict,
  -- Snapshots: what the customer bought, as it was when the order was placed.
  sku             text not null,
  product_name_en text not null,
  product_name_ar text not null,
  unit_price_lyd  numeric(12,3) not null check (unit_price_lyd >= 0),
  quantity        integer not null check (quantity > 0),
  line_total_lyd  numeric(12,3) generated always as (unit_price_lyd * quantity) stored,
  primary key (order_id, line_no),
  constraint order_items_order_fk foreign key (order_id, customer_id)
    references public.orders (id, customer_id) on delete restrict
);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.stock_movements (
  id             bigint generated always as identity primary key,
  variant_id     uuid not null references public.product_variants (id) on delete restrict,
  kind           public.stock_movement_kind not null,
  on_hand_delta  integer not null default 0,
  reserved_delta integer not null default 0,
  order_id       uuid references public.orders (id) on delete restrict,
  note           text check (note is null or char_length(note) <= 500),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  constraint stock_movements_nonzero check (on_hand_delta <> 0 or reserved_delta <> 0)
);
create index stock_movements_variant_idx on public.stock_movements (variant_id, created_at);
create index stock_movements_order_idx on public.stock_movements (order_id) where order_id is not null;

create table public.order_emails (
  order_id            uuid not null,
  kind                public.order_email_kind not null,
  customer_id         uuid not null,
  recipient           text not null,
  status              public.email_delivery_status not null default 'pending',
  attempts            smallint not null default 0 check (attempts >= 0),
  last_attempt_at     timestamptz,
  sent_at             timestamptz,
  provider_message_id text,
  last_error          text check (last_error is null or char_length(last_error) <= 500),
  created_at          timestamptz not null default now(),
  primary key (order_id, kind),
  constraint order_emails_order_fk foreign key (order_id, customer_id)
    references public.orders (id, customer_id) on delete restrict,
  constraint order_emails_sent_consistent check ((status = 'sent') = (sent_at is not null))
);

-- ---------------------------------------------------------------- triggers
create trigger set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- Keeps the public stock band in step with inventory. SECURITY DEFINER so it works whoever changes
-- inventory (place_order or, later, staff). Trigger functions cannot be called directly.
create function app_private.sync_variant_stock_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.stock_status;
begin
  v_status := case
    when new.on_hand - new.reserved <= 0 then 'out_of_stock'
    when new.low_stock_threshold is not null
         and new.on_hand - new.reserved <= new.low_stock_threshold then 'low_stock'
    else 'in_stock'
  end;
  update public.product_variants
     set stock_status = v_status
   where id = new.variant_id and stock_status is distinct from v_status;
  return new;
end $$;
revoke all on function app_private.sync_variant_stock_status() from public;
create trigger sync_variant_stock_status after insert or update on public.inventory_levels
  for each row execute function app_private.sync_variant_stock_status();

-- stock_movements is an append-only ledger.
create function app_private.reject_ledger_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '42501', message = 'stock_movements is append-only';
end $$;
revoke all on function app_private.reject_ledger_change() from public;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function app_private.reject_ledger_change();

-- ---------------------------------------------------------------- place_order
-- Errors use SQLSTATE P0001 with a stable machine-readable message and, where useful, a detail
-- (field name or SKU). Exact stock quantities are never returned.
create function public.place_order(p_items jsonb, p_contact jsonb, p_idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid       uuid := auth.uid();
  v_email     text;
  v_items     jsonb;
  v_contact   jsonb;
  v_fp        text;
  v_existing  record;
  v_line      record;
  v_lines     jsonb := '[]';
  v_line_no   integer := 0;
  v_subtotal  numeric(12,3) := 0;
  v_count     integer := 0;
  v_order_id  uuid := gen_random_uuid();
  v_number    text;
  v_field     text;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  select u.email into v_email from auth.users u
   where u.id = v_uid and u.email_confirmed_at is not null and u.email is not null;
  if v_email is null then
    raise exception using errcode = '42501', message = 'email_not_verified';
  end if;
  if p_idempotency_key is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'idempotency_key';
  end if;

  -- Items: 1..50 lines of {variant_id, quantity}; duplicates are merged.
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using errcode = 'P0001', message = 'invalid_items';
  end if;
  begin
    select jsonb_agg(jsonb_build_object('variant_id', s.variant_id, 'quantity', s.quantity)
                     order by s.variant_id)
      into v_items
      from (select (e ->> 'variant_id')::uuid as variant_id, sum((e ->> 'quantity')::integer) as quantity
              from jsonb_array_elements(p_items) e
             group by 1) s;
  exception when others then
    raise exception using errcode = 'P0001', message = 'invalid_items';
  end;
  if exists (select 1 from jsonb_to_recordset(v_items) as i(variant_id uuid, quantity integer)
              where i.variant_id is null or i.quantity is null or i.quantity not between 1 and 10000) then
    raise exception using errcode = 'P0001', message = 'invalid_items';
  end if;

  -- Contact and delivery details.
  if p_contact is null or jsonb_typeof(p_contact) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_contact', detail = 'contact';
  end if;
  v_contact := jsonb_build_object(
    'name',    btrim(coalesce(p_contact ->> 'name', '')),
    'email',   lower(btrim(coalesce(p_contact ->> 'email', ''))),
    'phone',   btrim(coalesce(p_contact ->> 'phone', '')),
    'company', nullif(btrim(coalesce(p_contact ->> 'company', '')), ''),
    'city',    btrim(coalesce(p_contact ->> 'city', '')),
    'address', btrim(coalesce(p_contact ->> 'address', '')),
    'notes',   nullif(btrim(coalesce(p_contact ->> 'notes', '')), ''),
    'locale',  coalesce(nullif(btrim(coalesce(p_contact ->> 'locale', '')), ''), 'en'));
  v_field := case
    when char_length(v_contact ->> 'name') not between 2 and 150 then 'name'
    when char_length(v_contact ->> 'email') > 254
      or (v_contact ->> 'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then 'email'
    when char_length(v_contact ->> 'phone') not between 6 and 40 then 'phone'
    when char_length(coalesce(v_contact ->> 'company', '')) > 150 then 'company'
    when char_length(v_contact ->> 'city') not between 2 and 80 then 'city'
    when char_length(v_contact ->> 'address') not between 8 and 500 then 'address'
    when char_length(coalesce(v_contact ->> 'notes', '')) > 1000 then 'notes'
    when (v_contact ->> 'locale') not in ('en', 'ar') then 'locale'
  end;
  if v_field is not null then
    raise exception using errcode = 'P0001', message = 'invalid_contact', detail = v_field;
  end if;

  -- Idempotency: one order per (customer, key). Concurrent calls with the same key serialise here.
  v_fp := md5(jsonb_build_object('items', v_items, 'contact', v_contact)::text);
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_idempotency_key::text, 0));
  select o.id, o.order_number, o.status, o.total_lyd, o.request_fingerprint into v_existing
    from public.orders o where o.customer_id = v_uid and o.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.request_fingerprint <> v_fp then
      raise exception using errcode = 'P0001', message = 'idempotency_key_reused';
    end if;
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
                              'status', v_existing.status, 'total_lyd', v_existing.total_lyd,
                              'created', false);
  end if;

  -- Price, availability and atomic stock reservation. Rows are locked in variant_id order so
  -- concurrent orders cannot deadlock or oversell: the conditional UPDATE re-checks availability
  -- after any competing transaction commits.
  for v_line in
    select i.variant_id, i.quantity, v.id as found_id, v.is_public, v.sku, v.price_lyd, v.min_order_qty,
           v.product_id, p.name_en, p.name_ar
      from jsonb_to_recordset(v_items) as i(variant_id uuid, quantity integer)
      left join public.product_variants v on v.id = i.variant_id
      left join public.products p on p.id = v.product_id
     order by i.variant_id
  loop
    if v_line.found_id is null or not v_line.is_public then
      raise exception using errcode = 'P0001', message = 'product_unavailable', detail = v_line.variant_id::text;
    end if;
    if v_line.quantity < v_line.min_order_qty then
      raise exception using errcode = 'P0001', message = 'below_min_order_qty', detail = v_line.sku;
    end if;
    update public.inventory_levels l
       set reserved = l.reserved + v_line.quantity, updated_at = now()
     where l.variant_id = v_line.variant_id and l.on_hand - l.reserved >= v_line.quantity;
    if not found then
      raise exception using errcode = 'P0001', message = 'insufficient_stock', detail = v_line.sku;
    end if;
    v_line_no := v_line_no + 1;
    v_count := v_count + v_line.quantity;
    v_subtotal := v_subtotal + v_line.price_lyd * v_line.quantity;
    v_lines := v_lines || jsonb_build_object(
      'line_no', v_line_no, 'variant_id', v_line.variant_id, 'product_id', v_line.product_id,
      'sku', v_line.sku, 'name_en', v_line.name_en, 'name_ar', v_line.name_ar,
      'unit_price_lyd', v_line.price_lyd, 'quantity', v_line.quantity);
  end loop;

  v_number := 'MIS-' || to_char(nextval('public.order_number_seq'), 'FM000000');
  insert into public.orders (id, order_number, customer_id, item_count, subtotal_lyd, total_lyd,
                             contact_name, contact_email, contact_phone, company, delivery_city,
                             delivery_address, notes, locale, idempotency_key, request_fingerprint)
  values (v_order_id, v_number, v_uid, v_count, v_subtotal, v_subtotal,
          v_contact ->> 'name', v_contact ->> 'email', v_contact ->> 'phone', v_contact ->> 'company',
          v_contact ->> 'city', v_contact ->> 'address', v_contact ->> 'notes', v_contact ->> 'locale',
          p_idempotency_key, v_fp);

  insert into public.order_items (order_id, customer_id, line_no, variant_id, product_id, sku,
                                  product_name_en, product_name_ar, unit_price_lyd, quantity)
  select v_order_id, v_uid, l.line_no, l.variant_id, l.product_id, l.sku, l.name_en, l.name_ar,
         l.unit_price_lyd, l.quantity
    from jsonb_to_recordset(v_lines) as l(line_no smallint, variant_id uuid, product_id uuid, sku text,
                                          name_en text, name_ar text, unit_price_lyd numeric, quantity integer);

  insert into public.stock_movements (variant_id, kind, reserved_delta, order_id, created_by)
  select l.variant_id, 'reservation', l.quantity, v_order_id, v_uid
    from jsonb_to_recordset(v_lines) as l(variant_id uuid, quantity integer);

  -- The confirmation goes to the verified account email, never to a typed-in address.
  insert into public.order_emails (order_id, kind, customer_id, recipient)
  values (v_order_id, 'confirmation', v_uid, v_email);

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'status', 'placed',
                            'total_lyd', v_subtotal, 'created', true);
end $$;
revoke all on function public.place_order(jsonb, jsonb, uuid) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, uuid) to authenticated;


-- ---------------------------------------------------------------- admin: mark as shipped
-- The only admin write action. Callable by `authenticated`, but it acts only for an active `admin`
-- staff member (public.staff_members, checked here, never a client flag or user_metadata).
-- The caller must confirm the order was physically dispatched (p_dispatched = true).
-- Idempotent: a repeat call on a shipped order changes nothing and returns changed = false, so a
-- retry of a failed notification never repeats the status change, stock movement or email job.
-- Converts the order's stock reservation into a shipment (on_hand and reserved both decrease).
create function public.mark_order_shipped(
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
  if v_order.status = 'shipped' then
    return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                              'status', 'shipped', 'shipped_at', v_order.shipped_at, 'changed', false);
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
revoke all on function public.mark_order_shipped(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.mark_order_shipped(uuid, boolean, text, text, text) to authenticated;

-- ---------------------------------------------------------------- email outbox (service_role only)
-- Claim one email of an order for sending. Returns {state: 'claimed', email: {...}} exactly once
-- per successful send; otherwise 'already_sent', 'in_progress', 'gave_up' or 'not_found'.
-- A claim left in 'sending' for over 5 minutes (crashed sender) can be reclaimed.
create function public.claim_order_email(p_order_id uuid, p_kind public.order_email_kind)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_row public.order_emails;
begin
  update public.order_emails e
     set status = 'sending', attempts = e.attempts + 1, last_attempt_at = now()
   where e.order_id = p_order_id and e.kind = p_kind
     and e.attempts < 8
     and (e.status in ('pending', 'failed')
          or (e.status = 'sending' and e.last_attempt_at < now() - interval '5 minutes'))
  returning * into v_row;

  if not found then
    select * into v_row from public.order_emails e where e.order_id = p_order_id and e.kind = p_kind;
    return jsonb_build_object('state', case
      when not found then 'not_found'
      when v_row.status = 'sent' then 'already_sent'
      when v_row.status = 'sending' then 'in_progress'
      else 'gave_up' end);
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
        'shipped_at', o.shipped_at, 'shipping_carrier', o.shipping_carrier,
        'tracking_number', o.tracking_number, 'tracking_url', o.tracking_url,
        'items', (select jsonb_agg(jsonb_build_object(
                    'sku', i.sku, 'name_en', i.product_name_en, 'name_ar', i.product_name_ar,
                    'quantity', i.quantity, 'unit_price_lyd', i.unit_price_lyd,
                    'line_total_lyd', i.line_total_lyd) order by i.line_no)
                    from public.order_items i where i.order_id = o.id))
      from public.orders o where o.id = p_order_id));
end $$;

create function public.complete_order_email(
  p_order_id uuid, p_kind public.order_email_kind, p_sent boolean,
  p_provider_message_id text default null, p_error text default null)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.order_emails e
     set status = case when p_sent then 'sent'::public.email_delivery_status else 'failed' end,
         sent_at = case when p_sent then now() end,
         provider_message_id = case when p_sent then left(p_provider_message_id, 200) else e.provider_message_id end,
         last_error = case when p_sent then null else left(coalesce(p_error, 'unknown error'), 500) end
   where e.order_id = p_order_id and e.kind = p_kind and e.status = 'sending';
end $$;

revoke all on function public.claim_order_email(uuid, public.order_email_kind) from public, anon, authenticated;
revoke all on function public.complete_order_email(uuid, public.order_email_kind, boolean, text, text) from public, anon, authenticated;
grant execute on function public.claim_order_email(uuid, public.order_email_kind) to service_role;
grant execute on function public.complete_order_email(uuid, public.order_email_kind, boolean, text, text) to service_role;

-- ---------------------------------------------------------------- grants
revoke all on public.inventory_levels, public.stock_movements, public.orders, public.order_items,
              public.order_emails from anon, authenticated, service_role;
revoke all on sequence public.order_number_seq from anon, authenticated, service_role;

grant select on public.orders, public.order_items, public.order_emails to authenticated;
grant select on public.inventory_levels, public.stock_movements to authenticated;   -- RLS: staff only

grant select on public.orders, public.order_items to service_role;
grant select, update on public.order_emails to service_role;

-- ---------------------------------------------------------------- row level security
alter table public.inventory_levels enable row level security;
alter table public.stock_movements  enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;
alter table public.order_emails     enable row level security;

create policy orders_read_own on public.orders for select to authenticated
  using (customer_id = (select auth.uid()));
create policy order_items_read_own on public.order_items for select to authenticated
  using (customer_id = (select auth.uid()));
create policy order_emails_read_own on public.order_emails for select to authenticated
  using (customer_id = (select auth.uid()));

-- Customer details are visible to admins only (not catalog managers).
create policy orders_admin_read on public.orders for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));
create policy order_items_admin_read on public.order_items for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));
create policy order_emails_admin_read on public.order_emails for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));
create policy inventory_staff_read on public.inventory_levels for select to authenticated
  using ((select app_private.has_staff_role('{admin,catalog_manager}')));
create policy stock_movements_staff_read on public.stock_movements for select to authenticated
  using ((select app_private.has_staff_role('{admin,catalog_manager}')));
