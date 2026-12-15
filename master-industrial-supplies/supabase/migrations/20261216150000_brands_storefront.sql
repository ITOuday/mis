-- P3 brands on the storefront: brand logos, website, display order and parent brands.
-- Builds on 20261215120000_catalog_foundation.sql and 20261215230000_admin_catalog_management.sql
-- (both applied). Forward-only: does not modify those files.
--
-- Security model (unchanged principles)
--   * Staff = active `admin` or `catalog_manager` rows in public.staff_members. Brand writes keep
--     using the existing brands RLS policies; this migration only adds columns, column grants and
--     narrowing checks.
--   * Brands are still never deleted (no DELETE grant); they are archived with is_active = false.
--   * Logos live in the PUBLIC `brand-logos` bucket (they are public marketing images, served by
--     URL without signing). Only staff may upload, only to brands/<existing brand id>/<safe name>,
--     nothing can be overwritten, and an object can be deleted only once no brand points at it.
--   * No SECURITY DEFINER function is added. anon gains nothing but read access to the new
--     columns of active brands (through the existing brands_public_read policy).

-- ---------------------------------------------------------------- columns
alter table public.brands
  add column parent_id uuid references public.brands (id) on delete restrict,
  add column logo_path text,
  add column website_url text,
  add column sort_order smallint not null default 0,
  add constraint brands_not_own_parent check (parent_id is null or parent_id <> id),
  add constraint brands_sort_order_check check (sort_order between 0 and 9999),
  add constraint brands_name_length check (char_length(name) <= 100),
  add constraint brands_name_ar_length check (name_ar is null or char_length(name_ar) <= 100),
  add constraint brands_slug_length check (char_length(slug) <= 80),
  add constraint brands_website_url_check check (
    website_url is null or (website_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
                            and char_length(website_url) <= 300)),
  -- brands/<this brand id>/<generated name>.<png|webp|svg>, no sub-folders and no `..`.
  add constraint brands_logo_path_check check (
    logo_path is null or (logo_path like 'brands/' || id::text || '/%'
                          and logo_path ~ '^brands/[0-9a-f-]{36}/[a-z0-9][a-z0-9_-]{0,99}\.(png|webp|svg)$'));
create index brands_parent_idx on public.brands (parent_id) where parent_id is not null;
create index brands_display_idx on public.brands (sort_order, name) where is_active;

grant update (parent_id, logo_path, website_url, sort_order) on public.brands to authenticated;

-- The audit trigger must also fire when only the new columns change.
drop trigger set_audit_user on public.brands;
create trigger set_audit_user before insert or update of slug, name, name_ar, is_active,
  parent_id, logo_path, website_url, sort_order
  on public.brands for each row execute function app_private.set_audit_user();

-- ---------------------------------------------------------------- one level of parent brands
-- A brand may have a parent (e.g. LOCTITE -> Henkel), but a parent cannot itself have a parent,
-- and a brand that has sub-brands cannot be given a parent. This also rules out cycles.
-- SECURITY INVOKER: staff (the only writers) can read every brand. The parent row is locked so
-- that two concurrent edits cannot build a two-level chain.
create function app_private.check_brand_parent() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_grandparent uuid;
begin
  if new.parent_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id then
    return new;
  end if;
  select b.parent_id into v_grandparent from public.brands b where b.id = new.parent_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'brand_parent_not_found';
  end if;
  if v_grandparent is not null then
    raise exception using errcode = 'P0001', message = 'brand_parent_too_deep';
  end if;
  if tg_op = 'UPDATE' and exists (select 1 from public.brands c where c.parent_id = new.id) then
    raise exception using errcode = 'P0001', message = 'brand_has_sub_brands';
  end if;
  return new;
end $$;
revoke all on function app_private.check_brand_parent() from public;
create trigger check_brand_parent before insert or update of parent_id on public.brands
  for each row execute function app_private.check_brand_parent();

-- ---------------------------------------------------------------- storage: brand-logos bucket
-- Public bucket: logos are served by plain public URL. Size and type are enforced by Storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-logos', 'brand-logos', true, 1048576, array['image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public buckets serve objects without a SELECT policy; listing and API reads stay staff-only.
create policy brand_logos_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'brand-logos' and (select app_private.has_staff_role('{admin,catalog_manager}')));
-- Upload: staff only, exactly brands/<existing brand id>/<safe name>.<png|webp|svg>.
-- No UPDATE policy: objects cannot be overwritten or moved (upsert is refused).
create policy brand_logos_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-logos'
              and (select app_private.has_staff_role('{admin,catalog_manager}'))
              and objects.name ~ '^brands/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9_-]{0,99}\.(png|webp|svg)$'
              and exists (select 1 from public.brands b where b.id::text = split_part(objects.name, '/', 2)));
-- Delete: staff only, and only once no brand references the object.
create policy brand_logos_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'brand-logos'
         and (select app_private.has_staff_role('{admin,catalog_manager}'))
         and not exists (select 1 from public.brands b where b.logo_path = objects.name));

-- A brand may only point at a logo that was actually uploaded.
create policy brands_logo_requires_object_insert on public.brands as restrictive for insert to authenticated
  with check (logo_path is null or app_private.storage_object_exists('brand-logos', logo_path));
create policy brands_logo_requires_object_update on public.brands as restrictive for update to authenticated
  using (true)
  with check (logo_path is null or app_private.storage_object_exists('brand-logos', logo_path));
