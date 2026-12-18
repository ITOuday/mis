-- Manual rollback for 20261218090000_customer_contacts_winback.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261218090000 from supabase_migrations.schema_migrations.
-- Refuses to run if a marketing email was sent or a contact has staff notes/tags or an opt-out
-- (that would lose consent records or staff work). Contacts themselves are rebuilt from orders,
-- quotes and accounts if the migration is applied again.
begin;

do $$ begin
  if exists (select 1 from public.marketing_emails where status = 'sent')
     or exists (select 1 from public.customer_contacts
                 where marketing_opt_out or notes is not null or cardinality(tags) > 0) then
    raise exception 'rollback refused: contacts or marketing emails hold data that would be lost';
  end if;
end $$;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'mis-dispatch-marketing-emails'$q$;
  end if;
end $$;

drop trigger customer_contact_sync on auth.users;
drop trigger customer_contact_sync on public.orders;
drop trigger customer_contact_sync on public.quote_requests;
drop trigger customer_contact_activity on public.store_reviews;
drop trigger customer_contact_activity on public.order_surveys;

drop function app_private.dispatch_marketing_emails();
drop function public.admin_set_winback_enabled(boolean);
drop function public.admin_winback_overview();
drop function public.admin_unsubscribe_contact(uuid);
drop function public.admin_update_contact(uuid, text, text[]);
drop function public.admin_list_contacts(text, text, integer, integer);
drop function public.set_my_marketing_preference(boolean, text);
drop function public.my_marketing_preference();
drop function public.resubscribe_marketing(text);
drop function public.unsubscribe_marketing(text);
drop function app_private.mask_email(text);
drop function public.complete_marketing_email(uuid, boolean, text, text);
drop function public.claim_marketing_email(uuid);
drop function public.claim_due_marketing_emails(integer);
drop function public.queue_winback_emails(integer, timestamptz);
drop function app_private.winback_candidates(timestamptz);
drop function app_private.contact_activity();
drop function app_private.contact_from_quote();
drop function app_private.contact_from_order();
drop function app_private.contact_from_auth_user();
drop function app_private.upsert_contact(uuid, text, text, text, text, text, text, text, timestamptz, boolean);
drop table public.marketing_emails;
drop table public.customer_contacts;
drop table app_private.marketing_settings;

commit;
