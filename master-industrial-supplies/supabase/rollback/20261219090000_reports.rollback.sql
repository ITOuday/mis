-- Manual rollback for 20261219090000_reports.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval, and remove
-- version 20261219090000 from supabase_migrations.schema_migrations.
-- The search log is anonymous statistics; dropping it loses only that history.
begin;
drop function public.admin_reports(date, date);
drop function public.log_search(text, integer, text);
drop table public.search_log;
commit;
