-- Monthly report email (owner's request): on the 1st of each month, after 08:00 Libya time, the
-- report of the month just ended is emailed to the addresses set in /admin -> Reports.
-- Forward-only; builds on 20261219090000_reports.sql.
--
--   * app_private.build_report(from, to): the report document (moved out of admin_reports, which
--     now only checks the admin role and calls it), so the email and the Reports tab match.
--   * app_private.report_settings: on/off + up to 5 recipients (OFF and empty by default; set from
--     /admin). Addresses live in the database, not in the code.
--   * public.report_emails: outbox (one automatic email per month; admins can also send one now).
--   * pg_cron 'mis-dispatch-report-emails' hourly -> dispatch-report-emails Edge Function (same
--     Vault secrets and x-dispatch-secret as the other dispatchers). It queues (queue_monthly_report,
--     only during the first 7 days of a month), claims, renders and sends with Resend.

-- ---------------------------------------------------------------- report document (internal)
create function app_private.build_report(p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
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
revoke all on function app_private.build_report(date, date) from public, anon, authenticated, service_role;

create or replace function public.admin_reports(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  return app_private.build_report(p_from, p_to);
end $$;

-- ---------------------------------------------------------------- settings
create table app_private.report_settings (
  id              boolean primary key default true check (id),
  monthly_enabled boolean not null default false,
  recipients      text[] not null default '{}' check (cardinality(recipients) <= 5),
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
insert into app_private.report_settings default values;
revoke all on app_private.report_settings from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- outbox
create table public.report_emails (
  id                  uuid primary key default gen_random_uuid(),
  period_start        date not null check (extract(day from period_start) = 1),
  manual              boolean not null default false,
  recipients          text[] not null check (cardinality(recipients) between 1 and 5),
  status              text not null default 'pending'
                      check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts            smallint not null default 0 check (attempts >= 0),
  last_attempt_at     timestamptz,
  sent_at             timestamptz,
  provider_message_id text,
  last_error          text,
  created_at          timestamptz not null default now(),
  created_by          uuid
);
-- One automatic email per month.
create unique index report_emails_monthly_once on public.report_emails (period_start) where not manual;
revoke all on public.report_emails from anon, authenticated, service_role;
grant select on public.report_emails to authenticated;   -- RLS: admins only
grant select on public.report_emails to service_role;
alter table public.report_emails enable row level security;
create policy report_emails_admin_read on public.report_emails for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- sending (service_role only)
-- Queues last month's report once, from the 1st at 08:00 Libya time until the 7th (catch-up if the
-- dispatcher was down). Does nothing while switched off or without recipients.
create function public.queue_monthly_report(p_now timestamptz default now())
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_s      app_private.report_settings;
  v_local  timestamp := p_now at time zone 'Africa/Tripoli';
  v_period date := (date_trunc('month', v_local) - interval '1 month')::date;
  v_count  integer;
begin
  select * into v_s from app_private.report_settings where id;
  if not found or not v_s.monthly_enabled or cardinality(v_s.recipients) = 0 then
    return 0;
  end if;
  if extract(day from v_local) > 7 or (extract(day from v_local) = 1 and extract(hour from v_local) < 8) then
    return 0;
  end if;
  insert into public.report_emails (period_start, recipients, created_at)
  values (v_period, v_s.recipients, p_now)
  on conflict (period_start) where not manual do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.queue_monthly_report(timestamptz) from public, anon, authenticated;
grant execute on function public.queue_monthly_report(timestamptz) to service_role;

create function public.claim_due_report_emails(p_limit integer default 5)
returns table (email_id uuid)
language sql stable security invoker set search_path = '' as $$
  select r.id from public.report_emails r
   where r.attempts < 5
     and (r.status in ('pending', 'failed')
          or (r.status = 'sending' and r.last_attempt_at < now() - interval '5 minutes'))
   order by r.created_at
   limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;
revoke all on function public.claim_due_report_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_due_report_emails(integer) to service_role;

-- Claims one report email and returns its recipients and the report of that month.
create function public.claim_report_email(p_email_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.report_emails;
  v_end date;
begin
  update public.report_emails r
     set status = 'sending', attempts = r.attempts + 1, last_attempt_at = now()
   where r.id = p_email_id and r.attempts < 5
     and (r.status in ('pending', 'failed')
          or (r.status = 'sending' and r.last_attempt_at < now() - interval '5 minutes'))
  returning * into v_row;
  if not found then
    select * into v_row from public.report_emails r where r.id = p_email_id;
    return jsonb_build_object('state', case
      when not found then 'not_found'
      when v_row.status = 'sent' then 'already_sent'
      when v_row.status = 'sending' then 'in_progress'
      else 'gave_up' end);
  end if;
  v_end := (v_row.period_start + interval '1 month' - interval '1 day')::date;
  return jsonb_build_object(
    'state', 'claimed',
    'email', jsonb_build_object(
      'email_id', v_row.id, 'period_start', v_row.period_start, 'period_end', v_end,
      'manual', v_row.manual, 'recipients', to_jsonb(v_row.recipients), 'attempt', v_row.attempts,
      'report', app_private.build_report(v_row.period_start, v_end)));
end $$;
revoke all on function public.claim_report_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_report_email(uuid) to service_role;

create function public.complete_report_email(
  p_email_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.report_emails r
     set status = case when p_sent then 'sent' else 'failed' end,
         sent_at = case when p_sent then now() end,
         provider_message_id = case when p_sent then left(p_provider_message_id, 200) else r.provider_message_id end,
         last_error = case when p_sent then null else left(coalesce(p_error, 'unknown error'), 500) end
   where r.id = p_email_id and r.status = 'sending';
end $$;
revoke all on function public.complete_report_email(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.complete_report_email(uuid, boolean, text, text) to service_role;

-- ---------------------------------------------------------------- admin
create function public.admin_report_email_settings()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_s app_private.report_settings;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select * into v_s from app_private.report_settings where id;
  return jsonb_build_object(
    'enabled', v_s.monthly_enabled,
    'recipients', to_jsonb(v_s.recipients),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'period_start', x.period_start, 'manual', x.manual, 'status', x.status,
               'recipients', to_jsonb(x.recipients), 'created_at', x.created_at, 'sent_at', x.sent_at,
               'attempts', x.attempts, 'last_error', x.last_error) order by x.created_at desc)
        from (select * from public.report_emails order by created_at desc limit 12) x), '[]'::jsonb));
end $$;
revoke all on function public.admin_report_email_settings() from public, anon;
grant execute on function public.admin_report_email_settings() to authenticated;

-- Switches the monthly email and sets 1-5 recipients (trimmed, lower-cased, de-duplicated).
create function public.admin_set_report_email(p_enabled boolean, p_recipients text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_list text[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_enabled is null then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  select coalesce(array_agg(e order by first_pos), '{}') into v_list
    from (select lower(btrim(x)) as e, min(ord) as first_pos
            from unnest(coalesce(p_recipients, '{}')) with ordinality as t(x, ord)
           where btrim(coalesce(x, '')) <> ''
           group by 1) s;
  if cardinality(v_list) > 5 or exists (
       select 1 from unnest(v_list) e
        where char_length(e) > 254 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception using errcode = 'P0001', message = 'invalid_recipients';
  end if;
  if p_enabled and cardinality(v_list) = 0 then
    raise exception using errcode = 'P0001', message = 'recipients_required';
  end if;
  update app_private.report_settings
     set monthly_enabled = p_enabled, recipients = v_list, updated_at = now(), updated_by = v_uid
   where id;
  return jsonb_build_object('enabled', p_enabled, 'recipients', to_jsonb(v_list));
end $$;
revoke all on function public.admin_set_report_email(boolean, text[]) from public, anon;
grant execute on function public.admin_set_report_email(boolean, text[]) to authenticated;

-- Sends last month's report now (within the hour) to the saved recipients; at most 3 per hour.
create function public.admin_send_report_now()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_s      app_private.report_settings;
  v_period date := (date_trunc('month', now() at time zone 'Africa/Tripoli') - interval '1 month')::date;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select * into v_s from app_private.report_settings where id;
  if cardinality(v_s.recipients) = 0 then
    raise exception using errcode = 'P0001', message = 'recipients_required';
  end if;
  if (select count(*) from public.report_emails r
       where r.manual and r.created_at > now() - interval '1 hour') >= 3 then
    raise exception using errcode = 'P0001', message = 'too_many_requests';
  end if;
  insert into public.report_emails (period_start, manual, recipients, created_by)
  values (v_period, true, v_s.recipients, v_uid);
  return jsonb_build_object('period_start', v_period, 'recipients', to_jsonb(v_s.recipients));
end $$;
revoke all on function public.admin_send_report_now() from public, anon;
grant execute on function public.admin_send_report_now() to authenticated;

-- ---------------------------------------------------------------- hourly dispatch
create function app_private.dispatch_report_emails()
returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'mis_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'mis_dispatch_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/dispatch-report-emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function app_private.dispatch_report_emails() from public, anon, authenticated, service_role;

do $do$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net')
     or not exists (select 1 from pg_namespace where nspname = 'vault') then
    raise notice 'pg_cron, pg_net or vault not available: report email dispatch is not scheduled';
    return;
  end if;
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.schedule('mis-dispatch-report-emails', '41 * * * *',
                        'select app_private.dispatch_report_emails()');
end;
$do$;
