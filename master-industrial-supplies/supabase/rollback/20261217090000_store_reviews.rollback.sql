-- Manual rollback for 20261217090000_store_reviews.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261217090000 from supabase_migrations.schema_migrations.
-- Refuses to run if any review exists (customer content would be lost).
begin;

do $$ begin
  if exists (select 1 from public.store_reviews) then
    raise exception 'rollback refused: store_reviews holds data';
  end if;
end $$;

drop function public.moderate_store_review(uuid, public.review_status);
drop function public.submit_store_review(jsonb);
drop function public.my_store_review();
drop function public.list_store_reviews(integer);
drop table public.store_reviews;
drop type public.review_status;

commit;
