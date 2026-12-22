-- pgTAP acceptance tests for the P1 catalog foundation (run with `supabase test db` or pg_prove).
-- Everything runs in one transaction and is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(53);

-- ---------------------------------------------------------------- seed shape
select is((select count(*)::int from categories where kind = 'department'), 8, '8 departments');
select is((select count(*)::int from categories where kind = 'subcategory'), 32, '32 subcategories');
select is((select count(*)::int from (select parent_id from categories where kind = 'subcategory'
           group by parent_id having count(*) = 4) x), 8, 'each department has exactly 4 subcategories');
select is((select array_agg(sort_order order by sort_order) from categories where kind = 'department'),
          array[0,1,2,3,4,5,6,7]::smallint[], 'department sort orders are 0..7');
select is((select count(*)::int from categories where kind = 'subcategory'
           and sort_order not between 0 and 3), 0, 'subcategory sort orders are 0..3');
-- Data added after the migrations (e.g. recorded TEST rows on hosted) is ignored: anything a migration
-- seeded would be at least as old as the category seed, which runs in one statement (one created_at).
select is((select count(*)::int from products where created_at <= (select min(created_at) from categories))
        + (select count(*)::int from brands where created_at <= (select min(created_at) from categories)
           and slug not in ('henkel', 'loctite', 'bonderite', 'teroson', 'knipex', 'wera', 'showa', 'hazet',
                            'bosch-professional', 'microtech', 'bessey'))
        + (select count(*)::int from product_variants where created_at <= (select min(created_at) from categories))
        + (select count(*)::int from product_media where created_at <= (select min(created_at) from categories))
        + (select count(*)::int from staff_members where granted_at <= (select min(created_at) from categories)),
          0, 'no products, variants, media or staff are seeded, and no brands beyond the reviewed brand seed');
select ok((select bool_and(is_active and is_public) from categories), 'all seeded categories are active and public');

-- ---------------------------------------------------------------- hierarchy and ordering
select throws_ok($$ insert into categories (kind, slug, name_en, name_ar, sort_order)
                    values ('department', 'dup-order', 'Dup', 'مكرر', 0) $$,
                 '23505', null, 'two departments cannot share a sort_order (NULLS NOT DISTINCT)');
select lives_ok($$ update categories set sort_order = case slug when 'measurement-control' then 1 else 0 end
                   where slug in ('measurement-control', 'fluid-transmission') $$,
                'two departments can swap sort_order in one statement');
select lives_ok($$ update categories set sort_order = case slug when 'measurement-control' then 0 else 1 end
                   where slug in ('measurement-control', 'fluid-transmission') $$, 'swap back');
select throws_ok($$ insert into categories (kind, parent_id, parent_kind, parent_is_public, slug, name_en, name_ar, sort_order)
                    select 'subcategory', id, 'department', true, 'too-deep', 'Deep', 'عميق', 9
                    from categories where slug = 'power-tools' $$,
                 '23503', null, 'a subcategory cannot be the parent of a subcategory');
select throws_ok($$ insert into categories (kind, parent_id, parent_kind, parent_is_public, slug, name_en, name_ar, sort_order)
                    select 'department', id, 'department', true, 'dept-child', 'X', 'س', 9
                    from categories where slug = 'tooling' $$,
                 '23514', null, 'a department cannot have a parent');
select throws_ok($$ insert into categories (kind, parent_id, parent_kind, slug, name_en, name_ar, sort_order)
                    select 'subcategory', id, 'department', 'no-flag', 'X', 'س', 9
                    from categories where slug = 'tooling' $$,
                 '23514', null, 'a subcategory must carry parent_is_public (closes the MATCH SIMPLE gap)');

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),  -- admin
  ('00000000-0000-0000-0000-00000000000b'),  -- catalog_manager
  ('00000000-0000-0000-0000-00000000000c'),  -- inactive catalog_manager
  ('00000000-0000-0000-0000-00000000000d');  -- customer, not staff
insert into staff_members (user_id, role, is_active) values
  ('00000000-0000-0000-0000-00000000000a', 'admin', true),
  ('00000000-0000-0000-0000-00000000000b', 'catalog_manager', true),
  ('00000000-0000-0000-0000-00000000000c', 'catalog_manager', false);
insert into brands (id, slug, name) values ('10000000-0000-0000-0000-000000000001', 'test-brand', 'Test Brand');
insert into products (id, category_id, category_is_public, brand_id, slug, name_en, name_ar, status, published_at)
  select '20000000-0000-0000-0000-000000000001', id, is_public, '10000000-0000-0000-0000-000000000001',
         'test-active', 'Active', 'نشط', 'active', now() from categories where slug = 'power-tools';
insert into products (id, category_id, category_is_public, slug, name_en, name_ar)
  select '20000000-0000-0000-0000-000000000002', id, is_public, 'test-draft', 'Draft', 'مسودة'
  from categories where slug = 'power-tools';
insert into product_variants (id, product_id, product_is_public, sku, price_lyd, is_default) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', true,  'TEST-A1', 10.500, true),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', true,  'TEST-A2', 11.000, false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', false, 'TEST-D1', 12.000, true);
insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, is_primary, sort_order) values
  ('20000000-0000-0000-0000-000000000001', true, 'image', 'product-images',
   'products/20000000-0000-0000-0000-000000000001/a.webp', 'image/webp', 100, 10, 10, true, 0);
insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, sort_order) values
  ('20000000-0000-0000-0000-000000000001', true, 'datasheet', 'product-documents',
   'products/20000000-0000-0000-0000-000000000001/spec.pdf', 'application/pdf', 100, 0);

-- ---------------------------------------------------------------- variants and prices
select throws_ok($$ insert into product_variants (product_id, product_is_public, sku, price_lyd)
                    values ('20000000-0000-0000-0000-000000000001', true, 'test-a1', 1) $$,
                 '23514', null, 'lowercase SKU is rejected (so case-variants cannot duplicate)');
select throws_ok($$ insert into product_variants (product_id, product_is_public, sku, price_lyd)
                    values ('20000000-0000-0000-0000-000000000001', true, 'TEST-A1', 1) $$,
                 '23505', null, 'duplicate SKU is rejected');
select throws_ok($$ insert into product_variants (product_id, product_is_public, sku, price_lyd)
                    values ('20000000-0000-0000-0000-000000000001', true, 'TEST-NEG', -0.001) $$,
                 '23514', null, 'negative price is rejected');
select throws_ok($$ insert into product_variants (product_id, product_is_public, sku, price_lyd, is_default)
                    values ('20000000-0000-0000-0000-000000000001', true, 'TEST-DEF2', 1, true) $$,
                 '23505', null, 'a second default variant is rejected');
select throws_ok($$ insert into product_variants (product_id, product_is_public, sku, price_lyd)
                    values ('20000000-0000-0000-0000-000000000001', false, 'TEST-FORGED', 1) $$,
                 '23503', null, 'a forged product_is_public value is rejected');
select throws_ok($$ insert into products (category_id, category_is_public, slug, name_en, name_ar)
                    select id, true, 'in-dept', 'X', 'س' from categories where slug = 'tooling' $$,
                 '23503', null, 'a product cannot be placed in a department');
select throws_ok($$ insert into products (category_id, category_is_public, slug, name_en, name_ar)
                    select id, false, 'forged-cat', 'X', 'س' from categories where slug = 'power-tools' $$,
                 '23503', null, 'a forged category_is_public value is rejected');

-- ---------------------------------------------------------------- media consistency
select throws_ok($$ insert into product_media (product_id, product_is_public, variant_id, variant_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, '30000000-0000-0000-0000-000000000003', false,
                            'image', 'product-images', 'products/20000000-0000-0000-0000-000000000001/x.webp', 'image/webp', 1, 1, 1, 5) $$,
                 '23503', null, 'media cannot point at a variant of another product');
select throws_ok($$ insert into product_media (product_id, product_is_public, variant_id, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, '30000000-0000-0000-0000-000000000001',
                            'image', 'product-images', 'products/20000000-0000-0000-0000-000000000001/y.webp', 'image/webp', 1, 1, 1, 6) $$,
                 '23514', null, 'variant_id without variant_is_public is rejected');
select throws_ok($$ insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, is_primary, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, 'image', 'product-images',
                            'products/20000000-0000-0000-0000-000000000001/b.webp', 'image/webp', 1, 1, 1, true, 1) $$,
                 '23505', null, 'a second product-level primary image is rejected');
select lives_ok($$ insert into product_media (product_id, product_is_public, variant_id, variant_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, is_primary, sort_order)
                   values ('20000000-0000-0000-0000-000000000001', true, '30000000-0000-0000-0000-000000000001', true,
                           'image', 'product-images', 'products/20000000-0000-0000-0000-000000000001/v1.webp', 'image/webp', 1, 1, 1, true, 0) $$,
                'one product-level and one variant-level primary can coexist');
select throws_ok($$ insert into product_media (product_id, product_is_public, variant_id, variant_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, is_primary, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, '30000000-0000-0000-0000-000000000001', true,
                            'image', 'product-images', 'products/20000000-0000-0000-0000-000000000001/v2.webp', 'image/webp', 1, 1, 1, true, 1) $$,
                 '23505', null, 'a second primary image for the same variant is rejected');
select throws_ok($$ insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, is_primary, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, 'datasheet', 'product-documents',
                            'products/20000000-0000-0000-0000-000000000001/p.pdf', 'application/pdf', 1, true, 3) $$,
                 '23514', null, 'a datasheet cannot be primary');
select throws_ok($$ insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, 'image', 'product-documents',
                            'products/20000000-0000-0000-0000-000000000001/c.webp', 'image/webp', 1, 1, 1, 7) $$,
                 '23514', null, 'an image cannot live in the documents bucket');
select throws_ok($$ insert into product_media (product_id, product_is_public, kind, bucket_id, object_path, mime_type, byte_size, width, height, sort_order)
                    values ('20000000-0000-0000-0000-000000000001', true, 'image', 'product-images',
                            'products/20000000-0000-0000-0000-000000000002/d.webp', 'image/webp', 1, 1, 1, 8) $$,
                 '23514', null, 'media path must be under its own product folder');

-- ---------------------------------------------------------------- anon
set local role anon;
select is((select count(*)::int from categories), 40, 'anon reads categories without policy recursion');
select is((select count(*)::int from products), 1, 'anon sees only the active, published product');
select is((select count(*)::int from product_variants), 2, 'anon sees only variants of public products');
select is((select count(*)::int from product_media where kind <> 'image'), 0, 'anon cannot see documents');
select throws_ok($$ insert into brands (slug, name) values ('anon-brand', 'X') $$, '42501', null, 'anon cannot write');
reset role;

-- ---------------------------------------------------------------- signed-in customer (not staff)
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000d","role":"authenticated"}';
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = '00000000-0000-0000-0000-00000000000d';
set local role authenticated;
select throws_ok($$ insert into brands (slug, name) values ('cust-brand', 'X') $$, '42501', null,
                 'customer cannot write, even with user_metadata.role = admin');
select is((select count(*)::int from products), 1, 'customer sees no drafts');
select is((select count(*)::int from staff_members), 0, 'customer sees no staff rows');
reset role;

-- ---------------------------------------------------------------- inactive staff
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
set local role authenticated;
select throws_ok($$ insert into brands (slug, name) values ('inactive-brand', 'X') $$, '42501', null,
                 'inactive staff cannot write');
reset role;

-- ---------------------------------------------------------------- catalog_manager
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from staff_members), 1, 'staff see only their own staff row');
select is((select count(*)::int from products
           where id in ('20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002')),
          2, 'catalog_manager sees drafts');
select lives_ok($$ insert into brands (slug, name) values ('mgr-brand', 'Manager Brand') $$, 'catalog_manager can insert');
select lives_ok($$ update products set name_en = 'Renamed' where slug = 'test-draft' $$, 'catalog_manager can update');
select throws_ok($$ delete from products where slug = 'test-draft' $$, '42501', null, 'catalog_manager cannot delete products');
select throws_ok($$ update product_variants set product_id = '20000000-0000-0000-0000-000000000002' where sku = 'TEST-A2' $$,
                 '42501', null, 'variant product_id cannot be changed');
select throws_ok($$ update product_variants set product_is_public = false where sku = 'TEST-A2' $$,
                 '42501', null, 'copied visibility flags cannot be written directly');
select throws_ok($$ insert into categories (kind, slug, name_en, name_ar, sort_order) values ('department', 'mgr-dept', 'X', 'س', 20) $$,
                 '42501', null, 'categories cannot be created through the API');
select lives_ok($$ update categories set is_active = false where slug = 'tooling' $$,
                'catalog_manager can deactivate a department (cascade runs without extra grants)');
reset role;

-- ---------------------------------------------------------------- visibility cascade (anon view)
set local role anon;
select is((select count(*)::int from categories), 35, 'hiding a department hides it and its 4 subcategories');
select is((select count(*)::int from products) + (select count(*)::int from product_variants)
        + (select count(*)::int from product_media), 0, 'and hides its products, variants and media');
reset role;
update categories set is_active = true where slug = 'tooling';
update categories set is_active = false where slug = 'hand-tools';
set local role anon;
select is((select count(*)::int from products), 1, 'reactivating restores; hiding a sibling subcategory leaves others visible');
reset role;

-- ---------------------------------------------------------------- functions and default privileges
select is((select array_agg(n.nspname || '.' || p.proname order by n.nspname || '.' || p.proname) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'app_private')
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
             and has_function_privilege('anon', p.oid, 'EXECUTE')),
          array['public.get_order_survey', 'public.list_store_reviews', 'public.log_search', 'public.resubscribe_marketing',
                'public.submit_order_survey', 'public.submit_prelaunch_signup', 'public.submit_quote_request', 'public.unsubscribe_marketing'],
          'anon can execute only the token-based survey and unsubscribe functions, the quote request and pre-launch forms, the search log and the public review list');
select is((select array_agg(n.nspname || '.' || p.proname order by n.nspname || '.' || p.proname) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'app_private') and p.prosecdef
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
          array['app_private.contact_from_auth_user', 'app_private.sync_variant_stock_status', 'public.adjust_stock',
                'public.admin_delete_prelaunch_signup', 'public.admin_list_contacts', 'public.admin_report_email_settings', 'public.admin_reports',
                'public.admin_send_report_now', 'public.admin_set_report_email', 'public.admin_set_winback_enabled', 'public.admin_unsubscribe_contact',
                'public.admin_update_contact', 'public.admin_update_prelaunch_signup', 'public.admin_winback_overview', 'public.cancel_order',
                'public.claim_marketing_email', 'public.claim_prelaunch_email', 'public.claim_report_email', 'public.close_quote_request',
                'public.complete_marketing_email', 'public.complete_prelaunch_email', 'public.complete_report_email',
                'public.get_order_survey', 'public.list_store_reviews', 'public.log_search', 'public.mark_order_delivered',
                'public.mark_order_shipped', 'public.moderate_store_review', 'public.my_marketing_preference',
                'public.my_store_review', 'public.place_order', 'public.queue_monthly_report', 'public.queue_winback_emails',
                'public.record_failed_delivery', 'public.resubscribe_marketing', 'public.review_quote_request',
                'public.set_my_marketing_preference', 'public.submit_order_survey', 'public.submit_prelaunch_signup', 'public.submit_quote_request',
                'public.submit_store_review', 'public.unsubscribe_marketing'],
          'the only SECURITY DEFINER functions are the reviewed order, survey, quote, review, contact, marketing, report, report email, search log, pre-launch, adjust_stock and stock-band functions');
select ok((select not prosecdef and proconfig @> array['search_path=""']
           from pg_proc where oid = 'app_private.has_staff_role(public.staff_role[])'::regprocedure),
          'has_staff_role is SECURITY INVOKER with an empty search_path');
create table public.default_privilege_probe (id int);
select ok(not has_table_privilege('anon', 'public.default_privilege_probe', 'SELECT')
          and not has_table_privilege('authenticated', 'public.default_privilege_probe', 'SELECT'),
          'new public tables are not granted to anon/authenticated by default');

select * from finish();
rollback;
