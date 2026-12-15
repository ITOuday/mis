import sys, json
products = json.load(open(sys.argv[1]))
payload = json.dumps([{k: p[k] for k in ("slug","brand","category","name_en","name_ar","summary_en","summary_ar","specs","variants")} for p in products], ensure_ascii=False)
assert "$bessey$" not in payload
mode = sys.argv[2]
sql = f"""begin;
do $do$
declare
  v_data constant jsonb := $bessey${payload}$bessey$;
  p jsonb; v jsonb; v_product uuid; v_variant uuid; v_brand uuid;
begin
  select id into v_brand from public.brands where slug = 'bessey' and is_active;
  if v_brand is null then raise exception 'guard: brand bessey missing'; end if;
  if exists (select 1 from public.products where slug like 'bessey-%') then
    raise exception 'guard: BESSEY products already exist';
  end if;
  if exists (select 1 from public.product_variants pv
              where pv.sku in (select x ->> 'sku' from jsonb_array_elements(v_data) e, jsonb_array_elements(e -> 'variants') x)) then
    raise exception 'guard: some BESSEY SKUs already exist';
  end if;
  for p in select value from jsonb_array_elements(v_data) loop
    insert into public.products (category_id, category_is_public, brand_id, slug, name_en, name_ar, summary_en, summary_ar, specs, status, published_at)
    select c.id, c.is_public, v_brand, p ->> 'slug', p ->> 'name_en', p ->> 'name_ar', p ->> 'summary_en', p ->> 'summary_ar', p -> 'specs', 'active', now()
      from public.categories c where c.slug = p ->> 'category' and c.kind = 'subcategory'
    returning id into v_product;
    if v_product is null then raise exception 'unknown category %', p ->> 'category'; end if;
    for v in select value from jsonb_array_elements(p -> 'variants') loop
      insert into public.product_variants (product_id, product_is_public, sku, price_lyd, unit, min_order_qty, is_default)
      values (v_product, true, v ->> 'sku', (v ->> 'price_lyd')::numeric, v ->> 'unit', (v ->> 'min_order_qty')::int, (v ->> 'is_default')::boolean)
      returning id into v_variant;
      insert into public.inventory_levels (variant_id, on_hand) values (v_variant, 0);
    end loop;
  end loop;
end $do$;
"""
if mode == "dry":
    sql += """do $$ begin
  raise exception 'DRY RUN OK (rolled back): products=%, public=%, variants=%, defaults=%, bands=%, price_placeholders=%',
    (select count(*) from public.products where slug like 'bessey-%'),
    (select count(*) from public.products where slug like 'bessey-%' and is_public),
    (select count(*) from public.product_variants pv join public.products p on p.id = pv.product_id where p.slug like 'bessey-%'),
    (select count(*) from public.product_variants pv join public.products p on p.id = pv.product_id where p.slug like 'bessey-%' and pv.is_default),
    (select json_object_agg(stock_status, n) from (select pv.stock_status, count(*) n from public.product_variants pv join public.products p on p.id = pv.product_id where p.slug like 'bessey-%' group by 1) x),
    (select count(*) from public.product_variants pv join public.products p on p.id = pv.product_id where p.slug like 'bessey-%' and pv.price_lyd = 0.100);
end $$;
"""
sql += "commit;\n"
open(sys.argv[3], "w").write(sql)
print(mode, len(sql))
