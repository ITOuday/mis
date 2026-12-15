-- pgTAP tests for staff catalog management
-- (supabase/migrations/20261215230000_admin_catalog_management.sql). Rolled back at the end.
-- All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(93);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('aa000000-0000-0000-0000-0000000000aa', 'test-admin@example.test', now()),
  ('bb000000-0000-0000-0000-0000000000bb', 'test-manager@example.test', now()),
  ('cc000000-0000-0000-0000-0000000000cc', 'test-former-manager@example.test', now()),
  ('dd000000-0000-0000-0000-0000000000dd', 'test-customer@example.test', now());
insert into staff_members (user_id, role) values
  ('aa000000-0000-0000-0000-0000000000aa', 'admin'),
  ('bb000000-0000-0000-0000-0000000000bb', 'catalog_manager');
insert into staff_members (user_id, role, is_active, revoked_at) values
  ('cc000000-0000-0000-0000-0000000000cc', 'catalog_manager', false, now());
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = 'dd000000-0000-0000-0000-0000000000dd';

-- An active product with stock, and a customer order that reserves 2 units of it.
insert into products (id, category_id, category_is_public, slug, name_en, name_ar, status, published_at)
  select '9a000000-0000-0000-0000-000000000001', id, is_public, 'test-only-active', 'TEST ONLY active', 'اختبار فقط نشط', 'active', now()
  from categories where slug = 'hand-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('9b000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000001', true, 'TEST-ONLY-ACT', 3.250, true);
insert into inventory_levels (variant_id, on_hand, low_stock_threshold) values ('9b000000-0000-0000-0000-000000000001', 5, 3);
insert into storage.objects (bucket_id, name) values
  ('product-images', 'products/9a000000-0000-0000-0000-000000000001/public.webp');
insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, is_primary) values
  ('9a000000-0000-0000-0000-000000000001', true, 'image', 'product-images',
   'products/9a000000-0000-0000-0000-000000000001/public.webp', 'image/webp', 100, 10, 10, true);

-- Hosted Storage refuses direct DELETEs unless this flag is set; the Storage API sets it for its own
-- deletes, so the storage delete policies below are exercised the way the API runs them.
set local storage.allow_delete_query = 'true';

set local request.jwt.claims = '{"sub":"dd000000-0000-0000-0000-0000000000dd","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ select place_order('[{"variant_id":"9b000000-0000-0000-0000-000000000001","quantity":2}]',
                   '{"name":"Test Customer","email":"test-customer@example.test","phone":"0910000000","city":"Tripoli","address":"Test street 1"}',
                   gen_random_uuid()) $$, 'fixture: a customer order reserves 2 units');
reset role;
select results_eq($$ select stock_status::text, updated_by from product_variants where id = '9b000000-0000-0000-0000-000000000001' $$,
                  $$ values ('low_stock', null::uuid) $$,
                  'checkout moves the stock band without recording the customer as an editor');

-- ---------------------------------------------------------------- storage bucket
select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'product-images' $$,
                  $$ values (false, 5242880::bigint, array['image/jpeg','image/png','image/webp']) $$,
                  'product-images bucket is private, 5 MB, JPEG/PNG/WebP only');

-- ---------------------------------------------------------------- anon
set local role anon;
select throws_ok($$ insert into products (category_id, category_is_public, slug, name_en, name_ar)
                    select id, is_public, 'anon-product', 'X', 'س' from categories where slug = 'hand-tools' $$,
                 '42501', null, 'anon cannot create products');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000001', 9, null, 'anon attempt') $$,
                 '42501', null, 'anon cannot adjust stock');
select throws_ok($$ select set_default_variant('9b000000-0000-0000-0000-000000000001') $$,
                 '42501', null, 'anon cannot change default variants');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000001/anon.png') $$,
                 '42501', null, 'anon cannot upload images');
select is((select count(*)::int from storage.objects where bucket_id = 'product-images'), 1,
          'anon can read the image object of a public product');
reset role;

-- ---------------------------------------------------------------- customer (even with forged user_metadata.role)
set local request.jwt.claims = '{"sub":"dd000000-0000-0000-0000-0000000000dd","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ insert into products (category_id, category_is_public, slug, name_en, name_ar)
                    select id, is_public, 'cust-product', 'X', 'س' from categories where slug = 'hand-tools' $$,
                 '42501', null, 'customers cannot create products');
with u as (update products set name_en = 'Hacked' returning 1)
select is((select count(*)::int from u), 0,
          'customers cannot edit products');
with u as (update product_variants set price_lyd = 0 returning 1)
select is((select count(*)::int from u), 0,
          'customers cannot change prices');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000001', 9, null, 'customer attempt') $$,
                 '42501', 'not_authorized', 'customers cannot adjust stock');
select throws_ok($$ select set_default_variant('9b000000-0000-0000-0000-000000000001') $$,
                 '42501', 'not_authorized', 'customers cannot change default variants');
select throws_ok($$ select set_primary_product_media((select id from product_media limit 1)) $$,
                 '42501', 'not_authorized', 'customers cannot change the primary image');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000001/cust.png') $$,
                 '42501', null, 'customers cannot upload images');
with d as (delete from storage.objects returning 1)
select is((select count(*)::int from d), 0,
          'customers cannot delete images');
select is((select count(*)::int from inventory_levels) + (select count(*)::int from stock_movements), 0,
          'customers cannot read exact stock or the ledger');
reset role;

-- ---------------------------------------------------------------- inactive staff
set local request.jwt.claims = '{"sub":"cc000000-0000-0000-0000-0000000000cc","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000001', 9, null, 'revoked attempt') $$,
                 '42501', 'not_authorized', 'revoked staff cannot adjust stock');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000001/revoked.png') $$,
                 '42501', null, 'revoked staff cannot upload images');
reset role;

-- ---------------------------------------------------------------- catalog manager: products
set local request.jwt.claims = '{"sub":"bb000000-0000-0000-0000-0000000000bb","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ insert into brands (id, slug, name, name_ar) values
                   ('9c000000-0000-0000-0000-000000000001', 'test-only-brand', 'TEST ONLY Brand', 'علامة اختبار') $$,
                'catalog manager can create a brand');
select lives_ok($$ insert into products (id, category_id, category_is_public, brand_id, slug, name_en, name_ar,
                                         summary_en, summary_ar, specs, created_by)
                   select '9a000000-0000-0000-0000-000000000002', id, is_public, '9c000000-0000-0000-0000-000000000001',
                          'test-only-draft', 'TEST ONLY draft', 'اختبار فقط مسودة', 'Summary', 'ملخص',
                          '[{"label_en":"Size","label_ar":"المقاس","value_en":"10 mm","value_ar":"10 مم"}]',
                          'aa000000-0000-0000-0000-0000000000aa'
                   from categories where slug = 'hand-tools' $$,
                'catalog manager can create a draft product with brand and bilingual specs');
select is((select created_by from products where id = '9a000000-0000-0000-0000-000000000002'),
          'bb000000-0000-0000-0000-0000000000bb'::uuid, 'created_by is the signed-in user, not the forged value');
select throws_ok($$ insert into products (category_id, category_is_public, slug, name_en, name_ar, status, published_at)
                    select id, is_public, 'test-only-born-active', 'X', 'س', 'active', now() from categories where slug = 'hand-tools' $$,
                 '42501', null, 'staff cannot create a product directly as active');
select throws_ok($$ update products set specs = '[{"label_en":"Size"}]' where id = '9a000000-0000-0000-0000-000000000002' $$,
                 '23514', null, 'specs without a value are rejected');
select throws_ok($$ update products set specs = '[{"label_en":"Size","value_en":"1","colour":"red"}]' where id = '9a000000-0000-0000-0000-000000000002' $$,
                 '23514', null, 'specs with unknown keys are rejected');
select throws_ok($$ update products set specs = '[{"label_en":" ","value_en":"1"}]' where id = '9a000000-0000-0000-0000-000000000002' $$,
                 '23514', null, 'blank spec labels are rejected');
select lives_ok($$ update products set name_ar = 'اختبار فقط — مسودة', description_en = 'Long text'
                   where id = '9a000000-0000-0000-0000-000000000002' $$, 'catalog manager can edit a product');
select throws_ok($$ update products set updated_by = null where id = '9a000000-0000-0000-0000-000000000002' $$,
                 '42501', null, 'audit columns cannot be written directly');
select is((select updated_by from products where id = '9a000000-0000-0000-0000-000000000002'),
          'bb000000-0000-0000-0000-0000000000bb'::uuid, 'updated_by is set to the editor');
select throws_ok($$ delete from products where id = '9a000000-0000-0000-0000-000000000002' $$,
                 '42501', null, 'products are never hard-deleted');

-- variants
select lives_ok($$ insert into product_variants (id, product_id, product_is_public, sku, price_lyd, min_order_qty, unit)
                   values ('9b000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000002', false,
                           'TEST-ONLY-D1', 12.345, 2, 'box') $$, 'catalog manager can add a variant');
select is((select price_lyd from product_variants where id = '9b000000-0000-0000-0000-000000000002'),
          12.345::numeric(12,3), 'LYD price keeps 3 decimals');
select lives_ok($$ insert into product_variants (id, product_id, product_is_public, sku, price_lyd)
                   values ('9b000000-0000-0000-0000-000000000003', '9a000000-0000-0000-0000-000000000002', false,
                           'TEST-ONLY-D2', 1.000) $$, 'a second variant');
select throws_ok($$ delete from product_variants where id = '9b000000-0000-0000-0000-000000000003' $$,
                 '42501', null, 'variants are never hard-deleted');
select throws_ok($$ update product_variants set price_lyd = -1 where id = '9b000000-0000-0000-0000-000000000003' $$,
                 '23514', null, 'negative prices are rejected');
select throws_ok($$ update product_variants set min_order_qty = 0 where id = '9b000000-0000-0000-0000-000000000003' $$,
                 '23514', null, 'minimum order quantity must be positive');
select throws_ok($$ update product_variants set stock_status = 'in_stock' where id = '9b000000-0000-0000-0000-000000000003' $$,
                 '42501', null, 'the public stock band cannot be set by hand');

-- lifecycle
select throws_ok($$ update products set status = 'active' where id = '9a000000-0000-0000-0000-000000000002' $$,
                 'P0001', 'publish_requires_default_variant', 'publishing needs an active default variant');
select lives_ok($$ select set_default_variant('9b000000-0000-0000-0000-000000000002') $$, 'set a default variant');
select lives_ok($$ select set_default_variant('9b000000-0000-0000-0000-000000000003') $$, 'move the default variant');
select results_eq($$ select sku from product_variants where product_id = '9a000000-0000-0000-0000-000000000002' and is_default $$,
                  $$ values ('TEST-ONLY-D2') $$, 'exactly one default variant after moving it');
select lives_ok($$ update products set status = 'active' where id = '9a000000-0000-0000-0000-000000000002' $$, 'publish');
select ok((select is_public and published_at is not null from products where id = '9a000000-0000-0000-0000-000000000002'),
          'published product is public with published_at set');
select is((select count(*)::int from product_variants where product_id = '9a000000-0000-0000-0000-000000000002' and is_public), 2,
          'publishing cascades visibility to its variants');
select lives_ok($$ update products set status = 'draft' where id = '9a000000-0000-0000-0000-000000000002' $$, 'unpublish');
select ok((select not is_public from products where id = '9a000000-0000-0000-0000-000000000002'), 'unpublished product is hidden');
select lives_ok($$ update products set status = 'archived' where id = '9a000000-0000-0000-0000-000000000002' $$, 'archive');
select throws_ok($$ update products set status = 'active' where id = '9a000000-0000-0000-0000-000000000002' $$,
                 'P0001', 'invalid_status_transition', 'an archived product must be restored to draft before publishing');
select lives_ok($$ update products set status = 'draft' where id = '9a000000-0000-0000-0000-000000000002' $$, 'restore to draft');

-- orders stay admin-only
select is((select count(*)::int from orders) + (select count(*)::int from order_items) + (select count(*)::int from order_emails), 0,
          'catalog managers cannot read orders, items or customer emails');
select throws_ok($$ select mark_order_shipped((select gen_random_uuid()), true) $$,
                 '42501', 'not_authorized', 'catalog managers cannot ship orders');

-- ---------------------------------------------------------------- catalog manager: stock
select throws_ok($$ insert into inventory_levels (variant_id, on_hand) values ('9b000000-0000-0000-0000-000000000002', 5) $$,
                 '42501', null, 'staff cannot write inventory directly');
select throws_ok($$ update inventory_levels set on_hand = 50 $$, '42501', null, 'staff cannot update inventory directly');
select throws_ok($$ insert into stock_movements (variant_id, kind, on_hand_delta, note)
                    values ('9b000000-0000-0000-0000-000000000002', 'adjustment', 5, 'direct') $$,
                 '42501', null, 'staff cannot write the ledger directly');
select is((select (adjust_stock('9b000000-0000-0000-0000-000000000002', 10, 3, '  Initial count  ', 0)) ->> 'changed'), 'true',
          'adjust_stock creates the stock level');
select results_eq($$ select kind::text, on_hand_delta, reserved_delta, note, created_by, threshold_before, threshold_after
                     from stock_movements where variant_id = '9b000000-0000-0000-0000-000000000002' $$,
                  $$ values ('adjustment', 10, 0, 'Initial count', 'bb000000-0000-0000-0000-0000000000bb'::uuid, null::int, 3) $$,
                  'the adjustment is in the ledger with the trimmed reason and the editor');
select results_eq($$ select on_hand, reserved, low_stock_threshold from inventory_levels where variant_id = '9b000000-0000-0000-0000-000000000002' $$,
                  $$ values (10, 0, 3) $$, 'staff can read the exact stock level');
select is((select stock_status::text from product_variants where id = '9b000000-0000-0000-0000-000000000002'), 'in_stock',
          'the stock band follows the new level');
select is((select (adjust_stock('9b000000-0000-0000-0000-000000000002', 3, 3, 'Damaged in storage', 10)) ->> 'stock_status'), 'low_stock',
          'reducing on-hand to the threshold makes it low_stock');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000002', 8, 3, '', 3) $$,
                 'P0001', 'reason_required', 'a reason is required');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000002', 8, 3, 'ab', 3) $$,
                 'P0001', 'reason_required', 'a too-short reason is rejected');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000002', -1, 3, 'Negative count') $$,
                 'P0001', 'invalid_quantity', 'negative on-hand is rejected');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000002', 5, -1, 'Negative threshold') $$,
                 'P0001', 'invalid_quantity', 'a negative threshold is rejected');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000002', 5, 3, 'Stale editor', 10) $$,
                 'P0001', 'stock_changed', 'a stale expected on-hand is rejected');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-000000000001', 1, null, 'Below reservations', 5) $$,
                 'P0001', 'below_reserved', 'on-hand cannot go below reserved stock (2 reserved by an order)');
select throws_ok($$ select adjust_stock('9b000000-0000-0000-0000-0000000000ff', 1, null, 'Unknown variant') $$,
                 'P0001', 'variant_not_found', 'unknown variants are rejected');
select is((select (adjust_stock('9b000000-0000-0000-0000-000000000002', 3, 1, 'New reorder point', 3)) ->> 'changed'), 'true',
          'a threshold-only change is accepted');
select results_eq($$ select on_hand_delta, threshold_before, threshold_after from stock_movements
                     where variant_id = '9b000000-0000-0000-0000-000000000002' order by id desc limit 1 $$,
                  $$ values (0, 3, 1) $$, 'and recorded in the ledger');
select is((select (adjust_stock('9b000000-0000-0000-0000-000000000002', 3, 1, 'No change', 3)) ->> 'changed'), 'false',
          'a no-op change writes nothing');
select is((select count(*)::int from stock_movements where variant_id = '9b000000-0000-0000-0000-000000000002'), 3,
          'exactly three ledger rows for three real changes');
select throws_ok($$ update stock_movements set note = 'rewritten' $$, '42501', null, 'staff cannot rewrite the ledger');

-- ---------------------------------------------------------------- catalog manager: images
select lives_ok($$ insert into storage.objects (bucket_id, name) values
                   ('product-images', 'products/9a000000-0000-0000-0000-000000000002/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.webp'),
                   ('product-images', 'products/9a000000-0000-0000-0000-000000000002/0b1c2d3e-aaaa-4bbb-8ccc-000000000002.png') $$,
                'staff can upload images into the product folder');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-0000000000ff/x.png') $$,
                 '42501', null, 'uploads must target an existing product');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000002/../9a000000-0000-0000-0000-000000000001/x.png') $$,
                 '42501', null, 'path traversal is rejected');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000002/sub/x.png') $$,
                 '42501', null, 'sub-folders are rejected');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'products/9a000000-0000-0000-0000-000000000002/x.svg') $$,
                 '42501', null, 'only jpg/jpeg/png/webp names are accepted');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('product-images', 'elsewhere/x.png') $$,
                 '42501', null, 'uploads outside products/ are rejected');
with u as (update storage.objects set name = 'products/9a000000-0000-0000-0000-000000000002/moved.png' returning 1)
select is((select count(*)::int from u), 0, 'uploaded objects cannot be overwritten or moved');
select throws_ok($$ insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order)
                    values ('9a000000-0000-0000-0000-000000000002', false, 'image', 'product-images',
                            'products/9a000000-0000-0000-0000-000000000002/never-uploaded.png', 'image/png', 10, 1, 1, 9) $$,
                 '42501', null, 'image metadata requires an uploaded object');
select lives_ok($$ insert into product_media (id, product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order, is_primary)
                   values ('9d000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000002', false, 'image', 'product-images',
                           'products/9a000000-0000-0000-0000-000000000002/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.webp', 'image/webp', 10, 1, 1, 0, true),
                          ('9d000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000002', false, 'image', 'product-images',
                           'products/9a000000-0000-0000-0000-000000000002/0b1c2d3e-aaaa-4bbb-8ccc-000000000002.png', 'image/png', 10, 1, 1, 1, false) $$,
                'staff record uploaded images');
select lives_ok($$ select reorder_product_media('9a000000-0000-0000-0000-000000000002',
                   array['9d000000-0000-0000-0000-000000000002', '9d000000-0000-0000-0000-000000000001']::uuid[]) $$,
                'staff can swap the image order');
select results_eq($$ select id from product_media where product_id = '9a000000-0000-0000-0000-000000000002' order by sort_order $$,
                  $$ values ('9d000000-0000-0000-0000-000000000002'::uuid), ('9d000000-0000-0000-0000-000000000001'::uuid) $$,
                  'the new order is stored');
select throws_ok($$ select reorder_product_media('9a000000-0000-0000-0000-000000000002', array['9d000000-0000-0000-0000-000000000002']::uuid[]) $$,
                 'P0001', 'invalid_media_order', 'a reorder must list every image of the product');
select lives_ok($$ select set_primary_product_media('9d000000-0000-0000-0000-000000000002') $$, 'staff can change the primary image');
select results_eq($$ select id from product_media where product_id = '9a000000-0000-0000-0000-000000000002' and is_primary $$,
                  $$ values ('9d000000-0000-0000-0000-000000000002'::uuid) $$, 'exactly one primary image');
with d as (delete from storage.objects where name like 'products/9a000000-0000-0000-0000-000000000002/%' returning 1)
select is((select count(*)::int from d), 0, 'an image still in use cannot be deleted from storage');
select lives_ok($$ delete from product_media where id = '9d000000-0000-0000-0000-000000000001' $$, 'staff can remove image metadata');
with d as (delete from storage.objects where name = 'products/9a000000-0000-0000-0000-000000000002/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.webp' returning 1)
select is((select count(*)::int from d), 1, 'then the unused object can be deleted');
reset role;

-- ---------------------------------------------------------------- image visibility follows the product
set local role anon;
select is((select count(*)::int from storage.objects where name like 'products/9a000000-0000-0000-0000-000000000002/%'), 0,
          'anon cannot read images of a draft product');
reset role;

-- ---------------------------------------------------------------- admin
set local request.jwt.claims = '{"sub":"aa000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ update products set status = 'active' where id = '9a000000-0000-0000-0000-000000000002' $$,
                'admin can publish');
select is((select (adjust_stock('9b000000-0000-0000-0000-000000000003', 4, null, 'Admin count')) ->> 'on_hand'), '4',
          'admin can adjust stock');
select is((select count(*)::int from orders where customer_id = 'dd000000-0000-0000-0000-0000000000dd'), 1,
          'admin still reads other customers'' orders');
reset role;

set local role anon;
select is((select count(*)::int from storage.objects where name like 'products/9a000000-0000-0000-0000-000000000002/%'), 1,
          'once published, its image is readable by anon');
reset role;

select * from finish();
rollback;
