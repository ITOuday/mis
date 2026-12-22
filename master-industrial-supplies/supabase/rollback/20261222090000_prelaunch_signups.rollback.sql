-- Manual rollback for 20261222090000_prelaunch_signups.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261222090000 from supabase_migrations.schema_migrations.
-- Refuses to run if any sign-up or any contact with source 'prelaunch' exists (that would lose
-- people's details and consent records).
begin;

do $$ begin
  if exists (select 1 from public.prelaunch_signups)
     or exists (select 1 from public.customer_contacts where source = 'prelaunch') then
    raise exception 'rollback refused: pre-launch sign-ups or contacts exist';
  end if;
end $$;

drop function public.admin_delete_prelaunch_signup(uuid);
drop function public.admin_update_prelaunch_signup(uuid, text, text);
drop function public.complete_prelaunch_email(uuid, boolean, text, text);
drop function public.claim_prelaunch_email(uuid);
drop function public.submit_prelaunch_signup(jsonb, uuid);
drop table public.prelaunch_signups;

alter table public.customer_contacts drop constraint customer_contacts_source_check;
alter table public.customer_contacts add constraint customer_contacts_source_check
  check (source in ('account', 'order', 'quote'));

commit;
