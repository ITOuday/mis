-- pgTAP tests for pre-launch sign-ups (supabase/migrations/20261222090000_prelaunch_signups.sql and
-- 20261222120000_prelaunch_customer_type.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(69);

insert into auth.users (id, email, email_confirmed_at) values
  ('ae000000-0000-0000-0000-0000000000aa', 'test-pre-admin@example.test', now()),
  ('ae000000-0000-0000-0000-0000000000bb', 'test-pre-manager@example.test', now()),
  ('ae000000-0000-0000-0000-0000000000dd', 'test-pre-customer@example.test', now());
insert into staff_members (user_id, role) values
  ('ae000000-0000-0000-0000-0000000000aa', 'admin'),
  ('ae000000-0000-0000-0000-0000000000bb', 'catalog_manager');
-- An existing customer contact with its own details, and one who unsubscribed.
update customer_contacts set name = 'TEST Existing Name', city = 'Benghazi', locale = 'en'
 where email = 'test-pre-customer@example.test';
insert into customer_contacts (email, name, source, marketing_opt_out, marketing_opt_out_at, marketing_opt_out_source)
values ('test-pre-unsub@example.test', 'TEST Unsub', 'quote', true, now(), 'unsubscribe_link');

create temp table r (k text primary key, v jsonb);
grant all on r to public;
create temp table body (v jsonb);
insert into body values ('{"customer_type":"business","name":"  Test   Buyer ","email":" Test.Pre@Example.TEST ","phone":"+218 91 000 0001",
  "company":"TEST ONLY Co","city":"Tripoli","sector":"construction",
  "categories":["safety-ppe","tooling","safety-ppe","other"],
  "needs":"TEST ONLY: gloves and helmets for 40 workers.\r\nMonthly.","purchase_frequency":"monthly",
  "order_size":"5k_20k","current_channel":"local_shops","contact_method":"whatsapp",
  "wish":"Fast delivery to sites","locale":"ar","consent":true}');
grant all on body to public;

-- ---------------------------------------------------------------- anon: submit
set local role anon;
insert into r select 's1', submit_prelaunch_signup((select v from body), 'af000000-0000-0000-0000-000000000001');
select ok((select (v ->> 'created')::boolean and (v ->> 'email_queued')::boolean and v ? 'id' from r where k = 's1'),
          'a visitor can sign up; the thank-you email is queued');
select is((select submit_prelaunch_signup((select v from body), 'af000000-0000-0000-0000-000000000001') ->> 'id'),
          (select v ->> 'id' from r where k = 's1'), 'retrying with the same key returns the same sign-up');
select is((select (submit_prelaunch_signup((select v from body), 'af000000-0000-0000-0000-000000000001') ->> 'created')::boolean),
          false, 'and does not create another');
select throws_ok($$ select * from prelaunch_signups $$, '42501', null, 'anon cannot read sign-ups');
select throws_ok($$ select claim_prelaunch_email(gen_random_uuid()) $$, '42501', null, 'anon cannot claim the email');
select throws_ok($$ select complete_prelaunch_email(gen_random_uuid(), true) $$, '42501', null, 'anon cannot complete the email');
select throws_ok($$ select admin_update_prelaunch_signup(gen_random_uuid(), 'spam', null) $$, '42501', null, 'anon cannot update');
select throws_ok($$ select admin_delete_prelaunch_signup(gen_random_uuid()) $$, '42501', null, 'anon cannot delete');

-- duplicates (another key): nothing changes, nothing is revealed but created = false
select is((select submit_prelaunch_signup((select v from body) || '{"name":"Someone Else"}', gen_random_uuid())),
          '{"created": false, "email_queued": false}'::jsonb, 'the same email again changes nothing');
select is((select submit_prelaunch_signup((select v from body) || '{"email":null,"phone":"00218-91-000-0001","contact_method":null}', gen_random_uuid()) ->> 'created'),
          'true', 'a different phone format with other digits is a new sign-up');
select is((select submit_prelaunch_signup((select v from body) || '{"email":"other@example.test","phone":"+218 (91) 000-0001"}', gen_random_uuid()) ->> 'created'),
          'false', 'the same phone number (other formatting) again changes nothing');

-- validation
select throws_ok($$ select submit_prelaunch_signup((select v from body) - 'consent', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'consent is required');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"consent":"true"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'consent must be the value true');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"name":"X"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'a name is required');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"email":"","phone":"","contact_method":null}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'an email or a phone number is required');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"email":"nope"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'the email must look like an email');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"phone":"call me"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'the phone may hold only digits, spaces, + ( ) -');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"city":" "}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'a city is required');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"needs":"abc"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'what they need is required (5+ characters)');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || jsonb_build_object('needs', repeat('x', 2001)), gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'needs are limited to 2000 characters');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"categories":[]}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'at least one category is required');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"categories":["no-such-dept"]}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'categories must be departments');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"categories":["gloves"]}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'a subcategory is not accepted');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"categories":"tooling"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'categories must be a list');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"sector":"pirates"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'sector must be one of the options');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"purchase_frequency":"daily"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'frequency must be one of the options');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"order_size":"huge"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'order size must be one of the options');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"current_channel":"magic"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'channel must be one of the options');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"email":null,"contact_method":"email"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'contact by email needs an email address');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"phone":null,"contact_method":"whatsapp"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'contact by WhatsApp needs a phone number');
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"customer_type":"reseller"}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'customer type is business or personal');
insert into r select 'p1', submit_prelaunch_signup((select v from body)
  || '{"customer_type":"personal","email":"test-pre-person@example.test","phone":null,"company":null,"sector":null,"contact_method":null}',
  gen_random_uuid());
insert into r select 'p2', submit_prelaunch_signup((select v from body) - 'customer_type'
  || '{"email":"test-pre-notype@example.test","phone":null,"contact_method":null}', gen_random_uuid());
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"name":5}', gen_random_uuid()) $$,
                 'P0001', 'invalid_request', 'fields must be text');

-- existing contacts
insert into r select 's2', submit_prelaunch_signup((select v from body)
  || '{"email":"test-pre-customer@example.test","phone":"+218 92 000 0002","name":"Changed Name","city":"Misrata","locale":"ar"}',
  gen_random_uuid());
insert into r select 's3', submit_prelaunch_signup((select v from body)
  || '{"email":"test-pre-unsub@example.test","phone":"+218 92 000 0003"}', gen_random_uuid());
reset role;

-- ---------------------------------------------------------------- stored data
select is((select row(contact_name, email, company, city, sector, categories, purchase_frequency, locale, status, email_status)::text
             from prelaunch_signups where id = (select (v ->> 'id')::uuid from r where k = 's1')),
          row('Test Buyer', 'test.pre@example.test', 'TEST ONLY Co', 'Tripoli', 'construction',
              array['safety-ppe','tooling','other'], 'monthly', 'ar', 'new', 'pending')::text,
          'details are trimmed, the email lower-cased and categories de-duplicated');
select is((select array_agg(coalesce(customer_type, 'none') order by email) from prelaunch_signups
            where email in ('test.pre@example.test', 'test-pre-person@example.test', 'test-pre-notype@example.test')),
          array['none', 'personal', 'business'], 'business / personal is stored; leaving it out still works');
select is((select needs from prelaunch_signups where id = (select (v ->> 'id')::uuid from r where k = 's1')),
          E'TEST ONLY: gloves and helmets for 40 workers.\nMonthly.', 'line breaks are normalized in the needs text');
select is((select row(c.name, c.phone, c.company, c.city, c.locale, c.source, c.marketing_opt_out)::text
             from customer_contacts c where c.email = 'test.pre@example.test'),
          row('Test Buyer', '+218 91 000 0001', 'TEST ONLY Co', 'Tripoli', 'ar', 'prelaunch', false)::text,
          'a new contact is created with source prelaunch');
select is((select contact_id from prelaunch_signups where id = (select (v ->> 'id')::uuid from r where k = 's1')),
          (select id from customer_contacts where email = 'test.pre@example.test'), 'the sign-up is linked to the contact');
select is((select row(email_status, contact_id)::text from prelaunch_signups where phone_digits = '00218910000001'),
          row(null, null)::text, 'a phone-only sign-up has no email and no contact');
select is((select row(c.name, c.city, c.locale, c.source, c.phone)::text from customer_contacts c
            where c.email = 'test-pre-customer@example.test'),
          row('TEST Existing Name', 'Benghazi', 'en', 'account', '+218 92 000 0002')::text,
          'an existing contact keeps its details, language and source; only blanks are filled');
select is((select email_status from prelaunch_signups where email = 'test-pre-unsub@example.test'), 'skipped',
          'no thank-you email for a contact who unsubscribed');
select ok((select marketing_opt_out from customer_contacts where email = 'test-pre-unsub@example.test'),
          'and the unsubscribe is kept');
select ok((select relrowsecurity from pg_class where oid = 'public.prelaunch_signups'::regclass), 'RLS is on');

-- ---------------------------------------------------------------- who can read
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000dd","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from prelaunch_signups), 0, 'a customer reads no sign-ups');
select throws_ok($$ select admin_update_prelaunch_signup((select id from prelaunch_signups limit 1), 'spam', null) $$,
                 '42501', 'not_authorized', 'a customer cannot update');
select throws_ok($$ insert into prelaunch_signups (contact_name, email, city, categories, needs, idempotency_key)
                    values ('XX', 'x@example.test', 'Tripoli', '{other}', 'hello', gen_random_uuid()) $$,
                 '42501', null, 'nobody inserts directly');
reset role;
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000bb","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from prelaunch_signups), 0, 'a catalog manager reads no sign-ups');
select throws_ok($$ select admin_delete_prelaunch_signup(gen_random_uuid()) $$, '42501', 'not_authorized',
                 'a catalog manager cannot delete');
reset role;
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from prelaunch_signups), 6, 'an admin reads every sign-up');
select lives_ok($$ select admin_update_prelaunch_signup((select (v ->> 'id')::uuid from r where k = 's1'), 'contacted', '  Called on Sunday ') $$,
                'an admin sets the status and a note');
select throws_ok($$ select admin_update_prelaunch_signup((select (v ->> 'id')::uuid from r where k = 's1'), 'won', null) $$,
                 'P0001', 'invalid_status', 'only new / contacted / spam');
select throws_ok($$ select admin_update_prelaunch_signup(gen_random_uuid(), 'spam', null) $$,
                 'P0002', 'not_found', 'an unknown sign-up is reported');
select throws_ok($$ update prelaunch_signups set status = 'spam' $$, '42501', null, 'even an admin cannot update directly');
reset role;
select is((select row(status, staff_note)::text from prelaunch_signups where id = (select (v ->> 'id')::uuid from r where k = 's1')),
          row('contacted', 'Called on Sunday')::text, 'status and trimmed note are saved');

-- ---------------------------------------------------------------- thank-you email (service_role)
-- service_role cannot read the table; look the ids up first.
insert into r select 'phone_only', to_jsonb(id) from prelaunch_signups where phone_digits = '00218910000001';
insert into r select 'unsub', to_jsonb(id) from prelaunch_signups where email = 'test-pre-unsub@example.test';
set local role service_role;
insert into r select 'c1', claim_prelaunch_email((select (v ->> 'id')::uuid from r where k = 's1'));
select is((select v ->> 'state' from r where k = 'c1'), 'claimed', 'service_role claims the thank-you email');
select is((select row(v #>> '{email,recipient}', v #>> '{email,locale}', v #>> '{email,name}')::text from r where k = 'c1'),
          row('test.pre@example.test', 'ar', 'Test Buyer')::text, 'with the recipient, language and name');
select is((select claim_prelaunch_email((select (v ->> 'id')::uuid from r where k = 's1')) ->> 'state'), 'in_progress',
          'a second claim while sending is refused');
reset role;
select is((select v #>> '{email,unsubscribe_token}' from r where k = 'c1'),
          (select unsubscribe_token from customer_contacts where email = 'test.pre@example.test'),
          'and the contact''s unsubscribe token');
set local role service_role;
select lives_ok($$ select complete_prelaunch_email((select (v ->> 'id')::uuid from r where k = 's1'), true, 'resend-test-id') $$,
                'service_role records the email as sent');
select is((select claim_prelaunch_email((select (v ->> 'id')::uuid from r where k = 's1')) ->> 'state'), 'already_sent',
          'the email is never sent twice');
select is((select claim_prelaunch_email((select (v #>> '{}')::uuid from r where k = 'phone_only')) ->> 'state'),
          'not_found', 'a phone-only sign-up has no email to claim');
select is((select claim_prelaunch_email(gen_random_uuid()) ->> 'state'), 'not_found', 'an unknown id claims nothing');
select is((select claim_prelaunch_email((select (v #>> '{}')::uuid from r where k = 'unsub')) ->> 'state'),
          'skipped', 'a skipped email stays skipped');
reset role;
-- unsubscribed after signing up
update customer_contacts set marketing_opt_out = true, marketing_opt_out_at = now(), marketing_opt_out_source = 'admin'
 where email = 'test-pre-customer@example.test';
set local role service_role;
select is((select claim_prelaunch_email((select (v ->> 'id')::uuid from r where k = 's2')) ->> 'state'), 'skipped',
          'unsubscribing before the email goes out skips it');
reset role;
-- attempts and age limits
insert into prelaunch_signups (contact_name, email, city, categories, needs, idempotency_key, email_status, email_attempts, contact_id)
values ('TEST Tries', 'test-pre-tries@example.test', 'Tripoli', '{other}', 'TEST ONLY', gen_random_uuid(), 'failed', 5,
        (select id from customer_contacts where email = 'test.pre@example.test')),
       ('TEST Old', 'test-pre-old@example.test', 'Tripoli', '{other}', 'TEST ONLY', gen_random_uuid(), 'pending', 0,
        (select id from customer_contacts where email = 'test.pre@example.test'));
update prelaunch_signups set submitted_at = now() - interval '3 days' where email = 'test-pre-old@example.test';
insert into r select 'tries', to_jsonb(id) from prelaunch_signups where email = 'test-pre-tries@example.test';
insert into r select 'old', to_jsonb(id) from prelaunch_signups where email = 'test-pre-old@example.test';
set local role service_role;
select is((select claim_prelaunch_email((select (v #>> '{}')::uuid from r where k = 'tries')) ->> 'state'),
          'gave_up', 'at most 5 attempts');
select is((select claim_prelaunch_email((select (v #>> '{}')::uuid from r where k = 'old')) ->> 'state'),
          'gave_up', 'no thank-you email after 2 days');
reset role;

-- ---------------------------------------------------------------- rate limit
insert into prelaunch_signups (contact_name, phone, city, categories, needs, idempotency_key)
select 'TEST Flood', '+218 93 000 ' || lpad(g::text, 4, '0'), 'Tripoli', '{other}', 'TEST ONLY', gen_random_uuid()
  from generate_series(1, 60) g;
set local role anon;
select throws_ok($$ select submit_prelaunch_signup((select v from body) || '{"email":"test-pre-late@example.test","phone":"+218 94 000 0001"}', gen_random_uuid()) $$,
                 'P0001', 'rate_limited', 'more than 60 sign-ups in 10 minutes are refused');
reset role;

-- ---------------------------------------------------------------- delete
set local request.jwt.claims = '{"sub":"ae000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select admin_delete_prelaunch_signup((select (v ->> 'id')::uuid from r where k = 's1')) $$,
                'an admin deletes a sign-up');
reset role;
select is((select count(*)::int from prelaunch_signups where email = 'test.pre@example.test'), 0, 'the sign-up is gone');
select is((select count(*)::int from customer_contacts where email = 'test.pre@example.test'), 1, 'the contact stays');

select * from finish();
rollback;
