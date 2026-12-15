-- pgTAP tests for brands on the storefront
-- (supabase/migrations/20261216150000_brands_storefront.sql and 20261216150100_brands_seed.sql).
-- Rolled back at the end. All fixtures are TEST ONLY and never leave this transaction.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(53);

-- ---------------------------------------------------------------- fixtures (as table owner)
insert into auth.users (id, email, email_confirmed_at) values
  ('ab000000-0000-0000-0000-0000000000aa', 'test-brand-admin@example.test', now()),
  ('ab000000-0000-0000-0000-0000000000bb', 'test-brand-manager@example.test', now()),
  ('ab000000-0000-0000-0000-0000000000cc', 'test-brand-former@example.test', now()),
  ('ab000000-0000-0000-0000-0000000000dd', 'test-brand-customer@example.test', now());
insert into staff_members (user_id, role) values
  ('ab000000-0000-0000-0000-0000000000aa', 'admin'),
  ('ab000000-0000-0000-0000-0000000000bb', 'catalog_manager');
insert into staff_members (user_id, role, is_active, revoked_at) values
  ('ab000000-0000-0000-0000-0000000000cc', 'catalog_manager', false, now());
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = 'ab000000-0000-0000-0000-0000000000dd';
insert into brands (id, slug, name) values ('ab100000-0000-0000-0000-000000000001', 'test-only-brand-a', 'TEST ONLY Brand A');
insert into brands (id, slug, name, is_active) values
  ('ab100000-0000-0000-0000-000000000002', 'test-only-archived', 'TEST ONLY Archived', false);

-- ---------------------------------------------------------------- seed
select results_eq($$ select slug, name, name_ar, sort_order::int from brands
                     where slug in ('henkel','loctite','bonderite','teroson','knipex','wera','showa','hazet',
                                    'bosch-professional','microtech','bessey') order by sort_order $$,
                  $$ values ('henkel', 'Henkel', 'هنكل', 10), ('loctite', 'LOCTITE', 'لوكتايت', 11),
                            ('bonderite', 'BONDERITE', 'بونديرايت', 12), ('teroson', 'TEROSON', 'تيروسون', 13),
                            ('knipex', 'KNIPEX', 'كنيبكس', 20), ('wera', 'Wera', 'فيرا', 30),
                            ('showa', 'SHOWA', 'شوا', 40), ('hazet', 'HAZET', 'هازيت', 50),
                            ('bosch-professional', 'Bosch Professional', 'بوش بروفيشنال', 60),
                            ('microtech', 'MICROTECH', 'ميكروتك', 70), ('bessey', 'BESSEY', 'بيسي', 80) $$,
                  'the 11 confirmed brands are seeded with English and Arabic names');
select results_eq($$ select c.slug from brands c join brands p on p.id = c.parent_id
                     where p.slug = 'henkel' order by c.sort_order $$,
                  $$ values ('loctite'), ('bonderite'), ('teroson') $$,
                  'LOCTITE, BONDERITE and TEROSON are linked to Henkel');
select is((select count(*)::int from brands where parent_id is not null
           and slug not in ('loctite', 'bonderite', 'teroson')), 0, 'no other brand has a parent');
select ok((select bool_and(is_active and logo_path is null and website_url is null) from brands
           where slug in ('henkel','loctite','bonderite','teroson','knipex','wera','showa','hazet',
                          'bosch-professional','microtech','bessey')),
          'seeded brands are active, without logos or websites');
select is((select count(*)::int from brands where slug = 'intersystem'), 0, 'Intersystem is not seeded');

-- ---------------------------------------------------------------- bucket
select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'brand-logos' $$,
                  $$ values (true, 1048576::bigint, array['image/png','image/webp','image/svg+xml']) $$,
                  'brand-logos bucket is public, 1 MB, PNG/WebP/SVG only');

-- ---------------------------------------------------------------- anon
set local role anon;
select ok((select count(*) from brands where slug = 'henkel') = 1
          and (select count(*) from brands where slug = 'test-only-archived') = 0,
          'anon reads active brands and not archived ones');
select lives_ok($$ select parent_id, logo_path, website_url, sort_order from brands $$,
                'anon can read the new display columns');
select throws_ok($$ insert into brands (slug, name) values ('anon-brand', 'X') $$,
                 '42501', null, 'anon cannot create brands');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/anon.png') $$,
                 '42501', null, 'anon cannot upload logos');
reset role;

-- ---------------------------------------------------------------- customer (even with forged user_metadata.role)
set local request.jwt.claims = '{"sub":"ab000000-0000-0000-0000-0000000000dd","role":"authenticated"}';
set local role authenticated;
with u as (update brands set name = 'Hacked', sort_order = 0 returning 1)
select is((select count(*)::int from u), 0, 'customers cannot edit brands');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/cust.png') $$,
                 '42501', null, 'customers cannot upload logos');
reset role;

-- ---------------------------------------------------------------- revoked catalog manager
set local request.jwt.claims = '{"sub":"ab000000-0000-0000-0000-0000000000cc","role":"authenticated"}';
set local role authenticated;
with u as (update brands set sort_order = 1 returning 1)
select is((select count(*)::int from u), 0, 'a revoked manager cannot edit brands');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/former.png') $$,
                 '42501', null, 'a revoked manager cannot upload logos');
reset role;

-- ---------------------------------------------------------------- catalog manager: brand details
set local request.jwt.claims = '{"sub":"ab000000-0000-0000-0000-0000000000bb","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from brands where slug = 'test-only-archived'), 1, 'staff read archived brands');
select lives_ok($$ insert into brands (id, slug, name, name_ar, parent_id, sort_order, website_url)
                   values ('ab100000-0000-0000-0000-000000000003', 'test-only-sub', 'TEST ONLY Sub', 'فرعية اختبار',
                           (select id from brands where slug = 'henkel'), 14, 'https://example.test/brand') $$,
                'a manager can create a sub-brand of Henkel');
select is((select created_by from brands where id = 'ab100000-0000-0000-0000-000000000003'),
          'ab000000-0000-0000-0000-0000000000bb'::uuid, 'created_by is the manager');
select throws_ok($$ update brands set parent_id = (select id from brands where slug = 'loctite')
                    where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 'P0001', 'brand_parent_too_deep', 'a sub-brand cannot be a parent');
select throws_ok($$ update brands set parent_id = 'ab100000-0000-0000-0000-000000000001'
                    where slug = 'henkel' $$,
                 'P0001', 'brand_has_sub_brands', 'a brand with sub-brands cannot get a parent');
select throws_ok($$ update brands set parent_id = id where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'a brand cannot be its own parent');
select throws_ok($$ update brands set parent_id = 'ab1fffff-0000-0000-0000-000000000000'
                    where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 'P0001', 'brand_parent_not_found', 'the parent must exist');
select lives_ok($$ update brands set parent_id = (select id from brands where slug = 'knipex')
                   where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'a brand can be linked to a top-level parent');
select lives_ok($$ update brands set parent_id = null where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'and unlinked again');
select throws_ok($$ update brands set website_url = 'http://example.test' where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'websites must use https');
select throws_ok($$ update brands set website_url = 'javascript:alert(1)' where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'script URLs are rejected');
select throws_ok($$ update brands set sort_order = 10000 where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'sort order is limited to 0..9999');
select throws_ok($$ update brands set name = repeat('x', 101) where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '23514', null, 'brand names are at most 100 characters');
select lives_ok($$ update brands set sort_order = 5, website_url = 'https://example.test'
                   where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'a manager can set the display order and website');
select is((select updated_by from brands where id = 'ab100000-0000-0000-0000-000000000001'),
          'ab000000-0000-0000-0000-0000000000bb'::uuid, 'updated_by records the manager for display-only changes');
select throws_ok($$ delete from brands where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '42501', null, 'brands cannot be deleted');

-- ---------------------------------------------------------------- catalog manager: logos
select lives_ok($$ insert into storage.objects (bucket_id, name) values
                   ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg'),
                   ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000002.png') $$,
                'a manager can upload logos into the brand folder');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab1fffff-0000-0000-0000-000000000000/x.png') $$,
                 '42501', null, 'uploads must target an existing brand');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/../x.png') $$,
                 '42501', null, 'path traversal is rejected');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/sub/x.png') $$,
                 '42501', null, 'sub-folders are rejected');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000001/x.jpg') $$,
                 '42501', null, 'only png/webp/svg names are accepted');
select throws_ok($$ insert into storage.objects (bucket_id, name)
                    values ('brand-logos', 'logos/x.png') $$,
                 '42501', null, 'uploads outside brands/ are rejected');
with u as (update storage.objects set name = 'brands/ab100000-0000-0000-0000-000000000001/moved.png'
            where bucket_id = 'brand-logos' returning 1)
select is((select count(*)::int from u), 0, 'uploaded logos cannot be overwritten or moved');
select throws_ok($$ update brands set logo_path = 'brands/ab100000-0000-0000-0000-000000000001/never-uploaded.png'
                    where id = 'ab100000-0000-0000-0000-000000000001' $$,
                 '42501', null, 'a brand can only point at an uploaded logo');
select throws_ok($$ update brands set logo_path = 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg'
                    where id = 'ab100000-0000-0000-0000-000000000003' $$,
                 '23514', null, 'a brand cannot point at another brand''s logo');
select lives_ok($$ update brands set logo_path = 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg'
                   where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'a manager can set the uploaded logo');
select lives_ok($$ update brands set name_ar = 'علامة اختبار' where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'other edits keep working while a logo is set');
set local storage.allow_delete_query = 'true';
with d as (delete from storage.objects
            where name = 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg' returning 1)
select is((select count(*)::int from d), 0, 'a logo in use cannot be deleted from storage');
with d as (delete from storage.objects
            where name = 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000002.png' returning 1)
select is((select count(*)::int from d), 1, 'an unused logo can be deleted');
select lives_ok($$ update brands set logo_path = null where id = 'ab100000-0000-0000-0000-000000000001' $$,
                'a manager can remove the logo from a brand');
with d as (delete from storage.objects
            where name = 'brands/ab100000-0000-0000-0000-000000000001/0b1c2d3e-aaaa-4bbb-8ccc-000000000001.svg' returning 1)
select is((select count(*)::int from d), 1, 'then the old logo can be deleted');
select lives_ok($$ update brands set is_active = false where id = 'ab100000-0000-0000-0000-000000000003' $$,
                'a manager can archive a brand');
reset role;

-- ---------------------------------------------------------------- visibility
set local role anon;
select is((select count(*)::int from brands where id = 'ab100000-0000-0000-0000-000000000003'), 0,
          'anon no longer sees an archived brand');
select is((select count(*)::int from storage.objects where bucket_id = 'brand-logos'), 0,
          'anon cannot list the logo bucket (logos are served by public URL)');
reset role;

-- ---------------------------------------------------------------- admin
set local request.jwt.claims = '{"sub":"ab000000-0000-0000-0000-0000000000aa","role":"authenticated"}';
set local role authenticated;
select lives_ok($$ update brands set is_active = true where id = 'ab100000-0000-0000-0000-000000000003' $$,
                'an admin can restore a brand');
select lives_ok($$ insert into storage.objects (bucket_id, name)
                   values ('brand-logos', 'brands/ab100000-0000-0000-0000-000000000003/0b1c2d3e-aaaa-4bbb-8ccc-000000000003.webp') $$,
                'an admin can upload a logo');
select lives_ok($$ update brands set logo_path = 'brands/ab100000-0000-0000-0000-000000000003/0b1c2d3e-aaaa-4bbb-8ccc-000000000003.webp'
                   where id = 'ab100000-0000-0000-0000-000000000003' $$,
                'an admin can set it');
reset role;

-- ---------------------------------------------------------------- functions
select ok((select not prosecdef and proconfig @> array['search_path=""']
           from pg_proc where oid = 'app_private.check_brand_parent()'::regprocedure),
          'check_brand_parent is SECURITY INVOKER with an empty search_path');
select ok(not has_function_privilege('anon', 'app_private.check_brand_parent()', 'EXECUTE'),
          'anon cannot execute check_brand_parent');

select * from finish();
rollback;
