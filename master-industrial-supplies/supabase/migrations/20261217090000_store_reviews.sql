-- Store reviews: customers who received at least one order may leave one public review of the
-- shop (1-5 stars, a short comment, and the name/company/city they choose to show). Reviews are
-- hidden until an admin approves them.
-- Forward-only: no applied migration is modified.
--
-- Security model
--   * Nobody reads or writes public.store_reviews directly except active admins (RLS, read only).
--   * Visitors (anon or signed in) see approved reviews only, through list_store_reviews(), which
--     returns the public fields and never the customer id.
--   * A signed-in customer submits or edits their own review through submit_store_review(); it
--     requires a delivered order, validates input, and puts the review (back) into 'pending'.
--     my_store_review() tells the customer whether they may review and the state of their review.
--   * Admins approve or hide a review through moderate_store_review(), which re-checks the role.

create type public.review_status as enum ('pending', 'approved', 'hidden');

create table public.store_reviews (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid not null unique references auth.users (id) on delete cascade,
  rating        smallint not null check (rating between 1 and 5),
  comment       text not null check (char_length(comment) between 10 and 1000),
  display_name  text check (display_name is null or char_length(display_name) between 2 and 80),
  company       text check (company is null or char_length(company) between 2 and 120),
  city          text check (city is null or char_length(city) between 2 and 80),
  locale        text not null default 'en' check (locale in ('en', 'ar')),
  status        public.review_status not null default 'pending',
  submitted_at  timestamptz not null default now(),
  moderated_at  timestamptz,
  moderated_by  uuid,
  updated_at    timestamptz not null default now()
);
create index store_reviews_public_idx on public.store_reviews (status, submitted_at desc);
create trigger set_updated_at before update on public.store_reviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- grants and RLS
revoke all on public.store_reviews from anon, authenticated, service_role;
grant select on public.store_reviews to authenticated;   -- RLS: admins only

alter table public.store_reviews enable row level security;
create policy store_reviews_admin_read on public.store_reviews for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- public list (anyone)
-- Approved reviews, newest first, with the overall average and count of approved reviews.
create function public.list_store_reviews(p_limit integer default 6)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'count',   (select count(*) from public.store_reviews where status = 'approved'),
    'average', (select round(avg(rating)::numeric, 1) from public.store_reviews where status = 'approved'),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'rating', r.rating, 'comment', r.comment,
               'display_name', r.display_name, 'company', r.company, 'city', r.city,
               'locale', r.locale, 'submitted_at', r.submitted_at)
             order by r.submitted_at desc)
        from (select * from public.store_reviews
               where status = 'approved'
               order by submitted_at desc
               limit least(greatest(coalesce(p_limit, 6), 1), 24)) r), '[]'::jsonb));
$$;
revoke all on function public.list_store_reviews(integer) from public;
grant execute on function public.list_store_reviews(integer) to anon, authenticated;

-- ---------------------------------------------------------------- my review (customer)
-- {eligible, review: {...} | null, suggested: {name, company, city}}. "suggested" comes from the
-- customer's latest delivered order, to pre-fill the form; the customer decides what to show.
create function public.my_store_review()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_order  public.orders;
  v_review public.store_reviews;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  select * into v_order from public.orders o
   where o.customer_id = v_uid and o.status = 'delivered'
   order by o.placed_at desc limit 1;
  select * into v_review from public.store_reviews r where r.customer_id = v_uid;
  return jsonb_build_object(
    'eligible', v_order.id is not null,
    'review', case when v_review.id is null then null else jsonb_build_object(
      'rating', v_review.rating, 'comment', v_review.comment, 'display_name', v_review.display_name,
      'company', v_review.company, 'city', v_review.city, 'status', v_review.status,
      'submitted_at', v_review.submitted_at) end,
    'suggested', case when v_order.id is null then null else jsonb_build_object(
      'name', v_order.contact_name, 'company', v_order.company, 'city', v_order.delivery_city) end);
end $$;
revoke all on function public.my_store_review() from public, anon;
grant execute on function public.my_store_review() to authenticated;

-- ---------------------------------------------------------------- submit (customer)
-- p_review: {rating, comment, display_name?, company?, city?, locale?}. Creates the caller's
-- review or replaces it; either way it waits for an admin again ('pending').
create function public.submit_store_review(p_review jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_rating  integer;
  v_comment text;
  v_name    text;
  v_company text;
  v_city    text;
  v_locale  text;
  v_row     public.store_reviews;
  field     text;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if p_review is null or jsonb_typeof(p_review) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_review';
  end if;
  if not exists (select 1 from public.orders o where o.customer_id = v_uid and o.status = 'delivered') then
    raise exception using errcode = 'P0001', message = 'not_eligible';
  end if;

  foreach field in array array['comment','display_name','company','city','locale'] loop
    if p_review ? field and jsonb_typeof(p_review -> field) not in ('string', 'null') then
      raise exception using errcode = 'P0001', message = 'invalid_review', detail = field;
    end if;
  end loop;
  if jsonb_typeof(p_review -> 'rating') is distinct from 'number'
     or (p_review ->> 'rating') !~ '^[1-5]$' then
    raise exception using errcode = 'P0001', message = 'invalid_review', detail = 'rating';
  end if;
  v_rating  := (p_review ->> 'rating')::integer;
  v_comment := nullif(btrim(replace(coalesce(p_review ->> 'comment', ''), E'\r\n', E'\n'), E' \t\n'), '');
  v_name    := nullif(regexp_replace(btrim(coalesce(p_review ->> 'display_name', '')), '\s+', ' ', 'g'), '');
  v_company := nullif(regexp_replace(btrim(coalesce(p_review ->> 'company', '')), '\s+', ' ', 'g'), '');
  v_city    := nullif(regexp_replace(btrim(coalesce(p_review ->> 'city', '')), '\s+', ' ', 'g'), '');
  v_locale  := case when p_review ->> 'locale' = 'ar' then 'ar' else 'en' end;

  if v_comment is null or char_length(v_comment) not between 10 and 1000 then
    raise exception using errcode = 'P0001', message = 'invalid_review', detail = 'comment';
  end if;
  if v_name is not null and char_length(v_name) not between 2 and 80 then
    raise exception using errcode = 'P0001', message = 'invalid_review', detail = 'display_name';
  end if;
  if v_company is not null and char_length(v_company) not between 2 and 120 then
    raise exception using errcode = 'P0001', message = 'invalid_review', detail = 'company';
  end if;
  if v_city is not null and char_length(v_city) not between 2 and 80 then
    raise exception using errcode = 'P0001', message = 'invalid_review', detail = 'city';
  end if;

  insert into public.store_reviews as r (customer_id, rating, comment, display_name, company, city, locale)
  values (v_uid, v_rating, v_comment, v_name, v_company, v_city, v_locale)
  on conflict (customer_id) do update
     set rating = excluded.rating, comment = excluded.comment, display_name = excluded.display_name,
         company = excluded.company, city = excluded.city, locale = excluded.locale,
         status = 'pending', submitted_at = now(), moderated_at = null, moderated_by = null
  returning * into v_row;
  return jsonb_build_object('status', v_row.status, 'submitted_at', v_row.submitted_at);
end $$;
revoke all on function public.submit_store_review(jsonb) from public, anon;
grant execute on function public.submit_store_review(jsonb) to authenticated;

-- ---------------------------------------------------------------- moderate (admin)
-- Sets a review to approved, hidden or back to pending. Repeat calls change nothing.
create function public.moderate_store_review(p_review_id uuid, p_status public.review_status)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.store_reviews;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_status is null then
    raise exception using errcode = 'P0001', message = 'invalid_status';
  end if;
  select * into v_row from public.store_reviews r where r.id = p_review_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'review_not_found';
  end if;
  if v_row.status is distinct from p_status then
    update public.store_reviews
       set status = p_status, moderated_at = now(), moderated_by = v_uid
     where id = p_review_id
     returning * into v_row;
    return jsonb_build_object('status', v_row.status, 'changed', true);
  end if;
  return jsonb_build_object('status', v_row.status, 'changed', false);
end $$;
revoke all on function public.moderate_store_review(uuid, public.review_status) from public, anon;
grant execute on function public.moderate_store_review(uuid, public.review_status) to authenticated;
