-- MANUAL ROLLBACK for the P1 catalog foundation. This is NOT a migration and must not be placed in
-- supabase/migrations/. Run only with explicit approval, and only while the catalog holds no business data.
-- Afterwards the two migration versions must be marked reverted in the migration history (separate approved step).
begin;
do $$
begin
  if exists (select 1 from public.products) or exists (select 1 from public.brands)
     or exists (select 1 from public.product_variants) or exists (select 1 from public.product_media)
     or exists (select 1 from public.staff_members) then
    raise exception 'rollback refused: catalog or staff tables contain data; take a backup and plan a forward migration';
  end if;
end $$;
drop table public.product_media, public.product_variants, public.products, public.brands,
           public.staff_members, public.categories;
drop function public.set_updated_at();
drop function app_private.has_staff_role(public.staff_role[]);
drop schema app_private;
drop type public.staff_role, public.media_kind, public.product_status, public.category_kind;
-- Default privileges are intentionally left revoked: the prior hosted state is unverified, and revoked is the safer state.
commit;
