-- pgTAP tests for cancelling orders and failed delivery attempts
-- (supabase/migrations/20261216120000_order_cancel_failed_delivery.sql). Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(53);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('a2000000-0000-0000-0000-00000000000a', 'cancel-buyer@example.test', now()),
  ('c2000000-0000-0000-0000-00000000000c', 'cancel-catalog@example.test', now()),
  ('ad200000-0000-0000-0000-0000000000ad', 'cancel-admin@example.test', now());
insert into staff_members (user_id, role) values
  ('c2000000-0000-0000-0000-00000000000c', 'catalog_manager'),
  ('ad200000-0000-0000-0000-0000000000ad', 'admin');
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select 'e2000000-0000-0000-0000-000000000001', id, is_public, 'cancel-fixture', 'Cancel fixture', 'منتج', 'active', now()
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('f2000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001', true, 'CXL-1', 10.000, true);
insert into inventory_levels (variant_id, on_hand) values ('f2000000-0000-0000-0000-000000000001', 10);
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;
create temp view lvl as
  select on_hand || '/' || reserved as s from inventory_levels where variant_id = 'f2000000-0000-0000-0000-000000000001';
grant select on lvl to anon, authenticated, service_role;

-- ---------------------------------------------------------------- four orders by the customer
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
insert into r select k, place_order(
    format('[{"variant_id":"f2000000-0000-0000-0000-000000000001","quantity":%s}]', q)::jsonb,
    '{"name":"Cancel Buyer","email":"c@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1","locale":"en"}',
    gen_random_uuid())
  from (values ('a', 2), ('b', 1), ('c', 1), ('d', 1)) as t(k, q);
reset role;
create temp view ids as select k, (v ->> 'order_id')::uuid as id from r where k in ('a', 'b', 'c', 'd');
grant select on ids to anon, authenticated, service_role;
select is((select s from lvl), '10/5', 'four orders reserve 5 of 10');

-- ---------------------------------------------------------------- authorization
set local role authenticated;
select throws_ok($$ select cancel_order((select id from ids where k = 'a'), 'customer_request', true) $$,
                 '42501', 'not_authorized', 'customers cannot cancel orders');
select throws_ok($$ select record_failed_delivery((select id from ids where k = 'a'), 0) $$,
                 '42501', 'not_authorized', 'customers cannot record failed deliveries');
select throws_ok($$ update orders set status = 'cancelled' $$, '42501', null, 'customers cannot change order status');
reset role;
set local request.jwt.claims = '{"sub":"c2000000-0000-0000-0000-00000000000c","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select cancel_order((select id from ids where k = 'a'), 'customer_request', true) $$,
                 '42501', 'not_authorized', 'catalog managers cannot cancel orders');
select throws_ok($$ select record_failed_delivery((select id from ids where k = 'a'), 0) $$,
                 '42501', 'not_authorized', 'catalog managers cannot record failed deliveries');
reset role;
set local role anon;
select throws_ok($$ select cancel_order(gen_random_uuid(), 'other', true, null, 'x') $$, '42501', null, 'anon cannot cancel orders');
select throws_ok($$ select record_failed_delivery(gen_random_uuid(), 0) $$, '42501', null, 'anon cannot record failed deliveries');
reset role;

-- ---------------------------------------------------------------- cancel before shipping
set local request.jwt.claims = '{"sub":"ad200000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select cancel_order((select id from ids where k = 'a'), 'customer_request', false) $$,
                 'P0001', 'cancel_not_confirmed', 'cancelling must be confirmed');
select throws_ok($$ select cancel_order((select id from ids where k = 'a'), 'other', true) $$,
                 'P0001', 'note_required', 'reason "other" needs a note');
select throws_ok($$ select cancel_order((select id from ids where k = 'a'), 'customer_request', true, null, repeat('x', 501)) $$,
                 'P0001', 'invalid_note', 'notes are limited to 500 characters');
select throws_ok($$ select cancel_order(gen_random_uuid(), 'customer_request', true) $$,
                 'P0001', 'order_not_found', 'unknown orders are rejected');
select throws_ok($$ select record_failed_delivery((select id from ids where k = 'a'), 0) $$,
                 'P0001', 'order_not_shipped', 'a failed delivery needs a shipped order');
insert into r select 'cancel_a', cancel_order((select id from ids where k = 'a'), 'customer_request', true, null, '  Customer called  ');
select is((select v ->> 'changed' from r where k = 'cancel_a'), 'true', 'admin cancels an order that was not shipped');
select is((select status::text || '/' || cancel_reason::text || '/' || restocked::text || '/' ||
                  (cancelled_by = 'ad200000-0000-0000-0000-0000000000ad')::text || '/' || payment_status::text
             from orders where id = (select id from ids where k = 'a')),
          'cancelled/customer_request/true/true/pending', 'cancelled by the admin, nothing paid');
select is((select s from lvl), '10/3', 'its reservation is released');
select is((select string_agg(kind::text || ':' || reserved_delta, ',') from stock_movements
            where order_id = (select id from ids where k = 'a') and kind::text = 'release'),
          'release:-2', 'a release movement is recorded');
select is((select note from order_events where order_id = (select id from ids where k = 'a')), 'Customer called',
          'the staff note is kept, trimmed');
insert into r select 'cancel_a2', cancel_order((select id from ids where k = 'a'), 'other', true, null, 'again');
select is((select v ->> 'changed' from r where k = 'cancel_a2'), 'false', 'cancelling twice changes nothing');
select is((select s from lvl), '10/3', 'the stock is released only once');
select is((select count(*)::int from order_events where order_id = (select id from ids where k = 'a')), 1, 'one cancel event');
select is((select string_agg(kind::text || ':' || status::text, ',' order by kind) from order_emails
            where order_id = (select id from ids where k = 'a')),
          'confirmation:pending,cancelled:pending', 'a cancellation email is queued');
select ok((select attempts = 8 and last_error = 'order cancelled' from order_emails
            where order_id = (select id from ids where k = 'a') and kind = 'confirmation'),
          'unsent emails of a cancelled order are stopped');
select throws_ok($$ select mark_order_shipped((select id from ids where k = 'a'), true) $$,
                 'P0001', 'order_cancelled', 'a cancelled order cannot be shipped');
select throws_ok($$ select mark_order_delivered((select id from ids where k = 'a'), true, true) $$,
                 'P0001', 'order_cancelled', 'a cancelled order cannot be delivered');
select throws_ok($$ select record_failed_delivery((select id from ids where k = 'a'), 0) $$,
                 'P0001', 'order_cancelled', 'no delivery attempts on a cancelled order');

-- ---------------------------------------------------------------- failed delivery, then cancel with restock
select is((select mark_order_shipped((select id from ids where k = 'b'), true) ->> 'changed'), 'true', 'order b is shipped');
select is((select s from lvl), '9/2', 'shipping takes the item off hand');
insert into r select 'fail1', record_failed_delivery((select id from ids where k = 'b'), 0, 'Nobody home');
select is((select (v ->> 'changed') || '/' || (v ->> 'delivery_attempts') from r where k = 'fail1'), 'true/1',
          'the first failed attempt is recorded');
insert into r select 'fail1b', record_failed_delivery((select id from ids where k = 'b'), 0, 'Nobody home');
select is((select (v ->> 'changed') || '/' || (v ->> 'delivery_attempts') from r where k = 'fail1b'), 'false/1',
          'a retry of the same attempt changes nothing');
insert into r select 'fail2', record_failed_delivery((select id from ids where k = 'b'), 1);
select is((select (v ->> 'changed') || '/' || (v ->> 'delivery_attempts') from r where k = 'fail2'), 'true/2',
          'a second attempt is counted');
select is((select status::text || '/' || delivery_attempts || '/' || (last_delivery_attempt_at is not null)::text
             from orders where id = (select id from ids where k = 'b')),
          'shipped/2/true', 'the order stays shipped for a new delivery');
select is((select count(*)::int from order_emails where order_id = (select id from ids where k = 'b') and kind = 'delivery_failed'),
          1, 'the customer is emailed once about failed delivery');
select is((select count(*)::int from order_events where order_id = (select id from ids where k = 'b') and kind = 'delivery_failed'),
          2, 'both attempts are in the staff log');
select throws_ok($$ select cancel_order((select id from ids where k = 'b'), 'delivery_failed', true) $$,
                 'P0001', 'restock_not_specified', 'cancelling a shipped order needs the restock answer');
insert into r select 'cancel_b', cancel_order((select id from ids where k = 'b'), 'delivery_failed', true, true);
select is((select status::text || '/' || restocked::text from orders where id = (select id from ids where k = 'b')),
          'cancelled/true', 'the shipped order is cancelled and restocked');
select is((select s from lvl), '10/2', 'returned goods are on hand again');
select is((select string_agg(kind::text || ':' || on_hand_delta, ',') from stock_movements
            where order_id = (select id from ids where k = 'b') and kind::text = 'return'),
          'return:1', 'a return movement is recorded');
select ok((select bool_and(attempts = 8) from order_emails
            where order_id = (select id from ids where k = 'b') and kind::text in ('confirmation', 'shipped', 'delivery_failed')),
          'pending emails of the cancelled order are stopped');

-- ---------------------------------------------------------------- cancel without restock; delivered cannot be cancelled
select is((select mark_order_shipped((select id from ids where k = 'd'), true) ->> 'changed'), 'true', 'order d is shipped');
insert into r select 'cancel_d', cancel_order((select id from ids where k = 'd'), 'other', true, false, 'Parcel damaged');
select is((select status::text || '/' || restocked::text from orders where id = (select id from ids where k = 'd')),
          'cancelled/false', 'lost goods are not restocked');
select is((select s from lvl), '9/1', 'stock stays reduced for lost goods');
select is((select mark_order_shipped((select id from ids where k = 'c'), true) ->> 'changed'), 'true', 'order c is shipped');
select is((select mark_order_delivered((select id from ids where k = 'c'), true, true) ->> 'changed'), 'true', 'order c is delivered');
select throws_ok($$ select cancel_order((select id from ids where k = 'c'), 'customer_request', true, true) $$,
                 'P0001', 'order_already_delivered', 'a delivered order cannot be cancelled');
select is((select count(*)::int from order_events where order_id in (select id from ids)), 5, 'admins read the staff log');
reset role;

-- ---------------------------------------------------------------- email payload and privacy
set local role service_role;
select is((select claim_order_email((select id from ids where k = 'b'), 'cancelled') #>> '{email,cancel_reason}'),
          'delivery_failed', 'the cancellation email carries the reason');
select is((select claim_order_email((select id from ids where k = 'b'), 'delivery_failed') ->> 'state'),
          'gave_up', 'a stopped email is not sent');
select throws_ok($$ select * from order_events $$, '42501', null, 'the service role cannot read staff notes');
reset role;
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from order_events), 0, 'customers cannot read staff notes');
select is((select string_agg(status::text, ',' order by order_number) from orders),
          'cancelled,cancelled,delivered,cancelled', 'customers see their orders as cancelled');
select ok((select cancel_reason::text = 'customer_request' from orders where id = (select id from ids where k = 'a')),
          'customers see the cancel reason');
reset role;

-- ---------------------------------------------------------------- released stock can be ordered again
set local request.jwt.claims = '{"sub":"a2000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select place_order('[{"variant_id":"f2000000-0000-0000-0000-000000000001","quantity":8}]',
    '{"name":"Cancel Buyer","email":"c@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
    gen_random_uuid()) ->> 'created'), 'true', 'released stock can be ordered again');
reset role;

select * from finish();
rollback;
