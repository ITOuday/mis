-- pgTAP tests for the admin reports and the search log (supabase/migrations/20261219090000_reports.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and dated March 2020 (previous period:
-- 23-29 February 2020), so real data never falls inside the tested period.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(39);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('ae000000-0000-0000-0000-00000000000a', 'test-report-a@example.test', now(), '{"full_name":"TEST Report A"}'),
  ('ae000000-0000-0000-0000-00000000000b', 'test-report-b@example.test', now(), '{"full_name":"TEST Report B"}'),
  ('ae000000-0000-0000-0000-0000000000ad', 'test-report-admin@example.test', now(), '{}');
insert into staff_members (user_id, role) values ('ae000000-0000-0000-0000-0000000000ad', 'admin');
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select x.id, c.id, c.is_public, x.slug, x.name, 'منتج تجريبي', 'active', now()
    from categories c,
         (values ('ae100000-0000-0000-0000-000000000001'::uuid, 'test-only-report-one', 'TEST ONLY report one'),
                 ('ae100000-0000-0000-0000-000000000002'::uuid, 'test-only-report-two', 'TEST ONLY report two'),
                 ('ae100000-0000-0000-0000-000000000003'::uuid, 'test-only-report-unsold', 'TEST ONLY report unsold')) x(id, slug, name)
   where c.slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('ae200000-0000-0000-0000-000000000001', 'ae100000-0000-0000-0000-000000000001', true, 'TEST-ONLY-REPORT-1', 5.000, true),
  ('ae200000-0000-0000-0000-000000000002', 'ae100000-0000-0000-0000-000000000002', true, 'TEST-ONLY-REPORT-2', 20.000, true),
  ('ae200000-0000-0000-0000-000000000003', 'ae100000-0000-0000-0000-000000000003', true, 'TEST-ONLY-REPORT-3', 1.000, true);
insert into inventory_levels (variant_id, on_hand, low_stock_threshold) values
  ('ae200000-0000-0000-0000-000000000001', 100, 98),
  ('ae200000-0000-0000-0000-000000000002', 100, null),
  ('ae200000-0000-0000-0000-000000000003', 0, null);
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;

-- Orders (placed now, dated below):
--   o1 A 2 x one = 10.000 delivered + paid   (2 March, paid 3 March, Benghazi)
--   o2 A 1 x two = 20.000 placed            (4 March, Benghazi)
--   o3 B 3 x one = 15.000 cancelled         (5 March, Tripoli)
--   o4 B 1 x two = 20.000 placed            (6 March, tripoli)
--   o5 B 1 x one =  5.000 delivered + paid   (25 February, previous period)
create function pg_temp.place(k text, who text, variant text, qty int, city text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', 'ae000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into r select k, place_order(
    json_build_array(json_build_object('variant_id', 'ae200000-0000-0000-0000-00000000000' || variant, 'quantity', qty))::jsonb,
    json_build_object('name', 'TEST Report ' || who, 'email', 'x@example.test', 'phone', '0920000000',
                      'city', city, 'address', 'TEST ONLY street 1', 'locale', 'en')::jsonb,
    gen_random_uuid());
  reset role;
end $$;
select pg_temp.place('o1', '0a', '1', 2, 'Benghazi');
select pg_temp.place('o2', '0a', '2', 1, 'Benghazi');
select pg_temp.place('o3', '0b', '1', 3, 'Tripoli');
select pg_temp.place('o4', '0b', '2', 1, ' tripoli ');
select pg_temp.place('o5', '0b', '1', 1, 'Tripoli');
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select mark_order_shipped((v ->> 'order_id')::uuid, true), mark_order_delivered((v ->> 'order_id')::uuid, true, true)
                   from r where k in ('o1', 'o5') $$, 'fixture: o1 and o5 delivered and paid');
select lives_ok($$ select cancel_order((select (v ->> 'order_id')::uuid from r where k = 'o3'), 'customer_request', true, null, null) $$,
                'fixture: o3 cancelled');
reset role;
create function pg_temp.oid(k text) returns uuid language sql as $$ select (v ->> 'order_id')::uuid from r where r.k = $1 $$;
update orders set placed_at = '2020-03-02 10:00+02', shipped_at = '2020-03-02 12:00+02',
                  delivered_at = '2020-03-03 10:00+02', paid_at = '2020-03-03 10:00+02' where id = pg_temp.oid('o1');
update orders set placed_at = '2020-03-04 10:00+02' where id = pg_temp.oid('o2');
update orders set placed_at = '2020-03-05 10:00+02', cancelled_at = '2020-03-05 12:00+02' where id = pg_temp.oid('o3');
update orders set placed_at = '2020-03-06 23:30+02' where id = pg_temp.oid('o4');
update orders set placed_at = '2020-02-25 10:00+02', shipped_at = '2020-02-25 12:00+02',
                  delivered_at = '2020-02-26 10:00+02', paid_at = '2020-02-26 10:00+02' where id = pg_temp.oid('o5');

-- A quote received 3 March, reviewed two hours later, won.
set local role anon;
insert into r select 'quote', submit_quote_request(
  '{"name":"TEST Report Quote","email":"test-report-quote@example.test","city":"Misrata",
    "requirements":"TEST ONLY: 5 ladders","locale":"en"}', gen_random_uuid());
reset role;
update r set v = v || jsonb_build_object('quote_id', (select id from quote_requests where reference = v ->> 'reference'))
 where k = 'quote';
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select review_quote_request((select (v ->> 'quote_id')::uuid from r where k = 'quote')),
                          close_quote_request((select (v ->> 'quote_id')::uuid from r where k = 'quote'), 'won', null) $$,
                'fixture: quote reviewed and won');
reset role;
update quote_requests set submitted_at = '2020-03-03 09:00+02', reviewed_at = '2020-03-03 11:00+02',
                          closed_at = '2020-03-04 09:00+02'
 where id = (select (v ->> 'quote_id')::uuid from r where k = 'quote');

-- ---------------------------------------------------------------- search log
set local role anon;
select lives_ok($$ select log_search('  Drill   BITS ', 3, 'en'), log_search('drill bits', 2, 'ar'),
                          log_search('Unobtainium', 0, 'en') $$, 'anyone can log a search');
select lives_ok($$ select log_search('x', 0, 'en'), log_search(null, 1, 'en'), log_search('ok search', null, 'en') $$,
                'too-short or incomplete searches are ignored without an error');
select throws_ok($$ select * from search_log $$, '42501', null, 'anon cannot read the search log');
select throws_ok($$ insert into search_log (query, results) values ('spam', 1) $$, '42501', null,
                 'anon cannot write the log directly');
select throws_ok($$ select admin_reports('2020-03-01', '2020-03-07') $$, '42501', null, 'anon cannot read reports');
reset role;
select is((select array_agg(query || ':' || results || ':' || locale order by id) from search_log
            where query in ('drill bits', 'unobtainium', 'ok search', 'x')),
          array['drill bits:3:en', 'drill bits:2:ar', 'unobtainium:0:en'],
          'searches are stored normalized (lower case, single spaces), nothing else');
-- The two drill searches: earlier one with 3 results, the latest with 2.
update search_log set searched_at = '2020-03-04 10:00+02' where query = 'drill bits' and results = 3;
update search_log set searched_at = '2020-03-04 11:00+02' where query = 'drill bits' and results = 2;
update search_log set searched_at = '2020-03-04 12:00+02' where query = 'unobtainium';
select is((select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'search_log'), 5,
          'the log has only id, query, results, language and time (no user, IP or session)');

-- ---------------------------------------------------------------- access
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select admin_reports('2020-03-01', '2020-03-07') $$, '42501', 'not_authorized', 'customers cannot read reports');
select is((select count(*)::int from search_log), 0, 'customers read no search log rows (RLS)');
reset role;

-- ---------------------------------------------------------------- the report (admin)
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select admin_reports('2020-03-07', '2020-03-01') $$, 'P0001', 'invalid_period', 'an inverted period is refused');
select throws_ok($$ select admin_reports('2017-01-01', '2020-03-01') $$, 'P0001', 'invalid_period', 'periods over 3 years are refused');
insert into r select 'rep', admin_reports('2020-03-01', '2020-03-07');
insert into r select 'year', admin_reports('2020-01-01', '2020-06-30');
reset role;

select is((select v -> 'period' from r where k = 'rep'),
          '{"from":"2020-03-01","to":"2020-03-07","days":7,"previous_from":"2020-02-23","previous_to":"2020-02-29"}'::jsonb,
          'the period and the previous period of the same length');
select is((select jsonb_build_object('orders', s -> 'orders', 'orders_prev', s -> 'orders_prev', 'value', s -> 'value',
                                     'value_prev', s -> 'value_prev', 'collected', s -> 'collected',
                                     'collected_prev', s -> 'collected_prev', 'average', s -> 'average',
                                     'average_prev', s -> 'average_prev', 'items', s -> 'items')
             from r, lateral (select v -> 'sales' as s) x where k = 'rep'),
          '{"orders":3,"orders_prev":1,"value":50.000,"value_prev":5.000,"collected":10.000,"collected_prev":5.000,
            "average":16.667,"average_prev":5.000,"items":4}'::jsonb,
          'sales figures exclude the cancelled order; cash collected counts by payment date');
select is((select v #> '{sales,delivered}' from r where k = 'rep'), '1'::jsonb, 'one order delivered in the period');
select is((select v #> '{sales,cancelled}' from r where k = 'rep'), '1'::jsonb, 'one order cancelled');
select is((select v #> '{sales,cancel_reasons}' from r where k = 'rep'), '{"customer_request":1}'::jsonb, 'with its reason');
select is((select v #>> '{sales,bucket}' from r where k = 'rep'), 'day', 'a week is shown per day');
select is((select jsonb_array_length(v #> '{sales,series}') from r where k = 'rep'), 7, 'one point per day');
select is((select x from r, jsonb_array_elements(v #> '{sales,series}') x where k = 'rep' and x ->> 'day' = '2020-03-02'),
          '{"day":"2020-03-02","orders":1,"value":10.000,"collected":0}'::jsonb, 'orders count on the day they were placed');
select is((select x ->> 'collected' from r, jsonb_array_elements(v #> '{sales,series}') x where k = 'rep' and x ->> 'day' = '2020-03-03'),
          '10.000', 'cash counts on the day it was collected');
select is((select x ->> 'orders' from r, jsonb_array_elements(v #> '{sales,series}') x where k = 'rep' and x ->> 'day' = '2020-03-06'),
          '1', 'days are Libya days (23:30 stays on the 6th)');
select is((select v #> '{sales,cities}' from r where k = 'rep'),
          '[{"city":"Benghazi","orders":2,"value":30.000},{"city":"Tripoli","orders":1,"value":20.000}]'::jsonb,
          'sales by city, with spelling variants merged');
select is((select v #>> '{sales,bucket}' from r where k = 'year'), 'month', 'a half year is shown per month');
select is((select jsonb_array_length(v #> '{sales,series}') from r where k = 'year'), 6, 'one point per month');
select is((select x ->> 'value' from r, jsonb_array_elements(v #> '{sales,series}') x where k = 'year' and x ->> 'day' = '2020-03-01'),
          '50.000', 'March totals 50.000');

select is((select jsonb_agg(jsonb_build_object('skus', x ->> 'skus', 'quantity', x -> 'quantity', 'value', x -> 'value'))
             from r, jsonb_array_elements(v #> '{products,top_quantity}') x where k = 'rep'),
          '[{"skus":"TEST-ONLY-REPORT-2","quantity":2,"value":40.000},{"skus":"TEST-ONLY-REPORT-1","quantity":2,"value":10.000}]'::jsonb,
          'best sellers by quantity (cancelled lines excluded), ties broken by value');
select is((select v #>> '{products,top_value,0,skus}' from r where k = 'rep'), 'TEST-ONLY-REPORT-2', 'best seller by value');
select is((select v #> '{products,products_sold}' from r where k = 'rep'), '2'::jsonb, 'two products sold');
select ok((select exists (select 1 from jsonb_array_elements(v #> '{products,not_sold}') x where x ->> 'slug' = 'test-only-report-unsold')
             from r where k = 'rep'), 'the unsold product is listed');
select is((select jsonb_agg(x ->> 'sku' || ':' || (x ->> 'status') || ':' || (x ->> 'available') order by x ->> 'sku')
             from r, jsonb_array_elements(v #> '{products,stock_alerts}') x where k = 'rep' and x ->> 'sku' like 'TEST-ONLY-REPORT-%'),
          '["TEST-ONLY-REPORT-1:low_stock:97", "TEST-ONLY-REPORT-3:out_of_stock:0"]'::jsonb,
          'stock alerts list low and out-of-stock references with what is available');

select is((select jsonb_build_object('buyers', c -> 'buyers', 'new', c -> 'new_buyers', 'returning', c -> 'returning_buyers')
             from r, lateral (select v -> 'customers' as c) x where k = 'rep'),
          '{"buyers":2,"new":1,"returning":1}'::jsonb, 'A is a new buyer, B a returning one');
select is((select jsonb_agg(x ->> 'email' || ':' || (x ->> 'value')) from r, jsonb_array_elements(v #> '{customers,top_customers}') x
            where k = 'rep'),
          '["test-report-a@example.test:30.000", "test-report-b@example.test:20.000"]'::jsonb, 'top customers by order value');
select is((select (v #> '{customers,quotes}') - 'waiting_now' from r where k = 'rep'),
          '{"received":1,"open":0,"won":1,"lost":0,"no_response":0,"spam":0,"avg_hours_to_review":2.0}'::jsonb,
          'quote requests and their outcome, with the time to review');

select is((select (v -> 'searches') - 'top' - 'top_no_results' from r where k = 'rep'),
          '{"total":3,"unique_terms":2,"no_results":1}'::jsonb, 'search totals');
select is((select v #> '{searches,top,0}' from r where k = 'rep'),
          '{"query":"drill bits","searches":2,"last_results":2}'::jsonb, 'most searched term, with its latest result count');
select is((select v #>> '{searches,top_no_results,0,query}' from r where k = 'rep'), 'unobtainium',
          'searches that found nothing');

select * from finish();
rollback;
