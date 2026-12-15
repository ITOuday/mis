-- Manual rollback for 20261216150000_brands_storefront.sql and 20261216150100_brands_seed.sql.
-- Deliberately outside migrations/. Run as the database owner in one transaction, only with
-- explicit owner approval, and remove both versions from supabase_migrations.schema_migrations.
-- Refuses to run if it would lose data: uploaded logos, websites, or products that use a seeded brand.
-- Seeded brands are removed only while nothing references them; other brands are kept.
begin;

do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'brand-logos') then
    raise exception 'rollback refused: brand-logos still holds objects';
  end if;
  if exists (select 1 from public.brands where logo_path is not null or website_url is not null) then
    raise exception 'rollback refused: brands hold logos or websites';
  end if;
  if exists (select 1 from public.brands where parent_id is not null
              and slug not in ('loctite', 'bonderite', 'teroson')) then
    raise exception 'rollback refused: staff linked brands to parents';
  end if;
  if exists (select 1 from public.products p join public.brands b on b.id = p.brand_id
              where b.slug in ('henkel', 'loctite', 'bonderite', 'teroson', 'knipex', 'wera', 'showa', 'hazet',
                               'bosch-professional', 'microtech', 'bessey')) then
    raise exception 'rollback refused: products use seeded brands';
  end if;
end $$;

-- Seed (children first, because of the parent foreign key).
update public.brands set parent_id = null where slug in ('loctite', 'bonderite', 'teroson');
delete from public.brands where slug in ('henkel', 'loctite', 'bonderite', 'teroson', 'knipex', 'wera', 'showa',
                                         'hazet', 'bosch-professional', 'microtech', 'bessey');

drop policy brands_logo_requires_object_insert on public.brands;
drop policy brands_logo_requires_object_update on public.brands;
drop policy brand_logos_staff_read on storage.objects;
drop policy brand_logos_staff_insert on storage.objects;
drop policy brand_logos_staff_delete on storage.objects;
-- Hosted Storage blocks direct deletes unless this flag is set (the bucket is verified empty above).
set local storage.allow_delete_query = 'true';
delete from storage.buckets where id = 'brand-logos';

drop trigger check_brand_parent on public.brands;
drop function app_private.check_brand_parent();
drop trigger set_audit_user on public.brands;
create trigger set_audit_user before insert or update of slug, name, name_ar, is_active
  on public.brands for each row execute function app_private.set_audit_user();
revoke update (parent_id, logo_path, website_url, sort_order) on public.brands from authenticated;
drop index public.brands_display_idx;
drop index public.brands_parent_idx;
alter table public.brands
  drop constraint brands_logo_path_check,
  drop constraint brands_website_url_check,
  drop constraint brands_slug_length,
  drop constraint brands_name_ar_length,
  drop constraint brands_name_length,
  drop constraint brands_sort_order_check,
  drop constraint brands_not_own_parent,
  drop column sort_order,
  drop column website_url,
  drop column logo_path,
  drop column parent_id;

commit;
