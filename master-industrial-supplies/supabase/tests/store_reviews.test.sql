-- pgTAP tests for store reviews (supabase/migrations/20261217090000_store_reviews.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(41);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('5e000000-0000-0000-0000-00000000000a', 'test-review-buyer@example.test', now()),
  ('5e000000-0000-0000-0000-00000000000b', 'test-review-browser@example.test', now()),
  ('5e000000-0000-0000-0000-00000000000c', 'test-review-manager@example.test', now()),
  ('5e000000-0000-0000-0000-0000000000ad', 'test-review-admin@example.test', now());
insert into staff_members (user_id, role) values
  ('5e000000-0000-0000-0000-00000000000c', 'catalog_manager'),
  ('5e000000-0000-0000-0000-0000000000ad', 'admin');
-- A customer claiming admin in their own metadata must stay a customer.
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = '5e000000-0000-0000-0000-00000000000b';
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select '5e100000-0000-0000-0000-000000000001', id, is_public, 'test-only-review-fixture', 'TEST ONLY review fixture',
         'منتج تجريبي', 'active', now()
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('5e200000-0000-0000-0000-000000000001', '5e100000-0000-0000-0000-000000000001', true, 'TEST-ONLY-REVIEW-1', 5.000, true);
insert into inventory_levels (variant_id, on_hand) values ('5e200000-0000-0000-0000-000000000001', 10);
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;

-- Buyer A places an order (B, the "browser", never receives one).
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
insert into r select 'order', place_order('[{"variant_id":"5e200000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"Test Buyer","email":"test-review-buyer@example.test","phone":"0910000000","company":"TEST ONLY Co",
    "city":"Benghazi","address":"TEST ONLY street 1","locale":"en"}',
  '5e300000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------- before delivery
select is((select my_store_review() ->> 'eligible'), 'false', 'a customer whose order is not delivered may not review yet');
select is((select my_store_review() -> 'review'), 'null'::jsonb, 'and has no review');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"Great service, fast delivery."}') $$,
                 'P0001', 'not_eligible', 'submitting before delivery is refused');
select is((select count(*)::int from store_reviews), 0, 'customers read no rows of the reviews table (RLS)');
select throws_ok($$ insert into store_reviews (customer_id, rating, comment)
                    values ('5e000000-0000-0000-0000-00000000000a', 5, 'Direct insert attempt') $$,
                 '42501', null, 'customers cannot insert reviews directly');
reset role;

-- Admin ships and delivers the order.
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select mark_order_shipped((select (v ->> 'order_id')::uuid from r where k = 'order'), true) $$, 'fixture: shipped');
select lives_ok($$ select mark_order_delivered((select (v ->> 'order_id')::uuid from r where k = 'order'), true, true) $$, 'fixture: delivered');
reset role;

-- ---------------------------------------------------------------- anon
set local role anon;
select is((select list_store_reviews() ->> 'count'), '0', 'anon sees no reviews before any is approved');
select is((select list_store_reviews() -> 'reviews'), '[]'::jsonb, 'and an empty list');
select throws_ok($$ select * from store_reviews $$, '42501', null, 'anon cannot read the reviews table');
select throws_ok($$ select my_store_review() $$, '42501', null, 'anon cannot call my_store_review');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"Anonymous review text"}') $$, '42501', null,
                 'anon cannot submit a review');
select throws_ok($$ select moderate_store_review(gen_random_uuid(), 'approved') $$, '42501', null, 'anon cannot moderate');
reset role;

-- ---------------------------------------------------------------- customer without a delivered order
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select my_store_review() ->> 'eligible'), 'false', 'a signed-in user without a delivered order is not eligible');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"I never bought anything here."}') $$,
                 'P0001', 'not_eligible', 'and cannot submit a review');
select throws_ok($$ select moderate_store_review(gen_random_uuid(), 'approved') $$, '42501', 'not_authorized',
                 'forged admin metadata does not allow moderating');
reset role;

-- ---------------------------------------------------------------- delivered customer
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select my_store_review() ->> 'eligible'), 'true', 'after delivery the customer may review');
select is((select my_store_review() -> 'suggested'),
          '{"name":"Test Buyer","company":"TEST ONLY Co","city":"Benghazi"}'::jsonb,
          'the form is pre-filled from the delivered order');

-- validation
select throws_ok($$ select submit_store_review('{"rating":0,"comment":"Rating zero is not allowed"}') $$,
                 'P0001', 'invalid_review', 'the rating must be at least 1');
select throws_ok($$ select submit_store_review('{"rating":6,"comment":"Rating six is not allowed"}') $$,
                 'P0001', 'invalid_review', 'the rating must be at most 5');
select throws_ok($$ select submit_store_review('{"rating":4.5,"comment":"Half stars are not allowed"}') $$,
                 'P0001', 'invalid_review', 'the rating must be a whole number');
select throws_ok($$ select submit_store_review('{"rating":"5","comment":"Rating as text is refused"}') $$,
                 'P0001', 'invalid_review', 'the rating must be a number');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"  short  "}') $$,
                 'P0001', 'invalid_review', 'the comment needs at least 10 characters');
select throws_ok($$ select submit_store_review(jsonb_build_object('rating', 5, 'comment', repeat('x', 1001))) $$,
                 'P0001', 'invalid_review', 'the comment is limited to 1000 characters');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"Good shop overall.","display_name":"X"}') $$,
                 'P0001', 'invalid_review', 'a shown name needs at least 2 characters');
select throws_ok($$ select submit_store_review('{"rating":5,"comment":"Good shop overall.","city":7}') $$,
                 'P0001', 'invalid_review', 'fields must be text');
select throws_ok($$ select submit_store_review('[]') $$, 'P0001', 'invalid_review', 'the review must be an object');

insert into r select 'first', submit_store_review(
  '{"rating":5,"comment":"  Fast delivery and   good gloves.\r\nWill order again. ","display_name":"  Test   Buyer ",
    "company":"","city":"Benghazi","locale":"ar"}');
select is((select v ->> 'status' from r where k = 'first'), 'pending', 'a new review waits for approval');
select is((select my_store_review() #>> '{review,status}'), 'pending', 'the customer sees their review as pending');
reset role;

select results_eq($$ select rating::int, comment, display_name, company, city, locale from store_reviews
                     where customer_id = '5e000000-0000-0000-0000-00000000000a' $$,
                  $$ values (5, E'Fast delivery and   good gloves.\nWill order again.', 'Test Buyer', null::text,
                             'Benghazi', 'ar') $$,
                  'input is trimmed, the name collapsed, empty fields stored as null');

set local role anon;
select is((select list_store_reviews() ->> 'count'), '0', 'a pending review is not public');
reset role;

-- ---------------------------------------------------------------- moderation
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-00000000000c","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select moderate_store_review((select id from store_reviews limit 1), 'approved') $$,
                 '42501', null, 'catalog managers cannot moderate (and cannot read reviews)');
reset role;

set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
insert into r select 'rid', to_jsonb(id) from store_reviews where customer_id = '5e000000-0000-0000-0000-00000000000a';
select is((select moderate_store_review((select (v #>> '{}')::uuid from r where k = 'rid'), 'approved') ->> 'changed'),
          'true', 'an admin approves the review');
select is((select moderate_store_review((select (v #>> '{}')::uuid from r where k = 'rid'), 'approved') ->> 'changed'),
          'false', 'approving again changes nothing');
select throws_ok($$ select moderate_store_review(gen_random_uuid(), 'approved') $$, 'P0001', 'review_not_found',
                 'an unknown review is reported');
reset role;

set local role anon;
select is((select list_store_reviews() #>> '{reviews,0,display_name}'), 'Test Buyer', 'an approved review is public');
select is((select list_store_reviews() ->> 'average'), '5.0', 'with the average rating');
select ok((select not (list_store_reviews() #> '{reviews,0}') ? 'customer_id'), 'the public list never shows the customer id');
reset role;

-- An edit goes back to pending and disappears from the public list until approved again.
set local request.jwt.claims = '{"sub":"5e000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select submit_store_review('{"rating":4,"comment":"Edited: still a good shop."}') ->> 'status'), 'pending',
          'editing a review sends it back for approval');
reset role;
select is((select count(*)::int from store_reviews where customer_id = '5e000000-0000-0000-0000-00000000000a'), 1,
          'a customer has at most one review');
set local role anon;
select is((select list_store_reviews() ->> 'count'), '0', 'the edited review is hidden until approved again');
reset role;

select * from finish();
rollback;
