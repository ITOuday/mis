-- P1 category seed: the 8 departments and 32 subcategories from src/features/store/translations.ts.
-- Status: DRAFT. Slugs are PROPOSED and pending owner review. Not applied to the hosted project.
-- Whole-set conflict detection: inserts only into an empty table; an exact match is a no-op; any difference in
-- slug, kind, parent slug, parent_kind, name_en, name_ar, description_en, description_ar, sort_order,
-- legacy_index, is_active, parent_is_public or is_public raises and nothing is applied.
-- src/test/category-seed.test.ts checks these rows against translations.ts.
do $$
declare v_diff text;
begin
  create temp table expected (
    slug text primary key, kind public.category_kind not null, parent_slug text,
    parent_kind public.category_kind, name_en text not null, name_ar text not null,
    description_en text, description_ar text, sort_order smallint not null,
    legacy_index text not null unique, is_active boolean not null,
    parent_is_public boolean, is_public boolean not null
  ) on commit drop;

  insert into expected values
    ('measurement-control','department',null,null,'Measurement & Control','القياس والتحكم',null,null,0,'0',true,null,true),
    ('measuring-instruments','subcategory','measurement-control','department','Measuring instruments','أجهزة القياس',null,null,0,'0.0',true,true,true),
    ('pressure-temperature','subcategory','measurement-control','department','Pressure & temperature','الضغط ودرجة الحرارة',null,null,1,'0.1',true,true,true),
    ('testing-inspection','subcategory','measurement-control','department','Testing & inspection','الفحص والاختبار',null,null,2,'0.2',true,true,true),
    ('scales','subcategory','measurement-control','department','Scales','الموازين',null,null,3,'0.3',true,true,true),
    ('fluid-transmission','department',null,null,'Fluid Transmission','نقل السوائل',null,null,1,'1',true,null,true),
    ('pumps','subcategory','fluid-transmission','department','Pumps','المضخات',null,null,0,'1.0',true,true,true),
    ('hoses-fittings','subcategory','fluid-transmission','department','Hoses & fittings','الخراطيم والوصلات',null,null,1,'1.1',true,true,true),
    ('valves','subcategory','fluid-transmission','department','Valves','الصمامات',null,null,2,'1.2',true,true,true),
    ('pneumatics-hydraulics','subcategory','fluid-transmission','department','Pneumatics & hydraulics','الأنظمة الهوائية والهيدروليكية',null,null,3,'1.3',true,true,true),
    ('automation-electrical','department',null,null,'Automation & Electrical','الأتمتة والكهرباء',null,null,2,'2',true,null,true),
    ('sensors-switches','subcategory','automation-electrical','department','Sensors & switches','الحساسات والمفاتيح',null,null,0,'2.0',true,true,true),
    ('motors-drives','subcategory','automation-electrical','department','Motors & drives','المحركات وأنظمة القيادة',null,null,1,'2.1',true,true,true),
    ('cables-connectors','subcategory','automation-electrical','department','Cables & connectors','الكابلات والموصلات',null,null,2,'2.2',true,true,true),
    ('electrical-protection','subcategory','automation-electrical','department','Electrical protection','الحماية الكهربائية',null,null,3,'2.3',true,true,true),
    ('safety-ppe','department',null,null,'Safety & PPE','السلامة ومعدات الوقاية',null,null,3,'3',true,null,true),
    ('hard-hats','subcategory','safety-ppe','department','Hard hats','الخوذ الواقية',null,null,0,'3.0',true,true,true),
    ('work-gloves','subcategory','safety-ppe','department','Work gloves','قفازات العمل',null,null,1,'3.1',true,true,true),
    ('safety-footwear','subcategory','safety-ppe','department','Safety footwear','أحذية السلامة',null,null,2,'3.2',true,true,true),
    ('eye-hearing-protection','subcategory','safety-ppe','department','Eye & hearing protection','حماية العين والسمع',null,null,3,'3.3',true,true,true),
    ('maintenance-production','department',null,null,'Maintenance & Production','الصيانة والإنتاج',null,null,4,'4',true,null,true),
    ('lubricants-greases','subcategory','maintenance-production','department','Lubricants & greases','الزيوت والشحوم',null,null,0,'4.0',true,true,true),
    ('cleaning-supplies','subcategory','maintenance-production','department','Cleaning supplies','مستلزمات التنظيف',null,null,1,'4.1',true,true,true),
    ('adhesives-sealants','subcategory','maintenance-production','department','Adhesives & sealants','المواد اللاصقة ومانعات التسرب',null,null,2,'4.2',true,true,true),
    ('welding-supplies','subcategory','maintenance-production','department','Welding supplies','مستلزمات اللحام',null,null,3,'4.3',true,true,true),
    ('logistics-workshop','department',null,null,'Logistics & Workshop','اللوجستيات والورشة',null,null,5,'5',true,null,true),
    ('storage-shelving','subcategory','logistics-workshop','department','Storage & shelving','التخزين والرفوف',null,null,0,'5.0',true,true,true),
    ('lifting-handling','subcategory','logistics-workshop','department','Lifting & handling','الرفع والمناولة',null,null,1,'5.1',true,true,true),
    ('workbenches','subcategory','logistics-workshop','department','Workbenches','طاولات العمل',null,null,2,'5.2',true,true,true),
    ('trolleys-pallet-trucks','subcategory','logistics-workshop','department','Trolleys & pallet trucks','العربات ورافعات المنصات',null,null,3,'5.3',true,true,true),
    ('industrial-performance','department',null,null,'Industrial Performance','الأداء الصناعي',null,null,6,'6',true,null,true),
    ('bearings','subcategory','industrial-performance','department','Bearings','المحامل',null,null,0,'6.0',true,true,true),
    ('power-transmission','subcategory','industrial-performance','department','Power transmission','نقل الحركة',null,null,1,'6.1',true,true,true),
    ('seals-gaskets','subcategory','industrial-performance','department','Seals & gaskets','موانع التسرب والحشيات',null,null,2,'6.2',true,true,true),
    ('vibration-control','subcategory','industrial-performance','department','Vibration control','التحكم في الاهتزاز',null,null,3,'6.3',true,true,true),
    ('tooling','department',null,null,'Tooling','العدد والأدوات',null,null,7,'7',true,null,true),
    ('hand-tools','subcategory','tooling','department','Hand tools','العدد اليدوية',null,null,0,'7.0',true,true,true),
    ('power-tools','subcategory','tooling','department','Power tools','العدد الكهربائية',null,null,1,'7.1',true,true,true),
    ('cutting-tools','subcategory','tooling','department','Cutting tools','أدوات القطع',null,null,2,'7.2',true,true,true),
    ('tool-storage','subcategory','tooling','department','Tool storage','تخزين الأدوات',null,null,3,'7.3',true,true,true)
;

  if (select count(*) from expected where kind = 'department') <> 8
     or (select count(*) from expected where kind = 'subcategory') <> 32
     or exists (select 1 from expected where kind = 'subcategory' group by parent_slug having count(*) <> 4)
     or exists (select 1 from expected e where e.kind = 'subcategory'
                and not exists (select 1 from expected p where p.slug = e.parent_slug and p.kind = 'department'))
  then
    raise exception 'category seed: expected list is malformed';
  end if;

  if not exists (select 1 from public.categories) then
    insert into public.categories (kind, slug, name_en, name_ar, description_en, description_ar,
                                   sort_order, legacy_index, is_active)
      select kind, slug, name_en, name_ar, description_en, description_ar, sort_order, legacy_index, is_active
      from expected where kind = 'department';
    insert into public.categories (kind, parent_id, parent_kind, parent_is_public, slug, name_en, name_ar,
                                   description_en, description_ar, sort_order, legacy_index, is_active)
      select e.kind, d.id, 'department', d.is_public, e.slug, e.name_en, e.name_ar,
             e.description_en, e.description_ar, e.sort_order, e.legacy_index, e.is_active
      from expected e join public.categories d on d.slug = e.parent_slug and d.kind = 'department'
      where e.kind = 'subcategory';
  end if;

  with actual as (
    select c.slug, c.kind, p.slug as parent_slug, c.parent_kind, c.name_en, c.name_ar,
           c.description_en, c.description_ar, c.sort_order, c.legacy_index,
           c.is_active, c.parent_is_public, c.is_public
    from public.categories c left join public.categories p on p.id = c.parent_id
  ),
  diff as (
    (select 'missing_or_changed' as side, slug from (table expected except table actual) a)
    union all
    (select 'unexpected' as side, slug from (table actual except table expected) b)
  )
  select string_agg(side || ':' || slug, ', ' order by slug, side) into v_diff from diff;

  if v_diff is not null then
    raise exception 'category seed conflict, nothing applied: %', v_diff;
  end if;
end $$;
