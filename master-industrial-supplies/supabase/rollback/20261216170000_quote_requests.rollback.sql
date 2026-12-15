-- Manual rollback for 20261216170000_quote_requests.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261216170000 from supabase_migrations.schema_migrations.
-- Refuses to run if any quote request exists (customer data would be lost).
begin;

do $$ begin
  if exists (select 1 from public.quote_requests) then
    raise exception 'rollback refused: quote_requests holds data';
  end if;
end $$;

drop function public.complete_quote_email(uuid, boolean, text, text);
drop function public.claim_quote_email(uuid);
drop function public.close_quote_request(uuid, public.quote_outcome, text);
drop function public.review_quote_request(uuid);
drop function public.submit_quote_request(jsonb, uuid);
drop table public.quote_emails;
drop table public.quote_requests;
drop sequence public.quote_number_seq;
drop type public.quote_outcome;
drop type public.quote_status;

commit;
