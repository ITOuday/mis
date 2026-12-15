-- pgTAP tests for pay on delivery, delivery confirmation and the satisfaction survey
-- (supabase/migrations/20261216090000_order_delivery_payment_survey.sql). Rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(45);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('a1000000-0000-0000-0000-00000000000a', 'buyer-a@example.test', now()),
  ('b1000000-0000-0000-0000-00000000000b', 'buyer-b@example.test', now()),
  ('c1000000-0000-0000-0000-00000000000c', 'catalog@example.test', now()),
  ('ad100000-0000-0000-0000-0000000000ad', 'admin@example.test', now());
insert into staff_members (user_id, role) values
  ('c1000000-0000-0000-0000-00000000000c', 'catalog_manager'),
  ('ad100000-0000-0000-0000-0000000000ad', 'admin');
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select 'e1000000-0000-0000-0000-000000000001', id, is_public, 'cod-fixture', 'COD fixture', 'منتج', 'active', now()
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('f1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001', true, 'COD-1', 25.250, true);
insert into inventory_levels (variant_id, on_hand) values ('f1000000-0000-0000-0000-000000000001', 10);
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;

-- ---------------------------------------------------------------- placing: payment method
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
insert into r select 'a', place_order('[{"variant_id":"f1000000-0000-0000-0000-000000000001","quantity":2}]',
  '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1","locale":"ar"}',
  'a1111111-1111-1111-1111-111111111111');
select is((select v ->> 'payment_method' from r where k = 'a'), 'cash_on_delivery', 'orders default to cash on delivery');
select is((select payment_method::text || '/' || payment_status::text from orders), 'cash_on_delivery/pending',
          'a new order is unpaid, cash on delivery');
select throws_ok($$ select place_order('[{"variant_id":"f1000000-0000-0000-0000-000000000001","quantity":1}]',
                   '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1","payment_method":"card"}',
                   gen_random_uuid()) $$, 'P0001', 'invalid_contact', 'other payment methods are rejected');
insert into r select 'a2', place_order('[{"variant_id":"f1000000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Buyer A","email":"a@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1","payment_method":"cash_on_delivery"}',
  'a2222222-2222-2222-2222-222222222222');
select is((select v ->> 'created' from r where k = 'a2'), 'true', 'explicit cash_on_delivery is accepted');
select throws_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, true) $$,
                 '42501', 'not_authorized', 'customers cannot mark orders delivered');
select throws_ok($$ update orders set payment_status = 'paid' $$, '42501', null, 'customers cannot mark orders paid');
reset role;

set local role anon;
select throws_ok($$ select mark_order_delivered(gen_random_uuid(), true, true) $$, '42501', null, 'anon cannot mark orders delivered');
reset role;
set local request.jwt.claims = '{"sub":"c1000000-0000-0000-0000-00000000000c","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, true) $$,
                 '42501', 'not_authorized', 'catalog managers cannot mark orders delivered');
reset role;

-- ---------------------------------------------------------------- admin: ship, then deliver
set local request.jwt.claims = '{"sub":"ad100000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, true) $$,
                 'P0001', 'order_not_shipped', 'an order must be shipped before delivery');
select is((select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'a'), true) ->> 'changed'), 'true', 'admin ships the order');
select throws_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), false, true) $$,
                 'P0001', 'delivery_not_confirmed', 'delivery must be confirmed');
select throws_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, false) $$,
                 'P0001', 'payment_not_confirmed', 'cash collection must be confirmed');
select throws_ok($$ select mark_order_delivered(gen_random_uuid(), true, true) $$, 'P0001', 'order_not_found', 'unknown orders are rejected');
insert into r select 'd1', mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, true);
select is((select v ->> 'changed' from r where k = 'd1'), 'true', 'admin marks the order delivered');
insert into r select 'd2', mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'a'), true, true);
select is((select v ->> 'changed' from r where k = 'd2'), 'false', 'a retry does not repeat the delivery');
select is((select status::text || '/' || payment_status::text || '/' || amount_collected_lyd::text || '/' ||
                  (delivered_by = 'ad100000-0000-0000-0000-0000000000ad')::text || '/' || (paid_at is not null)::text
             from orders where id = (select (v ->> 'order_id')::uuid from r where k = 'a')),
          'delivered/paid/50.500/true/true', 'delivered, paid in full, by the admin');
select is((select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'a'), true) ->> 'changed'), 'false',
          'a delivered order cannot be shipped again');
select is((select status::text from orders where id = (select (v ->> 'order_id')::uuid from r where k = 'a')), 'delivered',
          'status stays delivered');
select is((select string_agg(kind::text || ':' || status::text, ',' order by kind) from order_emails
            where order_id = (select (v ->> 'order_id')::uuid from r where k = 'a')),
          'confirmation:pending,shipped:pending,delivered:pending,survey:pending', 'one delivered and one survey email are queued');
select ok((select send_after between now() + interval '2 days' - interval '1 minute' and now() + interval '2 days' + interval '1 minute'
             from order_emails where kind = 'survey' and order_id = (select (v ->> 'order_id')::uuid from r where k = 'a')), 'the survey is scheduled two days later');
select ok((select send_after <= now() from order_emails where kind = 'delivered' and order_id = (select (v ->> 'order_id')::uuid from r where k = 'a')), 'the delivered email is due now');
select is((select count(*)::int from order_surveys where order_id = (select (v ->> 'order_id')::uuid from r where k = 'a')), 1, 'admins can read survey rows');
reset role;

-- ---------------------------------------------------------------- email outbox scheduling (service_role)
set local role service_role;
select is((select claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'a'), 'survey') ->> 'state'), 'not_due',
          'the survey cannot be sent early');
select ok((select bool_and(kind::text <> 'survey') from claim_due_order_emails(100)), 'the due list excludes the future survey');
select ok((select count(*) >= 3 from claim_due_order_emails(100)), 'due list contains the immediate emails');
insert into r select 'cd', claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'a'), 'delivered');
select is((select v #>> '{email,payment_status}' || '/' || (v #>> '{email,amount_collected_lyd}') || '/' || (v #>> '{email,locale}') from r where k = 'cd'),
          'paid/50.500/ar', 'delivered claim carries payment and locale');
select ok((select v #>> '{email,survey_token}' is null from r where k = 'cd'), 'only the survey email carries the token');
reset role;
update order_emails set send_after = now() - interval '1 second' where kind = 'survey' and order_id = (select (v ->> 'order_id')::uuid from r where k = 'a');
set local role service_role;
insert into r select 'cs', claim_order_email((select (v ->> 'order_id')::uuid from r where k = 'a'), 'survey');
select is((select v ->> 'state' from r where k = 'cs'), 'claimed', 'the survey is sent once due');
select matches((select v #>> '{email,survey_token}' from r where k = 'cs'), '^[0-9a-f]{64}$', 'survey email carries a 64-hex token');
reset role;

-- ---------------------------------------------------------------- survey token privacy
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select token from order_surveys $$, '42501', null, 'customers cannot read survey tokens');
select is((select count(*)::int from order_surveys where rating is null), 1, 'customers see their own survey row');
select throws_ok($$ update order_surveys set rating = 5 $$, '42501', null, 'customers cannot write surveys directly');
reset role;
set local request.jwt.claims = '{"sub":"b1000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from order_surveys), 0, 'other customers cannot see the survey');
reset role;

-- ---------------------------------------------------------------- answering the survey (anon, by token)
set local role anon;
select is((select get_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs')) ->> 'state'), 'open', 'token opens the survey');
select is((select get_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs')) ->> 'locale'), 'ar', 'survey page knows the order language');
select is((select get_order_survey('not-a-token') ->> 'state'), 'not_found', 'malformed tokens are rejected');
select is((select get_order_survey(repeat('a', 64)) ->> 'state'), 'not_found', 'unknown tokens are rejected');
select throws_ok($$ select submit_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs'), 6) $$,
                 'P0001', 'invalid_rating', 'ratings are 1 to 5');
select throws_ok($$ select submit_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs'), 4, repeat('x', 2001)) $$,
                 'P0001', 'invalid_comment', 'comments are limited to 2000 characters');
select is((select submit_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs'), 5, '  Fast delivery  ') ->> 'state'),
          'submitted', 'the customer answers the survey');
select is((select submit_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs'), 1, 'changed my mind') ->> 'state'),
          'already_submitted', 'a survey is answered only once');
select is((select get_order_survey((select v #>> '{email,survey_token}' from r where k = 'cs')) ->> 'state'), 'submitted', 'the survey shows as answered');
select throws_ok($$ select * from order_surveys $$, '42501', null, 'anon cannot read surveys');
reset role;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select rating::text || '/' || comment from order_surveys), '5/Fast delivery', 'the first answer is kept, trimmed');
reset role;
set local request.jwt.claims = '{"sub":"ad100000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select is((select rating from order_surveys where order_id = (select (v ->> 'order_id')::uuid from r where k = 'a')), 5::smallint, 'admins can read the rating');
reset role;

select * from finish();
rollback;
