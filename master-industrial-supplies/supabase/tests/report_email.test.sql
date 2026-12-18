-- pgTAP tests for the monthly report email (supabase/migrations/20261220090000_monthly_report_email.sql).
-- Rolled back at the end. All fixtures are TEST ONLY.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(30);

insert into auth.users (id, email, email_confirmed_at) values
  ('be000000-0000-0000-0000-00000000000a', 'test-report-mail-customer@example.test', now()),
  ('be000000-0000-0000-0000-0000000000ad', 'test-report-mail-admin@example.test', now());
insert into staff_members (user_id, role) values ('be000000-0000-0000-0000-0000000000ad', 'admin');
-- Start from a known state whatever the database holds.
update app_private.report_settings set monthly_enabled = false, recipients = '{}';
delete from report_emails;
create temp table r (k text primary key, v jsonb);
grant all on r to anon, authenticated, service_role;

-- ---------------------------------------------------------------- access
set local role anon;
select throws_ok($$ select admin_report_email_settings() $$, '42501', null, 'anon cannot read the report email settings');
select throws_ok($$ select queue_monthly_report() $$, '42501', null, 'anon cannot queue reports');
select throws_ok($$ select * from report_emails $$, '42501', null, 'anon cannot read the outbox');
reset role;
set local request.jwt.claims = '{"sub":"be000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select admin_set_report_email(true, array['x@example.test']) $$, '42501', 'not_authorized',
                 'customers cannot change the report email');
select throws_ok($$ select admin_send_report_now() $$, '42501', 'not_authorized', 'customers cannot send a report');
select throws_ok($$ select admin_reports('2026-11-01', '2026-11-30') $$, '42501', 'not_authorized',
                 'customers still cannot read reports');
select throws_ok($$ select claim_report_email(gen_random_uuid()) $$, '42501', null, 'customers cannot claim report emails');
reset role;

-- ---------------------------------------------------------------- settings (admin)
set local request.jwt.claims = '{"sub":"be000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select is((select admin_report_email_settings() - 'recent'), '{"enabled":false,"recipients":[]}'::jsonb,
          'off and without recipients by default');
select throws_ok($$ select admin_set_report_email(true, '{}') $$, 'P0001', 'recipients_required',
                 'switching on needs a recipient');
select throws_ok($$ select admin_set_report_email(true, array['not-an-email']) $$, 'P0001', 'invalid_recipients',
                 'invalid addresses are refused');
select throws_ok($$ select admin_set_report_email(true, array['a@x.test','b@x.test','c@x.test','d@x.test','e@x.test','f@x.test']) $$,
                 'P0001', 'invalid_recipients', 'at most 5 recipients');
select is(admin_set_report_email(true, array['  Owner@Example.test ', 'owner@example.test', '', 'second@example.test']),
          '{"enabled":true,"recipients":["owner@example.test","second@example.test"]}'::jsonb,
          'recipients are trimmed, lower-cased and de-duplicated, in order');
select is((select admin_reports('2026-11-01', '2026-11-30') #>> '{period,days}')::int, 30,
          'admins still read reports (now built by build_report)');
reset role;

-- ---------------------------------------------------------------- queueing rules
set local role service_role;
select is(queue_monthly_report('2026-12-01 07:30+02'), 0, 'not before 08:00 on the 1st (Libya time)');
select is(queue_monthly_report('2026-12-01 08:05+02'), 1, 'queued from 08:00 on the 1st');
select is((select row(period_start, manual, recipients)::text from report_emails),
          row('2026-11-01'::date, false, array['owner@example.test','second@example.test'])::text,
          'for the month just ended, to the saved recipients');
select is(queue_monthly_report('2026-12-03 10:00+02'), 0, 'only once per month');
select is(queue_monthly_report('2027-01-09 10:00+02'), 0, 'not after the 7th (no late surprise)');
select is(queue_monthly_report('2027-01-07 10:00+02'), 1, 'catches up within the first week');
select is((select count(*)::int from claim_due_report_emails()), 2, 'both are due');

-- ---------------------------------------------------------------- claim and complete
insert into r select 'claim', claim_report_email((select id from report_emails where period_start = '2026-11-01'));
select is((select (v -> 'email') - 'email_id' - 'report' from r where k = 'claim'),
          '{"period_start":"2026-11-01","period_end":"2026-11-30","manual":false,
            "recipients":["owner@example.test","second@example.test"],"attempt":1}'::jsonb,
          'the claim carries the month and the recipients');
select is((select v #> '{email,report,period}' from r where k = 'claim'),
          '{"from":"2026-11-01","to":"2026-11-30","days":30,"previous_from":"2026-10-02","previous_to":"2026-10-31"}'::jsonb,
          'and the report of that month');
select is((select claim_report_email((select id from report_emails where period_start = '2026-11-01')) ->> 'state'),
          'in_progress', 'a second claim while sending is refused');
select lives_ok($$ select complete_report_email((select id from report_emails where period_start = '2026-11-01'), true, 're_test') $$,
                'completed as sent');
select is((select claim_report_email((select id from report_emails where period_start = '2026-11-01')) ->> 'state'),
          'already_sent', 'a sent report is never sent again');
reset role;

-- ---------------------------------------------------------------- send now; switch off
set local request.jwt.claims = '{"sub":"be000000-0000-0000-0000-0000000000ad","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select admin_send_report_now(), admin_send_report_now(), admin_send_report_now() $$,
                'an admin can send last month''s report now');
select throws_ok($$ select admin_send_report_now() $$, 'P0001', 'too_many_requests', 'at most 3 times per hour');
select is((select jsonb_array_length(admin_report_email_settings() -> 'recent')), 5, 'the screen lists recent report emails');
select lives_ok($$ select admin_set_report_email(false, array['owner@example.test']) $$, 'an admin switches it off');
reset role;
set local role service_role;
select is(queue_monthly_report('2027-02-01 09:00+02'), 0, 'nothing is queued while switched off');
reset role;

select * from finish();
rollback;
