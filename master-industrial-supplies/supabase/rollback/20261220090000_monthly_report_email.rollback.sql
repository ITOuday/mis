-- Manual rollback for 20261220090000_monthly_report_email.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261220090000 from supabase_migrations.schema_migrations. admin_reports keeps working:
-- it is restored to its self-contained version by re-running its definition from
-- 20261219090000_reports.sql after this script (copy that create function, as create or replace).
begin;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'mis-dispatch-report-emails'$q$;
  end if;
end $$;
drop function app_private.dispatch_report_emails();
drop function public.admin_send_report_now();
drop function public.admin_set_report_email(boolean, text[]);
drop function public.admin_report_email_settings();
drop function public.complete_report_email(uuid, boolean, text, text);
drop function public.claim_report_email(uuid);
drop function public.claim_due_report_emails(integer);
drop function public.queue_monthly_report(timestamptz);
drop table public.report_emails;
drop table app_private.report_settings;
commit;
