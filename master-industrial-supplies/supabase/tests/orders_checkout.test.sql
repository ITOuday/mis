-- pgTAP tests for orders, inventory, the email outbox and the admin shipped action
-- (supabase/migrations/20261215200000_orders_inventory_email.sql). Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(93);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('a0000000-0000-0000-0000-00000000000a', 'buyer-a@example.test', now()),
  ('b0000000-0000-0000-0000-00000000000b', 'buyer-b@example.test', now()),
  ('c0000000-0000-0000-0000-00000000000c', 'unverified@example.test', null),
  ('d0000000-0000-0000-0000-00000000000d', 'staff@example.test', now()),
  ('ad000000-0000-0000-0000-0000000000ad', 'admin@example.test', now()),
  ('ae000000-0000-0000-0000-0000000000ae', 'former-admin@example.test', now());
insert into staff_members (user_id, role) values ('d0000000-0000-0000-0000-00000000000d', 'catalog_manager');
insert into staff_members (user_id, role) values ('ad000000-0000-0000-0000-0000000000ad', 'admin');
insert into staff_members (user_id, role, is_active, revoked_at)
  values ('ae000000-0000-0000-0000-0000000000ae', 'admin', false, now());

insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select 'e0000000-0000-0000-0000-000000000001', id, is_public, 'fixture-active', 'Fixture active', 'منتج نشط', 'active', now()
  from categories where slug = 'hand-tools';
insert into products (id, category_id, category_is_public, slug, name_en, name_ar)
  select 'e0000000-0000-0000-0000-000000000002', id, is_public, 'fixture-draft', 'Fixture draft', 'مسودة'
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default, min_order_qty) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', true,  'FIX-STOCKED', 12.500, true, 1),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', true,  'FIX-NOINV',    5.000, false, 1),
  ('f0000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000002', false, 'FIX-DRAFT',    1.000, true, 1),
  ('f0000000-0000-0000-0000-000000000004', 'e0000000-0000-0000-0000-000000000001', true,  'FIX-MOQ',      2.000, false, 3);
insert into inventory_levels (variant_id, on_hand, low_stock_threshold) values
  ('f0000000-0000-0000-0000-000000000001', 5, 2),
  ('f0000000-0000-0000-0000-000000000003', 10, null),
  ('f0000000-0000-0000-0000-000000000004', 10, null);

-- ---------------------------------------------------------------- stock bands
select is((select stock_status::text from product_variants where sku = 'FIX-STOCKED'), 'in_stock', 'stocked variant is in_stock');
select is((select stock_status::text from product_variants where sku = 'FIX-NOINV'), 'out_of_stock', 'variant without inventory is out_of_stock');
select throws_ok($$ update inventory_levels set reserved = 6 where variant_id = 'f0000000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'reserved cannot exceed on_hand');

-- ---------------------------------------------------------------- anon
set local role anon;
select throws_ok($$ select place_order('[]', '{}', gen_random_uuid()) $$, '42501', null, 'anon cannot call place_order');
select throws_ok($$ select * from inventory_levels $$, '42501', null, 'anon cannot read inventory');
select throws_ok($$ select * from orders $$, '42501', null, 'anon cannot read orders');
select is((select stock_status::text from product_variants where sku = 'FIX-STOCKED'), 'in_stock', 'anon sees the stock band');
reset role;

-- ---------------------------------------------------------------- unverified customer
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-00000000000c","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Test","email":"t@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, '42501', 'email_not_verified', 'unverified accounts cannot order');
reset role;

-- ---------------------------------------------------------------- buyer A places an order
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
create temp table r (k text primary key, v jsonb);
grant all on r to authenticated, service_role, anon;
insert into r select 'first', place_order(
  '[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1,"price_lyd":0.001},
    {"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"  Buyer A  ","email":"typed-in@example.test","phone":"0910000000","company":"","city":"Tripoli","address":"Test street 1","notes":"Leave at gate"}',
  '11111111-1111-1111-1111-111111111111');
select is((select v ->> 'created' from r where k = 'first'), 'true', 'order is created');
select matches((select v ->> 'order_number' from r where k = 'first'), '^MIS-[0-9]{6}$', 'order number format');
select is((select count(*)::int from orders), 1, 'buyer sees their order');
select is((select total_lyd from orders), 25.000::numeric, 'total uses catalog price (client price ignored), merged lines');
select is((select item_count from orders), 2, 'duplicate lines are merged');
select is((select contact_name from orders), 'Buyer A', 'contact is trimmed');
select ok((select company is null from orders), 'blank company is stored as null');
select is((select count(*)::int from order_items), 1, 'one merged order line');
select results_eq($$ select sku, product_name_en, product_name_ar, unit_price_lyd, quantity, line_total_lyd from order_items $$,
                  $$ values ('FIX-STOCKED', 'Fixture active', 'منتج نشط', 12.500::numeric(12,3), 2, 25.000::numeric(12,3)) $$,
                  'item snapshots SKU, names, unit price and line total');
select is((select recipient from order_emails), 'buyer-a@example.test',
          'confirmation goes to the verified account email, not the typed-in address');
select is((select status::text from order_emails), 'pending', 'email starts pending');
select is((select count(*)::int from inventory_levels), 0, 'customers cannot read exact inventory (RLS returns no rows)');

-- Retry with the same key returns the same order and changes nothing.
insert into r select 'retry', place_order(
  '[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":2}]',
  '{"name":"Buyer A","email":"typed-in@example.test","phone":"0910000000","company":"","city":"Tripoli","address":"Test street 1","notes":"Leave at gate"}',
  '11111111-1111-1111-1111-111111111111');
select is((select v ->> 'created' from r where k = 'retry'), 'false', 'retry does not create a second order');
select is((select v ->> 'order_id' from r where k = 'retry'), (select v ->> 'order_id' from r where k = 'first'), 'retry returns the same order');
select is((select count(*)::int from orders), 1, 'still exactly one order');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":3}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   '11111111-1111-1111-1111-111111111111') $$,
                 'P0001', 'idempotency_key_reused', 'same key with a different cart is rejected');

-- Validation and availability errors leave no trace.
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":4}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'insufficient_stock', 'cannot reserve more than available (3 left)');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000002","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'insufficient_stock', 'variant without inventory cannot be ordered');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000003","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'product_unavailable', 'draft products cannot be ordered');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000009","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'product_unavailable', 'unknown variants cannot be ordered');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000004","quantity":2}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'below_min_order_qty', 'minimum order quantity is enforced');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":0}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_items', 'zero quantity is rejected');
select throws_ok($$ select place_order('[{"variant_id":"not-a-uuid","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_items', 'malformed variant ids are rejected');
select throws_ok($$ select place_order('[]', '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_items', 'an empty cart is rejected');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Buyer A","email":"not-an-email","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_contact', 'invalid contact email is rejected');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1","locale":"fr"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_contact', 'unsupported locale is rejected');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"short"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_contact', 'too-short address is rejected');
select is((select count(*)::int from orders), 1, 'failed attempts created no orders');

-- Customers cannot write orders, items, the outbox or inventory directly.
select throws_ok($$ insert into orders (order_number, customer_id, item_count, subtotal_lyd, total_lyd, contact_name, contact_email,
                    contact_phone, delivery_city, delivery_address, idempotency_key, request_fingerprint)
                    values ('MIS-999999', 'a0000000-0000-0000-0000-00000000000a', 1, 0, 0, 'X', 'x@example.test', '0910000000',
                    'Tripoli', 'Somewhere 1', gen_random_uuid(), 'x') $$, '42501', null, 'customers cannot insert orders');
select throws_ok($$ update orders set total_lyd = 0, subtotal_lyd = 0 $$, '42501', null, 'customers cannot change order totals');
select throws_ok($$ update order_emails set status = 'sent', sent_at = now() $$, '42501', null,
                 'customers cannot mark their email as sent');
select throws_ok($$ select claim_order_email((select order_id from order_emails), 'confirmation') $$, '42501', null,
                 'customers cannot claim the email job');
reset role;

-- ---------------------------------------------------------------- inventory effects (as owner)
select is((select reserved from inventory_levels where variant_id = 'f0000000-0000-0000-0000-000000000001'), 2,
          'exactly 2 units reserved after order + retry + failures');
select is((select stock_status::text from product_variants where sku = 'FIX-STOCKED'), 'in_stock', 'band is in_stock with 3 available');
select results_eq($$ select kind::text, reserved_delta from stock_movements
                      where variant_id in ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002',
                                           'f0000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000004') $$,
                  $$ values ('reservation', 2) $$,
                  'one reservation movement is recorded');
select throws_ok($$ update stock_movements set reserved_delta = 99 where variant_id = 'f0000000-0000-0000-0000-000000000001' $$, '42501', 'stock_movements is append-only',
                 'stock ledger cannot be edited');
select throws_ok($$ delete from stock_movements where variant_id = 'f0000000-0000-0000-0000-000000000001' $$, '42501', 'stock_movements is append-only', 'stock ledger cannot be deleted');
update product_variants set price_lyd = 99.000 where sku = 'FIX-STOCKED';
select is((select unit_price_lyd from order_items where order_id = (select (v ->> 'order_id')::uuid from r where k = 'first')), 12.500::numeric, 'later price changes do not alter the order snapshot');

-- ---------------------------------------------------------------- buyer B: isolation, sell-out
set local request.jwt.claims = '{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from orders) + (select count(*)::int from order_items)
          + (select count(*)::int from order_emails), 0, 'buyer B cannot see buyer A''s order data');
insert into r select 'b', place_order(
  '[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":3}]',
  '{"name":"Buyer B","email":"b@example.test","phone":"0920000000","city":"Benghazi","address":"Test street 2"}',
  '22222222-2222-2222-2222-222222222222');
select is((select v ->> 'created' from r where k = 'b'), 'true', 'buyer B can buy the last 3 units');
select is((select total_lyd from orders), 297.000::numeric, 'buyer B pays the current catalog price');
select is((select stock_status::text from product_variants where sku = 'FIX-STOCKED'), 'out_of_stock', 'sold-out variant shows out_of_stock');
select throws_ok($$ select place_order('[{"variant_id":"f0000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Buyer B","email":"b@example.test","phone":"0920000000","city":"Benghazi","address":"Test street 2"}',
                   gen_random_uuid()) $$, 'P0001', 'insufficient_stock', 'no overselling after sell-out');
reset role;

-- ---------------------------------------------------------------- staff
set local request.jwt.claims = '{"sub":"d0000000-0000-0000-0000-00000000000d","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from orders) + (select count(*)::int from order_items)
          + (select count(*)::int from order_emails), 0, 'catalog managers cannot see customer orders');
select is((select on_hand - reserved from inventory_levels where variant_id = 'f0000000-0000-0000-0000-000000000001'), 0,
          'staff can read exact inventory');
select throws_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true) $$,
                 '42501', 'not_authorized', 'catalog managers cannot mark orders shipped');
select throws_ok($$ update inventory_levels set on_hand = 100 where variant_id = 'f0000000-0000-0000-0000-000000000001' $$, '42501', null, 'staff cannot write inventory directly yet');
reset role;

-- ---------------------------------------------------------------- email outbox (service_role)
set local role service_role;
insert into r select 'c1', claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'confirmation');
select is((select v ->> 'state' from r where k = 'c1'), 'claimed', 'first claim succeeds');
select is((select v #>> '{email,recipient}' from r where k = 'c1'), 'buyer-a@example.test', 'claim carries the recipient');
select is((select jsonb_array_length(v #> '{email,items}') from r where k = 'c1'), 1, 'claim carries the order lines');
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'confirmation') ->> 'state'),
          'in_progress', 'a concurrent second claim is refused');
select lives_ok($$ select complete_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'confirmation', true, 're_123') $$,
                'sender marks the email as sent');
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'confirmation') ->> 'state'),
          'already_sent', 'a sent email is never claimed again');
select is((select status::text || '/' || provider_message_id from order_emails
           where order_id = (select (v ->> 'order_id')::uuid from r where k = 'first')), 'sent/re_123', 'provider id stored');

-- Failure, retry and crash recovery.
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'b'), 'confirmation') ->> 'state'),
          'claimed', 'buyer B email claimed');
select lives_ok($$ select complete_order_email((select (v ->> 'order_id')::uuid from r where k = 'b'), 'confirmation', false, null, 'provider 500') $$,
                'sender records a failure');
select is((select status::text || '/' || last_error from order_emails
           where order_id = (select (v ->> 'order_id')::uuid from r where k = 'b')), 'failed/provider 500', 'failure is recorded');
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'b'), 'confirmation') #>> '{email,attempt}'),
          '2', 'a failed email can be retried (attempt 2)');
reset role;
update order_emails set last_attempt_at = now() - interval '10 minutes'
 where order_id = (select (v ->> 'order_id')::uuid from r where k = 'b');
set local role service_role;
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'b'), 'confirmation') ->> 'state'),
          'claimed', 'a stale sending claim can be recovered');
select is((select claim_order_email(gen_random_uuid(), 'confirmation') ->> 'state'), 'not_found', 'unknown order is not_found');
reset role;

-- ---------------------------------------------------------------- admin: mark as shipped
set local role anon;
select throws_ok($$ select mark_order_shipped(gen_random_uuid(), true) $$, '42501', null, 'anon cannot mark orders shipped');
reset role;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true) $$,
                 '42501', 'not_authorized', 'customers cannot mark their own order shipped');
select throws_ok($$ update orders set status = 'shipped' $$, '42501', null, 'customers cannot update order status');
reset role;
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000ae","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from orders), 0, 'a revoked admin cannot read orders');
select throws_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true) $$,
                 '42501', 'not_authorized', 'a revoked admin cannot mark orders shipped');
reset role;
set local request.jwt.claims = '{"sub":"ad000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from orders where id in ((select (v ->> 'order_id')::uuid from r where k = 'first'), (select (v ->> 'order_id')::uuid from r where k = 'b'))), 2,
          'admins can read all orders');
select is((select contact_phone from orders where id = (select (v ->> 'order_id')::uuid from r where k = 'b')), '0920000000',
          'admins can read customer contact details');
select is((select count(*)::int from order_items where order_id in ((select (v ->> 'order_id')::uuid from r where k = 'first'), (select (v ->> 'order_id')::uuid from r where k = 'b'))), 2,
          'admins can read all order items');
select throws_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), false) $$,
                 'P0001', 'dispatch_not_confirmed', 'shipping requires confirming the dispatch');
select throws_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true, 'X', 'T1', 'http://insecure.example') $$,
                 'P0001', 'invalid_shipping', 'tracking URLs must be https');
select throws_ok($$ select mark_order_shipped(gen_random_uuid(), true) $$, 'P0001', 'order_not_found', 'unknown orders are rejected');
select throws_ok($$ update orders set status = 'shipped' where id = (select (v ->> 'order_id')::uuid from r where k = 'first') $$, '42501', null, 'admins cannot bypass the action with a direct update');
insert into r select 'ship1', mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true,
                                                 ' Test Carrier ', 'TRK-1', 'https://tracking.example/TRK-1');
select is((select v ->> 'changed' from r where k = 'ship1'), 'true', 'admin marks the order shipped');
insert into r select 'ship2', mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'first'), true, 'Other', 'TRK-2');
select is((select v ->> 'changed' from r where k = 'ship2'), 'false', 'a retry does not repeat the status change');
select is((select status::text || '/' || shipping_carrier || '/' || tracking_number || '/' || (shipped_by = 'ad000000-0000-0000-0000-0000000000ad')::text
             from orders where id = (select (v ->> 'order_id')::uuid from r where k = 'first')),
          'shipped/Test Carrier/TRK-1/true', 'status, trimmed carrier, first tracking and admin are recorded once');
select results_eq($$ select kind::text, on_hand_delta, reserved_delta from stock_movements
                      where order_id = (select (v ->> 'order_id')::uuid from r where k = 'first') order by id $$,
                  $$ values ('reservation', 0, 2), ('shipment', -2, -2) $$, 'one shipment movement converts the reservation');
select is((select on_hand::text || '/' || reserved from inventory_levels where variant_id = 'f0000000-0000-0000-0000-000000000001'),
          '3/3', 'shipping removes the units from stock and from the reservation');
select is((select count(*)::int from order_emails where kind = 'shipped' and order_id = (select (v ->> 'order_id')::uuid from r where k = 'first')), 1,
          'exactly one shipped email job is queued');
select is((select recipient || '/' || status from order_emails where kind = 'shipped' and order_id = (select (v ->> 'order_id')::uuid from r where k = 'first')),
          'buyer-a@example.test/pending',
          'shipped email goes to the customer account email');
reset role;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select status::text from orders), 'shipped', 'the customer sees their order as shipped');
reset role;
set local request.jwt.claims = '{"sub":"b0000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from order_emails where kind = 'shipped'), 0, 'other customers cannot see the shipped notice');
reset role;
set local role service_role;
insert into r select 's1', claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'shipped');
select is((select v #>> '{email,kind}' || '/' || (v #>> '{email,tracking_number}') || '/' || (v #>> '{email,locale}') from r where k = 's1'),
          'shipped/TRK-1/en', 'shipped claim carries kind, tracking and locale');
select lives_ok($$ select complete_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'shipped', false, null, 'resend 500') $$,
                'a failed shipped notice is recorded');
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'first'), 'shipped') #>> '{email,attempt}'),
          '2', 'a failed shipped notice can be retried');
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'b'), 'shipped') ->> 'state'),
          'not_found', 'no shipped notice exists for an unshipped order');
reset role;

select * from finish();
rollback;
