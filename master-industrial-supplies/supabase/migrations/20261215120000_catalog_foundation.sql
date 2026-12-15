-- P1 catalog foundation: categories (2 levels), brands, products, variants, media metadata, staff roles.
-- Status: DRAFT for owner review. Not applied to the hosted project. Do not `db push` without explicit approval.
-- Design: categories RLS uses row-local visibility flags kept consistent by ON UPDATE CASCADE foreign keys,
-- so no policy queries its own table and no SECURITY DEFINER function is on the anon read path.
-- Authorisation comes from public.staff_members (never from user_metadata).
-- No products, brands, variants, media or staff rows are created here.

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;

create type public.category_kind  as enum ('department','subcategory');
create type public.product_status as enum ('draft','active','archived');
create type public.media_kind     as enum ('image','datasheet','certificate','manual');
create type public.staff_role     as enum ('admin','catalog_manager');

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  kind public.category_kind not null,
  parent_id uuid, parent_kind public.category_kind, parent_is_public boolean,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name_en text not null check (btrim(name_en) <> '' and name_en = normalize(name_en, NFC)),
  name_ar text not null check (btrim(name_ar) <> '' and name_ar = normalize(name_ar, NFC)),
  description_en text, description_ar text,
  sort_order smallint not null check (sort_order >= 0),
  legacy_index text unique check (legacy_index ~ '^[0-9]+(\.[0-9]+)?$'),
  is_active boolean not null default true,
  is_public boolean generated always as (is_active and coalesce(parent_is_public, true)) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint categories_id_kind_key unique (id, kind),
  constraint categories_id_kind_public_key unique (id, kind, is_public),
  constraint categories_sibling_order_key unique nulls not distinct (parent_id, sort_order) deferrable initially immediate,
  constraint categories_parent_fk foreign key (parent_id, parent_kind, parent_is_public)
    references public.categories (id, kind, is_public) on update cascade on delete restrict,
  constraint categories_two_levels check (
       (kind = 'department'  and parent_id is null and parent_kind is null and parent_is_public is null)
    or (kind = 'subcategory' and parent_id is not null and parent_kind = 'department' and parent_is_public is not null))
);
create index categories_parent_idx on public.categories (parent_id);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> '' and name = normalize(name, NFC)),
  name_ar text check (name_ar is null or (btrim(name_ar) <> '' and name_ar = normalize(name_ar, NFC))),
  is_active boolean not null default true,
  created_by uuid, updated_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null,
  category_kind public.category_kind not null default 'subcategory' check (category_kind = 'subcategory'),
  category_is_public boolean not null,
  brand_id uuid references public.brands (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name_en text not null check (btrim(name_en) <> ''), name_ar text not null check (btrim(name_ar) <> ''),
  summary_en text, summary_ar text, description_en text, description_ar text,
  specs jsonb not null default '[]' check (jsonb_typeof(specs) = 'array'),
  status public.product_status not null default 'draft',
  published_at timestamptz,
  is_public boolean generated always as (status = 'active' and category_is_public) stored,
  created_by uuid, updated_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint products_id_public_key unique (id, is_public),
  constraint products_category_fk foreign key (category_id, category_kind, category_is_public)
    references public.categories (id, kind, is_public) on update cascade on delete restrict,
  constraint products_published_check check (status <> 'active' or published_at is not null)
);
create index products_category_idx on public.products (category_id);
create index products_brand_idx on public.products (brand_id);
create index products_public_idx on public.products (category_id) where is_public;

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  product_is_public boolean not null,
  sku text not null check (sku = upper(btrim(sku)) and sku ~ '^[A-Z0-9][A-Z0-9._/-]{0,63}$'),
  gtin text check (gtin ~ '^[0-9]{8,14}$'),
  price_lyd numeric(12,3) not null check (price_lyd >= 0),
  option_values jsonb not null default '{}' check (jsonb_typeof(option_values) = 'object'),
  unit text not null default 'piece',
  min_order_qty integer not null default 1 check (min_order_qty > 0),
  weight_g integer check (weight_g > 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  is_public boolean generated always as (is_active and product_is_public) stored,
  created_by uuid, updated_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint product_variants_sku_key unique (sku),
  constraint product_variants_id_product_key unique (id, product_id),
  constraint product_variants_id_product_public_key unique (id, product_id, is_public),
  constraint product_variants_product_fk foreign key (product_id, product_is_public)
    references public.products (id, is_public) on update cascade on delete restrict
);
create unique index product_variants_gtin_key on public.product_variants (gtin) where gtin is not null;
create unique index product_variants_one_default on public.product_variants (product_id) where is_default;
create index product_variants_product_idx on public.product_variants (product_id);

create table public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null, product_is_public boolean not null,
  variant_id uuid, variant_is_public boolean,
  kind public.media_kind not null,
  bucket_id text not null, object_path text not null, mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  width integer check (width > 0), height integer check (height > 0),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  alt_en text, alt_ar text, title_en text, title_ar text,
  sort_order smallint not null default 0 check (sort_order >= 0),
  is_primary boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint product_media_variant_flag_check check ((variant_id is null) = (variant_is_public is null)),
  constraint product_media_product_fk foreign key (product_id, product_is_public)
    references public.products (id, is_public) on update cascade on delete restrict,
  constraint product_media_variant_fk foreign key (variant_id, product_id, variant_is_public)
    references public.product_variants (id, product_id, is_public) on update cascade on delete restrict,
  constraint product_media_kind_bucket check (
       (kind = 'image' and bucket_id = 'product-images' and mime_type in ('image/jpeg','image/png','image/webp')
        and width is not null and height is not null)
    or (kind <> 'image' and bucket_id = 'product-documents' and mime_type = 'application/pdf')),
  constraint product_media_path_scoped check (
    object_path like 'products/' || product_id::text || '/%' and object_path !~ '(^|/)\.\.(/|$)'),
  constraint product_media_primary_is_image check (not is_primary or kind = 'image'),
  constraint product_media_object_key unique (bucket_id, object_path),
  constraint product_media_order_key unique nulls not distinct (product_id, variant_id, kind, sort_order)
    deferrable initially immediate
);
create unique index product_media_one_primary_product on public.product_media (product_id) where is_primary and variant_id is null;
create unique index product_media_one_primary_variant on public.product_media (variant_id) where is_primary and variant_id is not null;
create index product_media_variant_idx on public.product_media (variant_id) where variant_id is not null;

create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete restrict,
  role public.staff_role not null,
  is_active boolean not null default true,
  granted_by uuid, granted_at timestamptz not null default now(), revoked_at timestamptz
);

create function public.set_updated_at() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at := now(); return new; end $$;
revoke all on function public.set_updated_at() from public, anon, authenticated;
create trigger set_updated_at before update on public.categories       for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.brands           for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.products         for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product_variants for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product_media    for each row execute function public.set_updated_at();

create schema app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;
create function app_private.has_staff_role(roles public.staff_role[])
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.staff_members s
                 where s.user_id = (select auth.uid()) and s.is_active and s.role = any (roles));
$$;
revoke all on function app_private.has_staff_role(public.staff_role[]) from public;
grant execute on function app_private.has_staff_role(public.staff_role[]) to authenticated;

-- Grants
revoke all on public.categories, public.brands, public.products, public.product_variants,
              public.product_media, public.staff_members from anon, authenticated;
grant select on public.categories, public.brands, public.products, public.product_variants, public.product_media
  to anon, authenticated;
grant select on public.staff_members to authenticated;
grant insert on public.brands, public.products, public.product_variants, public.product_media to authenticated;
grant update (slug, name, name_ar, is_active) on public.brands to authenticated;
grant update (category_id, category_is_public, brand_id, slug, name_en, name_ar, summary_en, summary_ar,
              description_en, description_ar, specs, status, published_at) on public.products to authenticated;
grant update (sku, gtin, price_lyd, option_values, unit, min_order_qty, weight_g, is_default, is_active)
  on public.product_variants to authenticated;
grant update (alt_en, alt_ar, title_en, title_ar, sort_order, is_primary) on public.product_media to authenticated;
grant delete on public.product_media to authenticated;
grant update (name_en, name_ar, description_en, description_ar, sort_order, is_active) on public.categories to authenticated;

-- RLS
alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_media enable row level security;
alter table public.staff_members enable row level security;

create policy staff_read_own on public.staff_members for select to authenticated using (user_id = (select auth.uid()));

create policy categories_public_read on public.categories       for select to anon, authenticated using (is_public);
create policy brands_public_read     on public.brands           for select to anon, authenticated using (is_active);
create policy products_public_read   on public.products         for select to anon, authenticated using (is_public);
create policy variants_public_read   on public.product_variants for select to anon, authenticated using (is_public);
create policy media_public_read      on public.product_media    for select to anon, authenticated
  using (kind = 'image' and product_is_public and coalesce(variant_is_public, true));

create policy categories_staff_read on public.categories for select to authenticated
  using ((select app_private.has_staff_role('{admin,catalog_manager}')));
create policy categories_staff_update on public.categories for update to authenticated
  using ((select app_private.has_staff_role('{admin,catalog_manager}')))
  with check ((select app_private.has_staff_role('{admin,catalog_manager}')));
do $$ declare t text; begin
  foreach t in array array['brands','products','product_variants','product_media'] loop
    execute format('create policy %1$s_staff_read on public.%1$s for select to authenticated using ((select app_private.has_staff_role(''{admin,catalog_manager}'')))', t);
    execute format('create policy %1$s_staff_insert on public.%1$s for insert to authenticated with check ((select app_private.has_staff_role(''{admin,catalog_manager}'')))', t);
    execute format('create policy %1$s_staff_update on public.%1$s for update to authenticated using ((select app_private.has_staff_role(''{admin,catalog_manager}''))) with check ((select app_private.has_staff_role(''{admin,catalog_manager}'')))', t);
  end loop; end $$;
create policy product_media_staff_delete on public.product_media for delete to authenticated
  using ((select app_private.has_staff_role('{admin,catalog_manager}')));
