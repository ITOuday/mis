-- pgTAP tests for quote requests (supabase/migrations/20261216170000_quote_requests.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(56);

insert into auth.users (id, email, email_confirmed_at) values
  ('ac000000-0000-0000-0000-0000000000aa', 'test-quote-admin@example.test', now()),
  ('ac000000-0000-0000-0000-0000000000bb', 'test-quote-manager@example.test', now()),
  ('ac000000-0000-0000-0000-0000000000dd', 'test-quote-customer@example.test', now());
insert into staff_members (user_id, role) values
  ('ac000000-0000-0000-0000-0000000000aa', 'admin'),
  ('ac000000-0000-0000-0000-0000000000bb', 'catalog_manager');
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = 'ac000000-0000-0000-0000-0000000000dd';

create temp table r (k text primary key, v jsonb);
grant all on r to public;
-- A valid request body; tests override single fields with ||.
create temp table body (v jsonb);
insert into body values ('{"name":"  Test   Buyer ","email":" Test.Buyer@Example.TEST ","phone":"+218 91 000 0000",
  "company":"TEST ONLY Co","city":"Tripoli","requirements":"TEST ONLY: 10 pairs of gloves, size 9.\r\nDelivery to site.",
  "timeline":"within 2 weeks","locale":"ar",
  "items":[{"sku":"TEST-ONLY-0004","name":"TEST ONLY gloves","quantity":10,"extra":"dropped"}]}');
grant all on body to public;

-- ---------------------------------------------------------------- anon: submit
set local role anon;
insert into r select 'q1', submit_quote_request((select v from body), 'ad000000-0000-0000-0000-000000000001');
select ok((select v ->> 'reference' ~ '^Q-[0-9]{6}$' and (v ->> 'created')::boolean from r where k = 'q1'),
          'a guest can submit a quote request and gets a Q- reference');
select is((select submit_quote_request((select v from body), 'ad000000-0000-0000-0000-000000000001') ->> 'reference'),
          (select v ->> 'reference' from r where k = 'q1'), 'retrying with the same key returns the same request');
select is((select (submit_quote_request((select v from body), 'ad000000-0000-0000-0000-000000000001') ->> 'created')::boolean),
          false, 'and does not create another');
select throws_ok($$ select * from quote_requests $$, '42501', null, 'anon cannot read quote requests');
select throws_ok($$ select * from quote_emails $$, '42501', null, 'anon cannot read the quote email outbox');
select throws_ok($$ select review_quote_request(gen_random_uuid()) $$, '42501', null, 'anon cannot review');
select throws_ok($$ select close_quote_request(gen_random_uuid(), 'spam') $$, '42501', null, 'anon cannot close');
select throws_ok($$ select claim_quote_email(gen_random_uuid()) $$, '42501', null, 'anon cannot claim quote emails');

-- validation
select throws_ok($$ select submit_quote_request((select v from body) || '{"name":"X"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'a name is required');
select throws_ok($$ select submit_quote_request((select v from body) || '{"email":"not-an-email"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'the email must look like an email');
select throws_ok($$ select submit_quote_request((select v from body) || '{"phone":"call me"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'the phone may hold only digits, spaces, + ( ) -');
select throws_ok($$ select submit_quote_request((select v from body) || '{"city":""}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'a city is required');
select throws_ok($$ select submit_quote_request((select v from body) || '{"requirements":"short"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'requirements need at least 10 characters');
select throws_ok($$ select submit_quote_request((select v from body) || jsonb_build_object('requirements', repeat('x', 6001)), gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'requirements are limited to 6000 characters');
select throws_ok($$ select submit_quote_request((select v from body) || '{"items":[{"sku":"A","name":"B","quantity":0}]}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'item quantities must be at least 1');
select throws_ok($$ select submit_quote_request((select v from body) || '{"items":"lots"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'items must be a list');
select throws_ok($$ select submit_quote_request((select v from body) || '{"name":5}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'fields must be text');
select throws_ok($$ select submit_quote_request('[]', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'the request must be an object');
select throws_ok($$ select submit_quote_request((select v from body), null) $$,
                 'P0001', 'invalid_request', 'an idempotency key is required');
reset role;

select results_eq($$ select contact_name, email, city, locale, customer_id, status::text, requirements
                     from quote_requests where idempotency_key = 'ad000000-0000-0000-0000-000000000001' $$,
                  $$ values ('Test Buyer', 'test.buyer@example.test', 'Tripoli', 'ar', null::uuid, 'new',
                             E'TEST ONLY: 10 pairs of gloves, size 9.\nDelivery to site.') $$,
                  'input is trimmed, the email lowercased, line endings normalized; a guest has no customer id');
select is((select items from quote_requests where idempotency_key = 'ad000000-0000-0000-0000-000000000001'),
          '[{"sku":"TEST-ONLY-0004","name":"TEST ONLY gloves","quantity":10}]'::jsonb,
          'the cart snapshot keeps only sku, name and quantity');
select is((select count(*)::int from quote_emails), 0, 'submitting sends no email');

-- rate limit: 5 per email address per 24 hours
set local role anon;
select lives_ok($$ select submit_quote_request((select v from body), gen_random_uuid()) from generate_series(1, 4) $$,
                'four more requests from the same address are accepted');
select throws_ok($$ select submit_quote_request((select v from body), gen_random_uuid()) $$,
                 'P0001', 'rate_limited', 'the sixth request from one address within 24 hours is refused');
select lives_ok($$ select submit_quote_request((select v from body) || '{"email":"other.buyer@example.test"}', gen_random_uuid()) $$,
                'another address can still submit');
reset role;

-- ---------------------------------------------------------------- signed-in customer
set local request.jwt.claims = '{"sub":"ac000000-0000-0000-0000-0000000000dd","role":"authenticated"}';
set local role authenticated;
insert into r select 'q2', submit_quote_request((select v from body) || '{"email":"test-quote-customer@example.test","locale":"en"}',
                                                'ad000000-0000-0000-0000-000000000002');
select is((select count(*)::int from quote_requests), 0, 'customers cannot read quote requests (even their own, even with role metadata)');
select throws_ok($$ select review_quote_request(gen_random_uuid()) $$, '42501', 'not_authorized', 'customers cannot review');
select throws_ok($$ select close_quote_request(gen_random_uuid(), 'spam') $$, '42501', 'not_authorized', 'customers cannot close');
with u as (update quote_requests set staff_note = 'x' returning 1)
select is((select count(*)::int from u), 0, 'customers cannot write staff notes');
reset role;
select is((select customer_id from quote_requests where idempotency_key = 'ad000000-0000-0000-0000-000000000002'),
          'ac000000-0000-0000-0000-0000000000dd'::uuid, 'a signed-in request is linked to the customer');

-- ---------------------------------------------------------------- catalog manager
set local request.jwt.claims = '{"sub":"ac000000-0000-0000-0000-0000000000bb","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from quote_requests), 0, 'catalog managers cannot read quote requests');
select throws_ok($$ select review_quote_request(gen_random_uuid()) $$, '42501', 'not_authorized', 'catalog managers cannot review');
reset role;

-- ---------------------------------------------------------------- admin: review
create temp table ids as select k, (select id from quote_requests q where q.reference = r.v ->> 'reference') id from r;
grant all on ids to public;
set local request.jwt.claims = '{"sub":"ac000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select ok((select count(*) from quote_requests) = 7, 'admins read quote requests');
select is((select review_quote_request((select id from ids where k = 'q1')) ->> 'changed'), 'true',
          'an admin reviews a new request');
select results_eq($$ select status::text, reviewed_by from quote_requests where id = (select id from ids where k = 'q1') $$,
                  $$ values ('in_review', 'ac000000-0000-0000-0000-0000000000aa'::uuid) $$,
                  'it is in review, by that admin');
select results_eq($$ select recipient, status::text from quote_emails where quote_id = (select id from ids where k = 'q1') $$,
                  $$ values ('test.buyer@example.test', 'pending') $$,
                  'the "being handled" email is queued to the requester');
select is((select review_quote_request((select id from ids where k = 'q1')) ->> 'changed'), 'false',
          'reviewing again changes nothing');
select is((select count(*)::int from quote_emails where quote_id = (select id from ids where k = 'q1')), 1,
          'and queues no second email');
select lives_ok($$ update quote_requests set staff_note = 'Called, sending prices Monday' where id = (select id from ids where k = 'q1') $$,
                'admins can write the staff note');
select throws_ok($$ update quote_requests set email = 'x@example.test' where id = (select id from ids where k = 'q1') $$,
                 '42501', null, 'admins cannot rewrite what the customer sent');
select throws_ok($$ select review_quote_request(gen_random_uuid()) $$, 'P0001', 'quote_not_found', 'unknown requests are reported');
select throws_ok($$ select claim_quote_email((select id from ids where k = 'q1')) $$, '42501', null,
                 'admins cannot claim emails directly (only the Edge Function can)');
reset role;

-- ---------------------------------------------------------------- outbox (service_role)
set local role service_role;
select results_eq($$ select v ->> 'state', v #>> '{email,reference}', v #>> '{email,locale}', v #>> '{email,recipient}'
                     from (select claim_quote_email((select id from ids where k = 'q1')) v) x $$,
                  $$ values ('claimed', (select v ->> 'reference' from r where k = 'q1'), 'ar', 'test.buyer@example.test') $$,
                  'the Edge Function claims the email with what it needs to render it');
select is((select claim_quote_email((select id from ids where k = 'q1')) ->> 'state'), 'in_progress',
          'a claimed email cannot be claimed twice');
select lives_ok($$ select complete_quote_email((select id from ids where k = 'q1'), true, 'resend-test-id') $$, 'completion is recorded');
select is((select claim_quote_email((select id from ids where k = 'q1')) ->> 'state'), 'already_sent',
          'a sent email is never sent again');
reset role;

-- ---------------------------------------------------------------- admin: close
set local request.jwt.claims = '{"sub":"ac000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select close_quote_request((select id from ids where k = 'q1'), null) $$,
                 'P0001', 'invalid_request', 'closing needs an outcome');
select is((select close_quote_request((select id from ids where k = 'q1'), 'won', 'Order placed by phone') ->> 'changed'), 'true',
          'an admin closes a reviewed request after the follow-up');
select results_eq($$ select status::text, outcome::text, closed_by, staff_note from quote_requests where id = (select id from ids where k = 'q1') $$,
                  $$ values ('closed', 'won', 'ac000000-0000-0000-0000-0000000000aa'::uuid,
                             E'Called, sending prices Monday\n\nOrder placed by phone') $$,
                  'the outcome and closer are stored, and the closing note is added to the follow-up notes');
select is((select close_quote_request((select id from ids where k = 'q1'), 'lost') ->> 'changed'), 'false',
          'closing again changes nothing');
select throws_ok($$ select review_quote_request((select id from ids where k = 'q1')) $$, 'P0001', 'quote_closed',
                 'a closed request cannot be reviewed again');
-- A request reviewed but closed before its email went out: the email is stopped.
select lives_ok($$ select review_quote_request((select id from ids where k = 'q2')) $$, 'review another request');
select lives_ok($$ select close_quote_request((select id from ids where k = 'q2'), 'no_response') $$, 'and close it at once');
reset role;
set local role service_role;
select is((select claim_quote_email((select id from ids where k = 'q2')) ->> 'state'), 'gave_up',
          'its unsent email is stopped');
reset role;
-- Spam is closed straight from "new" without any email.
set local request.jwt.claims = '{"sub":"ac000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select is((select close_quote_request((select id from quote_requests where status = 'new' order by submitted_at limit 1), 'spam') ->> 'outcome'),
          'spam', 'new requests can be closed as spam');
reset role;
select is((select count(*)::int from quote_emails e join quote_requests q on q.id = e.quote_id where q.outcome = 'spam'), 0,
          'spam gets no email');

select * from finish();
rollback;
