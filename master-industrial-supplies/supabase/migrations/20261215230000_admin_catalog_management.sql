-- P2: staff catalog management (products, variants, stock, images) for /admin.
-- Builds on 20261215120000_catalog_foundation.sql and 20261215200000_orders_inventory_email.sql
-- (both applied). Forward-only: does not modify those files.
--
-- Security model
--   * Staff = active `admin` or `catalog_manager` rows in public.staff_members (never user_metadata).
--     Catalog writes keep using the existing RLS policies and column grants; this migration only
--     narrows them (draft-only inserts, legal status transitions, forced audit columns).
--   * Orders stay admin-only: nothing here grants catalog managers any access to orders.
--   * Stock changes only through public.adjust_stock() (staff only, reason required). It writes an
--     `adjustment` row to the append-only stock_movements ledger in the same transaction.
--     Nobody gets INSERT/UPDATE on inventory_levels or stock_movements.
--   * Products, variants and brands are never deleted (no DELETE grant exists); they are archived.
--   * Images live in the private `product-images` bucket under products/<product_id>/. The bucket
--     limits size (5 MB) and type (JPEG/PNG/WebP); storage policies limit who may read, upload
--     and delete, and the path shape (no `..`, no sub-folders, no other product's folder).

-- ---------------------------------------------------------------- audit columns
-- API callers cannot forge created_by / updated_by: they are always the signed-in user.
-- (Direct SQL by the table owner, with no JWT, keeps the supplied values.)
-- UPDATE triggers fire only for the staff-editable columns, so system updates (the stock band
-- set during checkout, visibility cascades) never record a customer or editor.
create function app_private.set_audit_user() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := v_uid;
  end if;
  if tg_table_name <> 'product_media' then
    new.updated_by := v_uid;
    if tg_op = 'UPDATE' then
      new.created_by := old.created_by;
    end if;
  end if;
  return new;
end $$;
revoke all on function app_private.set_audit_user() from public;
create trigger set_audit_user before insert or update of slug, name, name_ar, is_active
  on public.brands for each row execute function app_private.set_audit_user();
create trigger set_audit_user before insert or update of category_id, brand_id, slug, name_en, name_ar,
  summary_en, summary_ar, description_en, description_ar, specs, status, published_at
  on public.products for each row execute function app_private.set_audit_user();
create trigger set_audit_user before insert or update of sku, gtin, price_lyd, option_values, unit,
  min_order_qty, weight_g, is_default, is_active
  on public.product_variants for each row execute function app_private.set_audit_user();
create trigger set_audit_user before insert on public.product_media
  for each row execute function app_private.set_audit_user();

-- ---------------------------------------------------------------- product status lifecycle
-- Allowed: draft -> active (publish), active -> draft (unpublish), draft/active -> archived,
-- archived -> draft (restore). Publishing needs an active default variant and sets published_at.
create function app_private.check_product_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if not ((old.status = 'draft'    and new.status in ('active', 'archived'))
       or (old.status = 'active'   and new.status in ('draft', 'archived'))
       or (old.status = 'archived' and new.status = 'draft')) then
    raise exception using errcode = 'P0001', message = 'invalid_status_transition',
      detail = old.status::text || '->' || new.status::text;
  end if;
  if new.status = 'active' then
    if not exists (select 1 from public.product_variants v
                    where v.product_id = new.id and v.is_default and v.is_active) then
      raise exception using errcode = 'P0001', message = 'publish_requires_default_variant';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end $$;
revoke all on function app_private.check_product_status() from public;
create trigger check_product_status before update of status on public.products
  for each row execute function app_private.check_product_status();

-- Staff create products as drafts only; publishing goes through the checked transition above.
create policy products_staff_insert_draft on public.products as restrictive for insert to authenticated
  with check (status = 'draft' and published_at is null);

-- ---------------------------------------------------------------- specs shape
-- [{label_en, value_en, label_ar?, value_ar?}], at most 50 rows of non-empty strings <= 200 chars.
create function app_private.valid_product_specs(p_specs jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_specs) = 'array'
     and jsonb_array_length(p_specs) <= 50
     and not exists (
       select 1 from jsonb_array_elements(p_specs) e
        where jsonb_typeof(e) <> 'object'
           or exists (select 1 from jsonb_object_keys(e) k
                       where k not in ('label_en', 'label_ar', 'value_en', 'value_ar'))
           or exists (select 1 from jsonb_each(e) f
                       where jsonb_typeof(f.value) <> 'string'
                          or btrim(f.value #>> '{}') = ''
                          or char_length(f.value #>> '{}') > 200)
           or not (e ? 'label_en' and e ? 'value_en'))
$$;
revoke all on function app_private.valid_product_specs(jsonb) from public;
-- CHECK constraints run with the writer's privileges, so staff writes need EXECUTE (pure function).
grant execute on function app_private.valid_product_specs(jsonb) to authenticated;
alter table public.products
  add constraint products_specs_shape check (app_private.valid_product_specs(specs));

-- ---------------------------------------------------------------- variants: default switch
-- Moves the default flag in one transaction (the one-default index would reject two steps in the
-- wrong order). SECURITY INVOKER: the caller's RLS and column grants apply.
create function public.set_default_variant(p_variant_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_product uuid;
begin
  if not app_private.has_staff_role('{admin,catalog_manager}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select v.product_id into v_product from public.product_variants v where v.id = p_variant_id;
  if v_product is null then
    raise exception using errcode = 'P0001', message = 'variant_not_found';
  end if;
  update public.product_variants set is_default = false
   where product_id = v_product and is_default and id <> p_variant_id;
  update public.product_variants set is_default = true where id = p_variant_id and not is_default;
end $$;
revoke all on function public.set_default_variant(uuid) from public, anon;
grant execute on function public.set_default_variant(uuid) to authenticated;

-- ---------------------------------------------------------------- stock adjustments
alter table public.stock_movements
  add column threshold_before integer,
  add column threshold_after  integer;
alter table public.stock_movements drop constraint stock_movements_nonzero;
alter table public.stock_movements add constraint stock_movements_nonzero check (
     on_hand_delta <> 0 or reserved_delta <> 0
  or (kind = 'adjustment' and threshold_before is distinct from threshold_after));
alter table public.stock_movements add constraint stock_movements_adjustment_note check (
  kind <> 'adjustment' or (note is not null and char_length(btrim(note)) >= 3));

-- Sets a variant's on-hand quantity and low-stock threshold. Staff only. The reason is required
-- and stored in the ledger. p_expected_on_hand (what the editor showed) guards against silently
-- overwriting a concurrent change. Reserved stock can never exceed on-hand.
-- SECURITY DEFINER because nobody has write grants on inventory_levels or stock_movements;
-- the staff check below is the gate. The stock band is updated by the existing trigger.
create function public.adjust_stock(
  p_variant_id uuid, p_on_hand integer, p_low_stock_threshold integer, p_reason text,
  p_expected_on_hand integer default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_level  record;
  v_status public.stock_status;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin,catalog_manager}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_variant_id is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'variant_id';
  end if;
  if char_length(v_reason) not between 3 and 500 then
    raise exception using errcode = 'P0001', message = 'reason_required';
  end if;
  if p_on_hand is null or p_on_hand not between 0 and 1000000 then
    raise exception using errcode = 'P0001', message = 'invalid_quantity', detail = 'on_hand';
  end if;
  if p_low_stock_threshold is not null and p_low_stock_threshold not between 0 and 1000000 then
    raise exception using errcode = 'P0001', message = 'invalid_quantity', detail = 'low_stock_threshold';
  end if;
  perform 1 from public.product_variants v where v.id = p_variant_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'variant_not_found';
  end if;

  insert into public.inventory_levels (variant_id) values (p_variant_id) on conflict do nothing;
  select l.on_hand, l.reserved, l.low_stock_threshold into v_level
    from public.inventory_levels l where l.variant_id = p_variant_id for update;

  if p_expected_on_hand is not null and p_expected_on_hand <> v_level.on_hand then
    raise exception using errcode = 'P0001', message = 'stock_changed';
  end if;
  if p_on_hand < v_level.reserved then
    raise exception using errcode = 'P0001', message = 'below_reserved';
  end if;

  if p_on_hand = v_level.on_hand and p_low_stock_threshold is not distinct from v_level.low_stock_threshold then
    select v.stock_status into v_status from public.product_variants v where v.id = p_variant_id;
    return jsonb_build_object('variant_id', p_variant_id, 'on_hand', v_level.on_hand,
      'reserved', v_level.reserved, 'low_stock_threshold', v_level.low_stock_threshold,
      'stock_status', v_status, 'changed', false);
  end if;

  update public.inventory_levels
     set on_hand = p_on_hand, low_stock_threshold = p_low_stock_threshold, updated_at = now()
   where variant_id = p_variant_id;
  insert into public.stock_movements (variant_id, kind, on_hand_delta, reserved_delta, note, created_by,
                                      threshold_before, threshold_after)
  values (p_variant_id, 'adjustment', p_on_hand - v_level.on_hand, 0, v_reason, v_uid,
          v_level.low_stock_threshold, p_low_stock_threshold);

  select v.stock_status into v_status from public.product_variants v where v.id = p_variant_id;
  return jsonb_build_object('variant_id', p_variant_id, 'on_hand', p_on_hand,
    'reserved', v_level.reserved, 'low_stock_threshold', p_low_stock_threshold,
    'stock_status', v_status, 'changed', true);
end $$;
revoke all on function public.adjust_stock(uuid, integer, integer, text, integer) from public, anon;
grant execute on function public.adjust_stock(uuid, integer, integer, text, integer) to authenticated;

-- ---------------------------------------------------------------- product images: ordering
-- Both run as the caller (SECURITY INVOKER), so RLS and column grants still decide what changes.
create function public.reorder_product_media(p_product_id uuid, p_media_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not app_private.has_staff_role('{admin,catalog_manager}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_media_ids is null or cardinality(p_media_ids) = 0
     or cardinality(p_media_ids) <> (select count(distinct x) from unnest(p_media_ids) x)
     or exists (select 1 from public.product_media m
                 where m.product_id = p_product_id and m.kind = 'image' and m.variant_id is null
                   and m.id <> all (p_media_ids))
     or exists (select 1 from unnest(p_media_ids) x
                 where not exists (select 1 from public.product_media m
                                    where m.id = x and m.product_id = p_product_id
                                      and m.kind = 'image' and m.variant_id is null)) then
    raise exception using errcode = 'P0001', message = 'invalid_media_order';
  end if;
  set constraints public.product_media_order_key deferred;
  update public.product_media m set sort_order = (o.ord - 1)::smallint
    from unnest(p_media_ids) with ordinality as o(id, ord)
   where m.id = o.id and m.sort_order is distinct from (o.ord - 1)::smallint;
  set constraints public.product_media_order_key immediate;
end $$;
revoke all on function public.reorder_product_media(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_product_media(uuid, uuid[]) to authenticated;

create function public.set_primary_product_media(p_media_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_product uuid;
begin
  if not app_private.has_staff_role('{admin,catalog_manager}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select m.product_id into v_product from public.product_media m
   where m.id = p_media_id and m.kind = 'image' and m.variant_id is null;
  if v_product is null then
    raise exception using errcode = 'P0001', message = 'media_not_found';
  end if;
  update public.product_media set is_primary = false
   where product_id = v_product and variant_id is null and is_primary and id <> p_media_id;
  update public.product_media set is_primary = true where id = p_media_id and not is_primary;
end $$;
revoke all on function public.set_primary_product_media(uuid) from public, anon;
grant execute on function public.set_primary_product_media(uuid) to authenticated;

-- ---------------------------------------------------------------- storage: product-images bucket
-- Private bucket: objects are served through the policies below (signed URLs or authenticated
-- downloads), never as unconditional public URLs. Size and type are enforced by Storage itself.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may read an image object only while a product_media row they can see points at it.
-- product_media's own RLS makes that "public products only" for anon and customers.
create policy product_images_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images'
         and exists (select 1 from public.product_media m
                      where m.bucket_id = 'product-images' and m.object_path = objects.name));
create policy product_images_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (select app_private.has_staff_role('{admin,catalog_manager}')));
-- Upload: staff only, exactly products/<existing product id>/<safe name>.<jpg|jpeg|png|webp>.
-- No UPDATE policy: objects cannot be overwritten or moved (upsert is refused).
create policy product_images_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images'
              and (select app_private.has_staff_role('{admin,catalog_manager}'))
              and objects.name ~ '^products/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9_-]{0,99}\.(jpg|jpeg|png|webp)$'
              and exists (select 1 from public.products p where p.id::text = split_part(objects.name, '/', 2)));
-- Delete: staff only, and only once no product_media row references the object.
create policy product_images_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images'
         and (select app_private.has_staff_role('{admin,catalog_manager}'))
         and not exists (select 1 from public.product_media m
                          where m.bucket_id = 'product-images' and m.object_path = objects.name));

-- Image metadata may only be recorded for an object that was actually uploaded (and that the
-- caller can see). A function keeps the storage lookup out of product_media's policy expansion,
-- which would otherwise loop back through the storage read policy above.
create function app_private.storage_object_exists(p_bucket_id text, p_name text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from storage.objects o where o.bucket_id = p_bucket_id and o.name = p_name);
$$;
revoke all on function app_private.storage_object_exists(text, text) from public;
grant execute on function app_private.storage_object_exists(text, text) to authenticated;
create policy product_media_requires_object on public.product_media as restrictive for insert to authenticated
  with check (kind <> 'image' or app_private.storage_object_exists(bucket_id, object_path));
