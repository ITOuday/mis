-- Manual rollback for 20261215230000_admin_catalog_management.sql. Deliberately outside migrations/.
-- Run as the database owner in one transaction, only with explicit owner approval.
-- Refuses to run if it would lose data: stored images, image metadata, or threshold-only ledger rows.
begin;

do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'product-images') then
    raise exception 'rollback refused: product-images still holds objects';
  end if;
  if exists (select 1 from public.product_media where bucket_id = 'product-images') then
    raise exception 'rollback refused: product_media still references product-images';
  end if;
  if exists (select 1 from public.stock_movements where on_hand_delta = 0 and reserved_delta = 0) then
    raise exception 'rollback refused: the ledger holds threshold-only adjustments';
  end if;
end $$;

drop policy product_media_requires_object on public.product_media;
drop function app_private.storage_object_exists(text, text);
drop policy product_images_read on storage.objects;
drop policy product_images_staff_read on storage.objects;
drop policy product_images_staff_insert on storage.objects;
drop policy product_images_staff_delete on storage.objects;
-- Hosted Storage blocks direct deletes unless this flag is set (the bucket is verified empty above).
set local storage.allow_delete_query = 'true';
delete from storage.buckets where id = 'product-images';

drop function public.set_primary_product_media(uuid);
drop function public.reorder_product_media(uuid, uuid[]);
drop function public.adjust_stock(uuid, integer, integer, text, integer);
drop function public.set_default_variant(uuid);

alter table public.stock_movements drop constraint stock_movements_adjustment_note;
alter table public.stock_movements drop constraint stock_movements_nonzero;
alter table public.stock_movements add constraint stock_movements_nonzero check (on_hand_delta <> 0 or reserved_delta <> 0);
alter table public.stock_movements drop column threshold_before, drop column threshold_after;

alter table public.products drop constraint products_specs_shape;
drop function app_private.valid_product_specs(jsonb);
drop policy products_staff_insert_draft on public.products;
drop trigger check_product_status on public.products;
drop function app_private.check_product_status();

drop trigger set_audit_user on public.brands;
drop trigger set_audit_user on public.products;
drop trigger set_audit_user on public.product_variants;
drop trigger set_audit_user on public.product_media;
drop function app_private.set_audit_user();

delete from supabase_migrations.schema_migrations where version = '20261215230000';
commit;
