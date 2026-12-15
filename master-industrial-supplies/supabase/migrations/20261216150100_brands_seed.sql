-- Brands sold by MIS, as confirmed by the owner on 2026-12-15.
-- Henkel is the parent of LOCTITE, BONDERITE and TEROSON. Intersystem is left out for now.
-- Logos are NOT seeded: staff upload the official files from /admin -> Catalog -> Brands.
-- Websites are left empty for staff to fill in.
--
-- Conflict handling: a brand whose slug already exists with the same values is left alone;
-- a slug that exists with different values raises, and nothing in this migration is applied.
do $$
declare
  v_seed constant jsonb := '[
    {"slug":"henkel",             "name":"Henkel",             "name_ar":"هنكل",            "sort_order":10, "parent":null},
    {"slug":"loctite",            "name":"LOCTITE",            "name_ar":"لوكتايت",         "sort_order":11, "parent":"henkel"},
    {"slug":"bonderite",          "name":"BONDERITE",          "name_ar":"بونديرايت",       "sort_order":12, "parent":"henkel"},
    {"slug":"teroson",            "name":"TEROSON",            "name_ar":"تيروسون",         "sort_order":13, "parent":"henkel"},
    {"slug":"knipex",             "name":"KNIPEX",             "name_ar":"كنيبكس",          "sort_order":20, "parent":null},
    {"slug":"wera",               "name":"Wera",               "name_ar":"فيرا",            "sort_order":30, "parent":null},
    {"slug":"showa",              "name":"SHOWA",              "name_ar":"شوا",             "sort_order":40, "parent":null},
    {"slug":"hazet",              "name":"HAZET",              "name_ar":"هازيت",           "sort_order":50, "parent":null},
    {"slug":"bosch-professional", "name":"Bosch Professional", "name_ar":"بوش بروفيشنال",   "sort_order":60, "parent":null},
    {"slug":"microtech",          "name":"MICROTECH",          "name_ar":"ميكروتك",         "sort_order":70, "parent":null},
    {"slug":"bessey",             "name":"BESSEY",             "name_ar":"بيسي",            "sort_order":80, "parent":null}
  ]';
  v_row jsonb;
  v_existing record;
begin
  -- Parents first (the array lists them first), so a child can look its parent up.
  for v_row in select value from jsonb_array_elements(v_seed) loop
    select b.name, b.name_ar, b.sort_order, p.slug as parent_slug, b.is_active
      into v_existing
      from public.brands b left join public.brands p on p.id = b.parent_id
     where b.slug = v_row ->> 'slug';
    if found then
      if v_existing.name is distinct from v_row ->> 'name'
         or v_existing.name_ar is distinct from v_row ->> 'name_ar'
         or v_existing.sort_order is distinct from (v_row ->> 'sort_order')::smallint
         or v_existing.parent_slug is distinct from v_row ->> 'parent' then
        raise exception using errcode = 'P0001', message = 'brand_seed_conflict',
          detail = 'brand ' || (v_row ->> 'slug') || ' exists with different values';
      end if;
    else
      insert into public.brands (slug, name, name_ar, sort_order, parent_id)
      values (v_row ->> 'slug', v_row ->> 'name', v_row ->> 'name_ar', (v_row ->> 'sort_order')::smallint,
              (select p.id from public.brands p where p.slug = v_row ->> 'parent'));
    end if;
  end loop;
end $$;
