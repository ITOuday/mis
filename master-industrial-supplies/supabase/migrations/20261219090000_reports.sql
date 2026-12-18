-- Basic business reports for /admin (sales, products & stock, customers & quotes, site searches).
-- Forward-only; reads the existing tables and changes none of them.
--
--   * public.search_log: what visitors search for on the storefront and how many products were
--     found. Anonymous on purpose: only the normalized search text, the result count, the
--     language and the time; no user id, IP or session. Written only through log_search()
--     (anon + authenticated, rate limited), read only by admins, kept about 13 months.
--   * public.admin_reports(p_from, p_to): one JSON document with every report for a period, plus
--     the previous period of the same length for comparison. Admins only (re-checks the role).
--     Days are counted in Libya time (Africa/Tripoli).

-- ---------------------------------------------------------------- search log
create table public.search_log (
  id          bigint generated always as identity primary key,
  query       text not null check (char_length(query) between 2 and 100 and query = lower(query)),
  results     integer not null check (results between 0 and 100000),
  locale      text not null default 'en' check (locale in ('en', 'ar')),
  searched_at timestamptz not null default now()
);
create index search_log_searched_at_idx on public.search_log (searched_at);
revoke all on public.search_log from anon, authenticated, service_role;
grant select on public.search_log to authenticated;   -- RLS: admins only
alter table public.search_log enable row level security;
create policy search_log_admin_read on public.search_log for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- Records one storefront search. Silently ignores too-short text and floods (more than 300
-- searches in the last minute, site-wide), and now and then removes entries older than 400 days.
create function public.log_search(p_query text, p_results integer, p_locale text default 'en')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_query text := left(lower(btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))), 100);
begin
  if char_length(v_query) < 2 or p_results is null or p_results < 0 then
    return;
  end if;
  if (select count(*) from public.search_log s where s.searched_at > now() - interval '1 minute') >= 300 then
    return;
  end if;
  insert into public.search_log (query, results, locale)
  values (v_query, least(p_results, 100000), case when p_locale = 'ar' then 'ar' else 'en' end);
  if random() < 0.01 then
    delete from public.search_log s where s.searched_at < now() - interval '400 days';
  end if;
end $$;
revoke all on function public.log_search(text, integer, text) from public;
grant execute on function public.log_search(text, integer, text) to anon, authenticated;

-- ---------------------------------------------------------------- reports
-- p_from / p_to are dates in Libya time; the period includes both days (at most 3 years).
create function public.admin_reports(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz       constant text := 'Africa/Tripoli';
  v_start    timestamptz;
  v_end      timestamptz;
  v_days     integer;
  v_pstart   timestamptz;
  v_monthly  boolean;
  v_sales    jsonb;
  v_products jsonb;
  v_customers jsonb;
  v_searches jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1100 then
    raise exception using errcode = 'P0001', message = 'invalid_period';
  end if;
  v_start   := p_from::timestamp at time zone v_tz;
  v_end     := (p_to + 1)::timestamp at time zone v_tz;
  v_days    := p_to - p_from + 1;
  v_pstart  := (p_from - v_days)::timestamp at time zone v_tz;
  v_monthly := v_days > 62;

  -- ------------------------------------------------------------ sales
  with cur as (
    select * from public.orders o where o.placed_at >= v_start and o.placed_at < v_end
  ), prev as (
    select * from public.orders o where o.placed_at >= v_pstart and o.placed_at < v_start
  ), buckets as (
    select b::date as day
      from generate_series(case when v_monthly then date_trunc('month', p_from) else p_from end,
                           p_to, case when v_monthly then interval '1 month' else interval '1 day' end) b
  ), series as (
    select bk.day,
           count(o.id) filter (where o.status <> 'cancelled') as orders,
           coalesce(sum(o.total_lyd) filter (where o.status <> 'cancelled'), 0) as value
      from buckets bk
      left join cur o on (case when v_monthly then date_trunc('month', o.placed_at at time zone v_tz)::date
                               else (o.placed_at at time zone v_tz)::date end) = bk.day
     group by bk.day
  ), collected as (
    select bk.day, coalesce(sum(o.amount_collected_lyd), 0) as collected
      from buckets bk
      left join public.orders o
        on o.paid_at >= v_start and o.paid_at < v_end
       and (case when v_monthly then date_trunc('month', o.paid_at at time zone v_tz)::date
                 else (o.paid_at at time zone v_tz)::date end) = bk.day
     group by bk.day
  )
  select jsonb_build_object(
    'orders',        (select count(*) from cur where status <> 'cancelled'),
    'orders_prev',   (select count(*) from prev where status <> 'cancelled'),
    'value',         (select coalesce(sum(total_lyd), 0) from cur where status <> 'cancelled'),
    'value_prev',    (select coalesce(sum(total_lyd), 0) from prev where status <> 'cancelled'),
    'collected',     (select coalesce(sum(o.amount_collected_lyd), 0) from public.orders o
                       where o.paid_at >= v_start and o.paid_at < v_end),
    'collected_prev',(select coalesce(sum(o.amount_collected_lyd), 0) from public.orders o
                       where o.paid_at >= v_pstart and o.paid_at < v_start),
    'average',       (select round(avg(total_lyd), 3) from cur where status <> 'cancelled'),
    'average_prev',  (select round(avg(total_lyd), 3) from prev where status <> 'cancelled'),
    'items',         (select coalesce(sum(i.quantity), 0) from public.order_items i
                       join cur o on o.id = i.order_id where o.status <> 'cancelled'),
    'delivered',     (select count(*) from public.orders o where o.delivered_at >= v_start and o.delivered_at < v_end),
    'cancelled',     (select count(*) from cur where status = 'cancelled'),
    'cancel_reasons',(select coalesce(jsonb_object_agg(r, n), '{}') from
                       (select cancel_reason::text as r, count(*) as n from cur
                         where status = 'cancelled' group by 1) x),
    'failed_deliveries', (select count(*) from cur where delivery_attempts > 0),
    'open_now',      jsonb_build_object(
                       'placed',  (select count(*) from public.orders where status = 'placed'),
                       'shipped', (select count(*) from public.orders where status = 'shipped')),
    'bucket',        case when v_monthly then 'month' else 'day' end,
    'series',        (select coalesce(jsonb_agg(jsonb_build_object(
                         'day', s.day, 'orders', s.orders, 'value', s.value, 'collected', c.collected)
                       order by s.day), '[]') from series s join collected c on c.day = s.day),
    'cities',        (select coalesce(jsonb_agg(x order by x.value desc, x.city), '[]') from
                       (select initcap(lower(btrim(delivery_city))) as city, count(*) as orders,
                               sum(total_lyd) as value
                          from cur where status <> 'cancelled' group by 1
                         order by 3 desc, 1 limit 10) x)
  ) into v_sales;

  -- ------------------------------------------------------------ products and stock
  with sold as (
    select i.product_id, i.sku, i.product_name_en, i.product_name_ar, i.quantity, i.line_total_lyd
      from public.order_items i
      join public.orders o on o.id = i.order_id
     where o.placed_at >= v_start and o.placed_at < v_end and o.status <> 'cancelled'
  ), by_product as (
    select s.product_id, min(s.product_name_en) as name_en, min(s.product_name_ar) as name_ar,
           string_agg(distinct s.sku, ', ') as skus, sum(s.quantity) as quantity, sum(s.line_total_lyd) as value
      from sold s group by s.product_id
  ), stock as (
    select v.sku, p.name_en, p.name_ar, l.on_hand, l.reserved, l.on_hand - l.reserved as available,
           l.low_stock_threshold as threshold, v.stock_status::text as status
      from public.product_variants v
      join public.products p on p.id = v.product_id
      join public.inventory_levels l on l.variant_id = v.id
     where v.is_active and p.status = 'active'
       and v.stock_status in ('low_stock', 'out_of_stock')
  )
  select jsonb_build_object(
    'top_quantity', (select coalesce(jsonb_agg(x order by x.quantity desc, x.value desc), '[]') from
                      (select * from by_product order by quantity desc, value desc limit 10) x),
    'top_value',    (select coalesce(jsonb_agg(x order by x.value desc, x.quantity desc), '[]') from
                      (select * from by_product order by value desc, quantity desc limit 10) x),
    'products_sold', (select count(*) from by_product),
    'active_products', (select count(*) from public.products p where p.status = 'active'),
    'not_sold_count', (select count(*) from public.products p
                        where p.status = 'active' and not exists (select 1 from by_product b where b.product_id = p.id)),
    'not_sold',     (select coalesce(jsonb_agg(x order by x.published_at nulls last, x.name_en), '[]') from
                      (select p.name_en, p.name_ar, p.slug, p.published_at from public.products p
                        where p.status = 'active'
                          and not exists (select 1 from by_product b where b.product_id = p.id)
                        order by p.published_at nulls last, p.name_en limit 20) x),
    'out_of_stock', (select count(*) from stock where status = 'out_of_stock'),
    'low_stock',    (select count(*) from stock where status = 'low_stock'),
    'stock_alerts', (select coalesce(jsonb_agg(x order by x.available, x.sku), '[]') from
                      (select * from stock order by available, sku limit 50) x)
  ) into v_products;

  -- ------------------------------------------------------------ customers, quotes, satisfaction
  with buyers as (
    select o.customer_id, count(*) as orders, sum(o.total_lyd) as value
      from public.orders o
     where o.placed_at >= v_start and o.placed_at < v_end and o.status <> 'cancelled'
     group by o.customer_id
  ), first_orders as (
    select o.customer_id, min(o.placed_at) as first_at
      from public.orders o where o.status <> 'cancelled' group by o.customer_id
  ), quotes as (
    select * from public.quote_requests q where q.submitted_at >= v_start and q.submitted_at < v_end
  )
  select jsonb_build_object(
    'buyers',       (select count(*) from buyers),
    'new_buyers',   (select count(*) from buyers b join first_orders f on f.customer_id = b.customer_id
                      where f.first_at >= v_start),
    'returning_buyers', (select count(*) from buyers b join first_orders f on f.customer_id = b.customer_id
                      where f.first_at < v_start),
    'new_contacts', (select coalesce(jsonb_object_agg(source, n), '{}') from
                      (select c.source, count(*) as n from public.customer_contacts c
                        where c.first_seen_at >= v_start and c.first_seen_at < v_end group by 1) x),
    'top_customers',(select coalesce(jsonb_agg(x order by x.value desc, x.email), '[]') from
                      (select coalesce(c.name, '') as name, coalesce(c.company, '') as company,
                              coalesce(c.email, '') as email, b.orders, b.value
                         from buyers b left join public.customer_contacts c on c.customer_id = b.customer_id
                        order by b.value desc, c.email limit 10) x),
    'quotes',       jsonb_build_object(
                      'received',  (select count(*) from quotes),
                      'open',      (select count(*) from quotes where status <> 'closed'),
                      'won',       (select count(*) from quotes where outcome = 'won'),
                      'lost',      (select count(*) from quotes where outcome = 'lost'),
                      'no_response', (select count(*) from quotes where outcome = 'no_response'),
                      'spam',      (select count(*) from quotes where outcome = 'spam'),
                      'avg_hours_to_review', (select round((extract(epoch from avg(reviewed_at - submitted_at)) / 3600)::numeric, 1)
                                                from quotes where reviewed_at is not null),
                      'waiting_now', (select count(*) from public.quote_requests where status = 'new')),
    'survey',       (select jsonb_build_object('answers', count(*), 'average', round(avg(s.rating), 2))
                       from public.order_surveys s
                      where s.submitted_at >= v_start and s.submitted_at < v_end),
    'reviews',      (select jsonb_build_object('received', count(*), 'average', round(avg(r.rating), 2),
                                               'waiting_now', (select count(*) from public.store_reviews where status = 'pending'))
                       from public.store_reviews r
                      where r.submitted_at >= v_start and r.submitted_at < v_end)
  ) into v_customers;

  -- ------------------------------------------------------------ site searches
  with s as (
    select * from public.search_log l where l.searched_at >= v_start and l.searched_at < v_end
  )
  select jsonb_build_object(
    'total',        (select count(*) from s),
    'unique_terms', (select count(distinct query) from s),
    'no_results',   (select count(*) from s where results = 0),
    'top',          (select coalesce(jsonb_agg(x order by x.searches desc, x.query), '[]') from
                      (select query, count(*) as searches, max(results) filter (where searched_at = last_at) as last_results
                         from (select s.*, max(searched_at) over (partition by query) as last_at from s) t
                        group by query order by 2 desc, 1 limit 20) x),
    'top_no_results', (select coalesce(jsonb_agg(x order by x.searches desc, x.query), '[]') from
                      (select query, count(*) as searches, max(searched_at) as last_searched
                         from s where results = 0 group by query order by 2 desc, 1 limit 20) x)
  ) into v_searches;

  return jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'days', v_days,
                                 'previous_from', p_from - v_days, 'previous_to', p_from - 1),
    'sales', v_sales, 'products', v_products, 'customers', v_customers, 'searches', v_searches,
    'generated_at', now());
end $$;
revoke all on function public.admin_reports(date, date) from public, anon;
grant execute on function public.admin_reports(date, date) to authenticated;
