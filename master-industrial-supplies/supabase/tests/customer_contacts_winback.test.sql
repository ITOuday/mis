-- pgTAP tests for customer contacts and the win-back email
-- (supabase/migrations/20261218090000_customer_contacts_winback.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(86);

-- ---------------------------------------------------------------- fixtures (as table owner)
-- a: delivered long ago (win-back candidate); b: delivered, then ordered recently;
-- c: delivered and has an open order; d: account only; e: unsubscribed at sign-up;
-- ad: admin (has a delivered order but staff never get marketing).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('c0000000-0000-0000-0000-00000000000a', 'Test-Contact-A@Example.test', now(),
   '{"full_name":"Test Contact A","company":"TEST ONLY A Co","preferred_lang":"ar"}'),
  ('c0000000-0000-0000-0000-00000000000b', 'test-contact-b@example.test', now(), '{"full_name":"Test Contact B"}'),
  ('c0000000-0000-0000-0000-00000000000c', 'test-contact-c@example.test', now(), '{"full_name":"Test Contact C"}'),
  ('c0000000-0000-0000-0000-00000000000d', 'test-contact-d@example.test', now(), '{"full_name":"Test Contact D"}'),
  ('c0000000-0000-0000-0000-00000000000e', 'test-contact-e@example.test', now(),
   '{"full_name":"Test Contact E","marketing_opt_in":false}'),
  ('c0000000-0000-0000-0000-0000000000ad', 'test-contact-admin@example.test', now(), '{}');
insert into auth.users (id, email, raw_user_meta_data) values
  ('c0000000-0000-0000-0000-00000000000f', 'test-contact-f@example.test', '{"full_name":"Unconfirmed F"}');
insert into staff_members (user_id, role) values ('c0000000-0000-0000-0000-0000000000ad', 'admin');
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select 'c0100000-0000-0000-0000-000000000001', id, is_public, 'test-only-contact-fixture', 'TEST ONLY contact fixture',
         'منتج تجريبي', 'active', now()
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('c0200000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001', true, 'TEST-ONLY-CONTACT-1', 5.000, true);
insert into inventory_levels (variant_id, on_hand) values ('c0200000-0000-0000-0000-000000000001', 50);
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;

-- ---------------------------------------------------------------- contacts from accounts
select is((select count(*)::int from customer_contacts where email like 'test-contact-%'), 6,
          'every confirmed account becomes a contact');
select is((select row(name, company, locale, source, email)::text from customer_contacts
            where customer_id = 'c0000000-0000-0000-0000-00000000000a'),
          row('Test Contact A', 'TEST ONLY A Co', 'ar', 'account', 'test-contact-a@example.test')::text,
          'the contact takes name, company and language from the account, with a lower-case email');
select ok(not exists (select 1 from customer_contacts where email = 'test-contact-f@example.test'),
          'an unconfirmed account is not a contact');
update auth.users set email_confirmed_at = now() where id = 'c0000000-0000-0000-0000-00000000000f';
select ok(exists (select 1 from customer_contacts where customer_id = 'c0000000-0000-0000-0000-00000000000f'),
          'it becomes a contact once confirmed');
select is((select row(marketing_opt_out, marketing_opt_out_source)::text from customer_contacts
            where customer_id = 'c0000000-0000-0000-0000-00000000000e'),
          row(true, 'signup')::text, 'unticking the sign-up box records an opt-out');
select is((select marketing_opt_out from customer_contacts where customer_id = 'c0000000-0000-0000-0000-00000000000a'),
          false, 'other accounts are subscribed by default (opt-out model)');
update auth.users set raw_user_meta_data = raw_user_meta_data || '{"preferred_lang":"en"}'
 where id = 'c0000000-0000-0000-0000-00000000000a';
select is((select locale from customer_contacts where customer_id = 'c0000000-0000-0000-0000-00000000000a'), 'en',
          'a language change on the account follows to the contact');
update auth.users set email = 'test-contact-f2@example.test' where id = 'c0000000-0000-0000-0000-00000000000f';
select is((select email from customer_contacts where customer_id = 'c0000000-0000-0000-0000-00000000000f'),
          'test-contact-f2@example.test', 'an account email change follows to the contact');
select ok((select bool_and(unsubscribe_token ~ '^[0-9a-f]{64}$') and count(distinct unsubscribe_token) = count(*)
            from customer_contacts), 'each contact has its own 64-hex unsubscribe token');

-- ---------------------------------------------------------------- contacts from quotes and orders
set local role anon;
insert into r select 'quote', submit_quote_request(
  '{"name":"TEST Guest Quote","email":"Test-Guest-Quote@Example.test","phone":"0911111111","company":"TEST Guest Co",
    "city":"Misrata","requirements":"TEST ONLY: 10 safety helmets","locale":"ar"}', gen_random_uuid());
reset role;
select is((select row(name, phone, company, city, locale, source, customer_id is null)::text from customer_contacts
            where email = 'test-guest-quote@example.test'),
          row('TEST Guest Quote', '0911111111', 'TEST Guest Co', 'Misrata', 'ar', 'quote', true)::text,
          'a guest quote request creates a contact without an account');
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('c0000000-0000-0000-0000-000000000099', 'test-guest-quote@example.test', now(), '{"full_name":"Other Name"}');
select is((select row(customer_id, name, source)::text from customer_contacts where email = 'test-guest-quote@example.test'),
          row('c0000000-0000-0000-0000-000000000099'::uuid, 'TEST Guest Quote', 'quote')::text,
          'a later account with the same email is linked to the same contact, keeping its details');
select is((select count(*)::int from customer_contacts where email = 'test-guest-quote@example.test'), 1,
          'no duplicate contact');

-- Orders: a, b and c each place one order; admin ships and delivers them.
do $$
declare
  k text;
begin
  foreach k in array array['a', 'b', 'c', 'ad'] loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', 'c0000000-0000-0000-0000-0000000000' || lpad(k, 2, '0'), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into r select 'order-' || k, place_order('[{"variant_id":"c0200000-0000-0000-0000-000000000001","quantity":2}]',
      json_build_object('name', 'TEST Buyer ' || k, 'email', 'ignored@example.test', 'phone', '092000000' || length(k),
                        'company', null, 'city', 'Benghazi', 'address', 'TEST ONLY street 1', 'locale', 'en')::jsonb,
      gen_random_uuid());
    reset role;
  end loop;
end $$;
select is((select row(name, phone, city, locale, email)::text from customer_contacts
            where customer_id = 'c0000000-0000-0000-0000-00000000000a'),
          row('TEST Buyer a', '0920000001', 'Benghazi', 'en', 'test-contact-a@example.test')::text,
          'an order updates name, phone, city and language but keeps the account email');
select is((select company from customer_contacts where customer_id = 'c0000000-0000-0000-0000-00000000000a'),
          'TEST ONLY A Co', 'an empty field on the order does not erase the known company');

set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select mark_order_shipped((v ->> 'order_id')::uuid, true), mark_order_delivered((v ->> 'order_id')::uuid, true, true)
                   from r where k in ('order-a', 'order-b', 'order-c', 'order-ad') $$, 'fixture: four orders delivered');
reset role;
-- Everything above happened 120 days ago.
update orders set placed_at = now() - interval '120 days' where id in (select (v ->> 'order_id')::uuid from r where k like 'order-%');
update customer_contacts set last_activity_at = now() - interval '120 days' where email like 'test-contact-%';
-- b ordered again 10 days ago (delivered); c has an open order.
do $$
declare
  k text;
begin
  foreach k in array array['b', 'c'] loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', 'c0000000-0000-0000-0000-0000000000' || lpad(k, 2, '0'), 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into r select 'order2-' || k, place_order('[{"variant_id":"c0200000-0000-0000-0000-000000000001","quantity":1}]',
      json_build_object('name', 'TEST Buyer ' || k, 'email', 'ignored@example.test', 'phone', '0920000009',
                        'city', 'Tripoli', 'address', 'TEST ONLY street 2', 'locale', 'en')::jsonb, gen_random_uuid());
    reset role;
  end loop;
end $$;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select mark_order_shipped((v ->> 'order_id')::uuid, true), mark_order_delivered((v ->> 'order_id')::uuid, true, true)
                   from r where k = 'order2-b' $$, 'fixture: b''s second order delivered');
reset role;
update orders set placed_at = now() - interval '10 days' where id = (select (v ->> 'order_id')::uuid from r where k = 'order2-b');

-- ---------------------------------------------------------------- access control
set local role anon;
select throws_ok($$ select * from customer_contacts $$, '42501', null, 'anon cannot read contacts');
select throws_ok($$ select * from marketing_emails $$, '42501', null, 'anon cannot read the marketing outbox');
select throws_ok($$ select admin_list_contacts() $$, '42501', null, 'anon cannot list contacts');
select throws_ok($$ select queue_winback_emails() $$, '42501', null, 'anon cannot queue marketing emails');
reset role;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from customer_contacts), 0, 'customers read no contact rows (RLS)');
select is((select count(*)::int from marketing_emails), 0, 'customers read no marketing emails (RLS)');
select throws_ok($$ select admin_list_contacts() $$, '42501', 'not_authorized', 'customers cannot list contacts');
select throws_ok($$ select admin_update_contact(gen_random_uuid(), 'x', '{}') $$, '42501', 'not_authorized',
                 'customers cannot edit contacts');
select throws_ok($$ select admin_set_winback_enabled(true) $$, '42501', 'not_authorized',
                 'customers cannot switch the campaign on');
select throws_ok($$ select admin_winback_overview() $$, '42501', 'not_authorized', 'customers cannot see the campaign');
select throws_ok($$ select queue_winback_emails() $$, '42501', null, 'customers cannot queue marketing emails');
select throws_ok($$ select claim_marketing_email(gen_random_uuid()) $$, '42501', null, 'customers cannot claim emails');
select throws_ok($$ update customer_contacts set marketing_opt_out = false $$, '42501', null,
                 'customers cannot write the contacts table');
reset role;

-- ---------------------------------------------------------------- admin list
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
insert into r select 'list-all', admin_list_contacts(null, 'all', 50, 0);
select is((select count(*)::int from customer_contacts), (select (v ->> 'total')::int from r where k = 'list-all'),
          'admins read every contact; the list total matches');
select is((select x - 'id' - 'first_seen_at' - 'last_activity_at' - 'first_order_at' - 'last_order_at'
             - 'unsubscribed_at' - 'last_quote_at'
             from r, jsonb_array_elements(v -> 'rows') x where k = 'list-all' and x ->> 'email' = 'test-contact-b@example.test'),
          jsonb_build_object('email', 'test-contact-b@example.test', 'has_account', true, 'name', 'TEST Buyer b',
            'phone', '0920000009', 'company', null, 'city', 'Tripoli', 'locale', 'en', 'source', 'account',
            'tags', '[]'::jsonb, 'notes', null, 'subscribed', true, 'unsubscribed_via', null,
            'orders_count', 2, 'delivered_count', 2, 'open_orders', 0, 'total_spent_lyd', 15.000,
            'quotes_count', 0, 'review_rating', null, 'survey_rating', null, 'last_winback_at', null,
            'winback_ready', false),
          'a contact row carries live order figures (2 orders, 15.000 LYD collected)');
select is((select array_agg(x ->> 'email' order by x ->> 'email') from jsonb_array_elements(
             admin_list_contacts(null, 'winback_ready', 50, 0) -> 'rows') x),
          array['test-contact-a@example.test'],
          'only a is ready for the win-back email (b ordered recently, c has an open order, e unsubscribed, admin is staff)');
select is((select array_agg(x ->> 'email' order by x ->> 'email') from jsonb_array_elements(
             admin_list_contacts(null, 'quote_only', 50, 0) -> 'rows') x),
          array['test-guest-quote@example.test'], 'the quote-only filter');
select is((select array_agg(x ->> 'email' order by x ->> 'email') from jsonb_array_elements(
             admin_list_contacts(null, 'unsubscribed', 50, 0) -> 'rows') x),
          array['test-contact-e@example.test'], 'the unsubscribed filter');
select is((select (admin_list_contacts('misrata', 'all', 50, 0) ->> 'total')::int), 1, 'search matches the city');
select is((select (admin_list_contacts('%', 'all', 50, 0) ->> 'total')::int), 0, 'search wildcards are literal');
select is((select jsonb_array_length(admin_list_contacts(null, 'all', 2, 0) -> 'rows')), 2, 'paging limits the rows');
select throws_ok($$ select admin_list_contacts(null, 'everyone') $$, 'P0001', 'invalid_filter', 'unknown filters are refused');
select is((select admin_update_contact((select id from customer_contacts where email = 'test-contact-a@example.test'),
                                       '  Prefers phone calls  ', array[' VIP ', 'vip', 'Tripoli', ''])),
          '{"notes":"Prefers phone calls","tags":["tripoli","vip"]}'::jsonb,
          'admins save notes and tags (trimmed, lower-cased, de-duplicated)');
select throws_ok($$ select admin_update_contact((select id from customer_contacts where email = 'test-contact-a@example.test'),
                                               null, array[repeat('x', 41)]) $$,
                 'P0001', 'invalid_contact', 'tags longer than 40 characters are refused');
select is((select (admin_list_contacts('vip', 'all', 50, 0) ->> 'total')::int), 1, 'search matches tags');
select throws_ok($$ select admin_update_contact(gen_random_uuid(), 'x', '{}') $$, 'P0001', 'contact_not_found',
                 'unknown contacts are reported');
reset role;

-- ---------------------------------------------------------------- queueing rules
insert into r select 'token-a', to_jsonb(unsubscribe_token) from customer_contacts where email = 'test-contact-a@example.test';
-- A Thursday at 10:00 Libya time in the current week.
insert into r values ('thu10', to_jsonb((date_trunc('week', now() at time zone 'Africa/Tripoli')
                                         + interval '3 days 10 hours') at time zone 'Africa/Tripoli'));
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 0,
          'nothing is queued while the campaign is off (the default)');
reset role;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select is(admin_set_winback_enabled(true), '{"enabled":true,"changed":true}'::jsonb, 'an admin switches it on');
select is((select admin_winback_overview() - 'updated_at' - 'recent'),
          '{"enabled":true,"after_days":90,"repeat_months":6,"daily_cap":50,"ready_now":1,"sent_30_days":0,
            "sent_total":0,"waiting":0,"unsubscribed":1}'::jsonb, 'the overview shows the rules and one ready contact');
reset role;
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz + interval '1 day') from r where k = 'thu10'), 0,
          'nothing is queued on a Friday');
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz + interval '10 hours') from r where k = 'thu10'), 0,
          'nothing is queued at 20:00 Libya time');
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 1,
          'one email is queued on a weekday morning');
select is((select row(m.recipient, m.status, m.campaign)::text from marketing_emails m),
          row('test-contact-a@example.test', 'pending', 'winback')::text, 'for contact a');
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 0,
          'a second run queues nothing more');
select is((select count(*)::int from claim_due_marketing_emails()), 1, 'the queued email is due');

-- ---------------------------------------------------------------- claim and complete
insert into r select 'claim', claim_marketing_email((select id from marketing_emails));
select is((select v - 'email' from r where k = 'claim'), '{"state":"claimed"}'::jsonb, 'the email is claimed');
select is((select (v -> 'email') - 'email_id' - 'unsubscribe_token' from r where k = 'claim'),
          '{"campaign":"winback","recipient":"test-contact-a@example.test","locale":"en","name":"TEST Buyer a","attempt":1}'::jsonb,
          'with the contact''s current email, name and language');
select is((select v #>> '{email,unsubscribe_token}' from r where k = 'claim'),
          (select v #>> '{}' from r where k = 'token-a'),
          'and the contact''s unsubscribe token');
select is((select claim_marketing_email((select id from marketing_emails)) ->> 'state'), 'in_progress',
          'a second claim while sending is refused');
select lives_ok($$ select complete_marketing_email((select id from marketing_emails), true, 're_test_1') $$, 'completed as sent');
select is((select claim_marketing_email((select id from marketing_emails)) ->> 'state'), 'already_sent',
          'a sent email is never claimed again');
select is((select count(*)::int from claim_due_marketing_emails()), 0, 'nothing else is due');
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz + interval '7 days') from r where k = 'thu10'), 0,
          'the same contact is not emailed again within 6 months');
reset role;
-- Seven months later a is eligible again.
update marketing_emails set created_at = created_at - interval '7 months', sent_at = sent_at - interval '7 months';
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 1,
          'after 6 months the contact can be emailed again');
reset role;

-- ---------------------------------------------------------------- rules re-checked at send time
-- a places a new order before the queued email goes out.
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
insert into r select 'order3-a', place_order('[{"variant_id":"c0200000-0000-0000-0000-000000000001","quantity":1}]',
  '{"name":"TEST Buyer a","email":"x@example.test","phone":"0920000001","city":"Benghazi","address":"TEST ONLY street 1","locale":"en"}',
  gen_random_uuid());
reset role;
set local role service_role;
select is((select claim_marketing_email((select id from marketing_emails where status = 'pending'))),
          '{"state":"skipped","reason":"open_order"}'::jsonb, 'a customer with an open order is skipped at send time');
reset role;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select cancel_order((select (v ->> 'order_id')::uuid from r where k = 'order3-a'),
                                      'customer_request', true, null, null) $$, 'fixture: the new order is cancelled');
reset role;
delete from marketing_emails where status = 'skipped';
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 0,
          'an order placed recently (even cancelled) counts as recent activity');
reset role;
update orders set placed_at = now() - interval '100 days' where id = (select (v ->> 'order_id')::uuid from r where k = 'order3-a');
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 1, 'queued again');
reset role;

-- ---------------------------------------------------------------- unsubscribe link (no sign-in)
set local role anon;
select is((select unsubscribe_marketing('0' || repeat('a', 62))), '{"state":"not_found"}'::jsonb, 'a malformed token is refused');
select is((select unsubscribe_marketing(repeat('a', 64))), '{"state":"not_found"}'::jsonb, 'an unknown token finds nothing');
select is(unsubscribe_marketing(null), '{"state":"not_found"}'::jsonb, 'a null token finds nothing');
reset role;
set local role anon;
select is((select unsubscribe_marketing(v #>> '{}') from r where k = 'token-a'),
          '{"state":"unsubscribed","email":"t***@example.test","locale":"en"}'::jsonb,
          'one click unsubscribes, showing only a masked email');
select is((select unsubscribe_marketing(v #>> '{}') ->> 'state' from r where k = 'token-a'), 'already_unsubscribed',
          'a second click is harmless');
reset role;
select is((select row(marketing_opt_out, marketing_opt_out_source)::text from customer_contacts
            where email = 'test-contact-a@example.test'), row(true, 'unsubscribe_link')::text, 'the opt-out is recorded');
select is((select row(status, skip_reason)::text from marketing_emails where status <> 'sent'),
          row('skipped', 'unsubscribed')::text, 'the queued email is cancelled at once');
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 0,
          'unsubscribed contacts are never queued');
reset role;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is(my_marketing_preference(), '{"subscribed":false}'::jsonb, 'the account page shows the unsubscribe');
reset role;
set local role anon;
select is((select resubscribe_marketing(v #>> '{}') from r where k = 'token-a'), '{"state":"subscribed"}'::jsonb,
          'the unsubscribe page can undo it');
reset role;

-- ---------------------------------------------------------------- the customer's own setting
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-00000000000d","role":"authenticated"}';
set local role authenticated;
select is(my_marketing_preference(), '{"subscribed":true}'::jsonb, 'subscribed by default');
select is(set_my_marketing_preference(false, 'checkout'), '{"subscribed":false}'::jsonb, 'the checkout box can opt out');
select is(my_marketing_preference(), '{"subscribed":false}'::jsonb, 'and it is saved');
select is(set_my_marketing_preference(true, 'account'), '{"subscribed":true}'::jsonb, 'the account page can opt back in');
select throws_ok($$ select set_my_marketing_preference(false, 'admin') $$, 'P0001', 'invalid_request',
                 'customers cannot claim another source');
reset role;
select is((select row(marketing_opt_out, marketing_opt_out_at is null)::text from customer_contacts
            where customer_id = 'c0000000-0000-0000-0000-00000000000d'), row(false, true)::text, 'opting in clears the opt-out');
set local role anon;
select throws_ok($$ select my_marketing_preference() $$, '42501', null, 'anon has no own preference');
reset role;

-- ---------------------------------------------------------------- switching off; admin opt-out
set local role service_role;
select is((select queue_winback_emails(50, (v #>> '{}')::timestamptz) from r where k = 'thu10'), 1, 'a is queued again');
reset role;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select is(admin_set_winback_enabled(false), '{"enabled":false,"changed":true}'::jsonb, 'an admin switches it off');
select is((select count(*)::int from marketing_emails where status = 'pending'), 0,
          'switching off cancels every unsent win-back email');
select is((select admin_unsubscribe_contact((select id from customer_contacts where email = 'test-contact-b@example.test'))),
          '{"subscribed":false}'::jsonb, 'an admin records an unsubscribe request');
select is((select marketing_opt_out_source from customer_contacts where email = 'test-contact-b@example.test'), 'admin',
          'with the admin as source');
reset role;

select * from finish();
rollback;
