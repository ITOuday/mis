-- Pre-launch sign-ups: before the shop opens, interested businesses leave their details and what
-- they need, so the team learns what customers want and can contact them at launch.
-- Forward-only: no applied migration is modified.
--
-- Security model
--   * Anyone (anon or signed in) may sign up, only through public.submit_prelaunch_signup():
--     input is validated, explicit consent is required, one sign-up per email address / phone
--     number, and sign-ups are rate limited overall. A spam trap lives in the form.
--   * Sign-ups hold personal details: only active `admin` staff can read them (RLS). Status,
--     staff note and deletion go through SECURITY DEFINER functions that re-check the role.
--   * A sign-up with an email also creates or updates the customer contact (source 'prelaunch')
--     without overwriting details the contact already has, and never re-subscribes a contact
--     who unsubscribed.
--   * One thank-you email per sign-up with an email address. The submit function only queues it
--     (email_status 'pending'); the public prelaunch-email Edge Function claims and sends it with
--     service_role (claim_prelaunch_email / complete_prelaunch_email). A claim needs the sign-up
--     id, which only the submitter receives, and works at most once per sign-up (5 attempts,
--     within 2 days), so the function cannot be used to send mail to anyone else.

-- ---------------------------------------------------------------- contacts: new source
alter table public.customer_contacts drop constraint customer_contacts_source_check;
alter table public.customer_contacts add constraint customer_contacts_source_check
  check (source in ('account', 'order', 'quote', 'prelaunch'));

-- ---------------------------------------------------------------- sign-ups
create table public.prelaunch_signups (
  id                  uuid primary key default gen_random_uuid(),
  contact_name        text not null check (char_length(contact_name) between 2 and 150),
  email               text check (email is null or (email = lower(email) and char_length(email) <= 254
                                  and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  phone               text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,25}$'),
  phone_digits        text generated always as (nullif(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), '')) stored,
  company             text check (company is null or char_length(company) between 1 and 150),
  city                text not null check (char_length(city) between 2 and 150),
  sector              text check (sector is null or sector in
                        ('oil_gas', 'construction', 'manufacturing', 'energy_utilities', 'water',
                         'food_agriculture', 'healthcare', 'maintenance_workshop', 'trading_resale',
                         'public_sector', 'other')),
  categories          text[] not null check (cardinality(categories) between 1 and 20),
  needs               text not null check (char_length(needs) between 5 and 2000),
  purchase_frequency  text check (purchase_frequency is null or purchase_frequency in
                        ('weekly', 'monthly', 'quarterly', 'yearly', 'one_off')),
  order_size          text check (order_size is null or order_size in
                        ('under_1k', '1k_5k', '5k_20k', 'over_20k')),
  current_channel     text check (current_channel is null or current_channel in
                        ('local_shops', 'distributors', 'direct_import', 'online', 'other')),
  contact_method      text check (contact_method is null or contact_method in ('phone', 'whatsapp', 'email')),
  wish                text check (wish is null or char_length(wish) between 1 and 2000),
  locale              text not null default 'en' check (locale in ('en', 'ar')),
  consent_at          timestamptz not null default now(),
  consent_version     text not null default 'prelaunch-v1',
  contact_id          uuid references public.customer_contacts (id) on delete set null,
  status              text not null default 'new' check (status in ('new', 'contacted', 'spam')),
  staff_note          text check (staff_note is null or char_length(staff_note) <= 2000),
  idempotency_key     uuid not null unique,
  email_status        text check (email_status is null or email_status in
                        ('pending', 'sending', 'sent', 'failed', 'skipped')),
  email_attempts      smallint not null default 0 check (email_attempts >= 0),
  email_last_attempt_at timestamptz,
  email_sent_at       timestamptz,
  email_provider_id   text,
  email_error         text check (email_error is null or char_length(email_error) <= 500),
  submitted_at        timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint prelaunch_signups_reachable check (email is not null or phone is not null),
  constraint prelaunch_signups_email_status check (email is not null or email_status is null)
);
create unique index prelaunch_signups_email_key on public.prelaunch_signups (email) where email is not null;
create index prelaunch_signups_phone_idx on public.prelaunch_signups (phone_digits) where phone_digits is not null;
create index prelaunch_signups_submitted_idx on public.prelaunch_signups (submitted_at desc);
create trigger set_updated_at before update on public.prelaunch_signups
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- grants and RLS
revoke all on public.prelaunch_signups from anon, authenticated, service_role;
grant select on public.prelaunch_signups to authenticated;   -- RLS: admins only
alter table public.prelaunch_signups enable row level security;
create policy prelaunch_signups_admin_read on public.prelaunch_signups for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- submit (anyone)
-- p_signup: {name, email?, phone? (one of the two), company?, city, sector?, categories: [slug],
--            needs, purchase_frequency?, order_size?, current_channel?, contact_method?, wish?,
--            locale?, consent: true}. Categories are active department slugs or 'other'.
-- Returns {id, created, email_queued}. A retry with the same key returns the same sign-up. An
-- email address or phone number that already signed up returns {created: false} and changes
-- nothing (no second email, no overwrite by someone else).
create function public.submit_prelaunch_signup(p_signup jsonb, p_idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name      text;
  v_email     text;
  v_phone     text;
  v_digits    text;
  v_company   text;
  v_city      text;
  v_sector    text;
  v_needs     text;
  v_freq      text;
  v_size      text;
  v_channel   text;
  v_method    text;
  v_wish      text;
  v_locale    text;
  v_cats      text[] := '{}';
  v_cat       jsonb;
  v_contact   uuid;
  v_opted_out boolean := false;
  v_row       public.prelaunch_signups;
  field       text;
begin
  if p_idempotency_key is null or p_signup is null or jsonb_typeof(p_signup) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  select * into v_row from public.prelaunch_signups s where s.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_row.id, 'created', false, 'email_queued', v_row.email_status is not null);
  end if;

  foreach field in array array['name','email','phone','company','city','sector','needs','purchase_frequency',
                               'order_size','current_channel','contact_method','wish','locale'] loop
    if p_signup ? field and jsonb_typeof(p_signup -> field) not in ('string', 'null') then
      raise exception using errcode = 'P0001', message = 'invalid_request', detail = field;
    end if;
  end loop;
  if coalesce(p_signup -> 'consent', 'null'::jsonb) <> 'true'::jsonb then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'consent';
  end if;

  v_name    := nullif(regexp_replace(btrim(coalesce(p_signup ->> 'name', '')), '\s+', ' ', 'g'), '');
  v_email   := lower(nullif(btrim(coalesce(p_signup ->> 'email', '')), ''));
  v_phone   := nullif(regexp_replace(btrim(coalesce(p_signup ->> 'phone', '')), '\s+', ' ', 'g'), '');
  v_company := nullif(regexp_replace(btrim(coalesce(p_signup ->> 'company', '')), '\s+', ' ', 'g'), '');
  v_city    := nullif(regexp_replace(btrim(coalesce(p_signup ->> 'city', '')), '\s+', ' ', 'g'), '');
  v_sector  := nullif(btrim(coalesce(p_signup ->> 'sector', '')), '');
  v_needs   := nullif(btrim(replace(coalesce(p_signup ->> 'needs', ''), E'\r\n', E'\n'), E' \t\n'), '');
  v_freq    := nullif(btrim(coalesce(p_signup ->> 'purchase_frequency', '')), '');
  v_size    := nullif(btrim(coalesce(p_signup ->> 'order_size', '')), '');
  v_channel := nullif(btrim(coalesce(p_signup ->> 'current_channel', '')), '');
  v_method  := nullif(btrim(coalesce(p_signup ->> 'contact_method', '')), '');
  v_wish    := nullif(btrim(replace(coalesce(p_signup ->> 'wish', ''), E'\r\n', E'\n'), E' \t\n'), '');
  v_locale  := case when p_signup ->> 'locale' = 'ar' then 'ar' else 'en' end;

  if v_name is null or char_length(v_name) not between 2 and 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'name';
  end if;
  if v_email is not null and (char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'email';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{6,25}$' then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'phone';
  end if;
  if v_email is null and v_phone is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'email';
  end if;
  if v_company is not null and char_length(v_company) > 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'company';
  end if;
  if v_city is null or char_length(v_city) not between 2 and 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'city';
  end if;
  if v_sector is not null and v_sector not in ('oil_gas', 'construction', 'manufacturing', 'energy_utilities',
     'water', 'food_agriculture', 'healthcare', 'maintenance_workshop', 'trading_resale', 'public_sector', 'other') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'sector';
  end if;
  if v_needs is null or char_length(v_needs) not between 5 and 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'needs';
  end if;
  if v_freq is not null and v_freq not in ('weekly', 'monthly', 'quarterly', 'yearly', 'one_off') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'purchase_frequency';
  end if;
  if v_size is not null and v_size not in ('under_1k', '1k_5k', '5k_20k', 'over_20k') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'order_size';
  end if;
  if v_channel is not null and v_channel not in ('local_shops', 'distributors', 'direct_import', 'online', 'other') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'current_channel';
  end if;
  if v_method is not null and v_method not in ('phone', 'whatsapp', 'email') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'contact_method';
  end if;
  if v_method = 'email' and v_email is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'email';
  end if;
  if v_method in ('phone', 'whatsapp') and v_phone is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'phone';
  end if;
  if v_wish is not null and char_length(v_wish) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'wish';
  end if;

  -- Categories: 1-20 distinct active department slugs, or 'other'.
  if jsonb_typeof(p_signup -> 'categories') is distinct from 'array'
     or jsonb_array_length(p_signup -> 'categories') not between 1 and 20 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'categories';
  end if;
  for v_cat in select value from jsonb_array_elements(p_signup -> 'categories') loop
    if jsonb_typeof(v_cat) <> 'string'
       or not ((v_cat #>> '{}') = 'other'
               or exists (select 1 from public.categories c
                           where c.slug = (v_cat #>> '{}') and c.kind = 'department' and c.is_active)) then
      raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'categories';
    end if;
    if not (v_cat #>> '{}') = any (v_cats) then
      v_cats := v_cats || (v_cat #>> '{}');
    end if;
  end loop;

  -- Already on the list (same email or same phone number): change nothing.
  v_digits := nullif(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), '');
  if exists (select 1 from public.prelaunch_signups s
              where (v_email is not null and s.email = v_email)
                 or (v_digits is not null and s.phone_digits = v_digits)) then
    return jsonb_build_object('created', false, 'email_queued', false);
  end if;

  -- Rate limits: 60 sign-ups overall per 10 minutes and 500 per 24 hours.
  if (select count(*) from public.prelaunch_signups s where s.submitted_at > now() - interval '10 minutes') >= 60
     or (select count(*) from public.prelaunch_signups s where s.submitted_at > now() - interval '24 hours') >= 500 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  -- The customer contact: fills only empty details (an existing customer's record is never
  -- overwritten by a public form) and keeps an earlier unsubscribe.
  if v_email is not null then
    v_contact := app_private.upsert_contact(
      null, v_email, v_name, v_phone, v_company, v_city,
      case when exists (select 1 from public.customer_contacts c where c.email = v_email) then null else v_locale end,
      'prelaunch', now(), false);
    select c.marketing_opt_out into v_opted_out from public.customer_contacts c where c.id = v_contact;
  end if;

  insert into public.prelaunch_signups (contact_name, email, phone, company, city, sector, categories, needs,
                                        purchase_frequency, order_size, current_channel, contact_method, wish,
                                        locale, contact_id, idempotency_key, email_status)
  values (v_name, v_email, v_phone, v_company, v_city, v_sector, v_cats, v_needs, v_freq, v_size, v_channel,
          v_method, v_wish, v_locale, v_contact, p_idempotency_key,
          case when v_email is null then null
               when v_contact is null or coalesce(v_opted_out, false) then 'skipped'
               else 'pending' end)
  on conflict do nothing
  returning * into v_row;
  if not found then   -- a concurrent retry with the same key (or the same email) won
    select * into v_row from public.prelaunch_signups s where s.idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('id', v_row.id, 'created', false, 'email_queued', v_row.email_status is not null);
    end if;
    return jsonb_build_object('created', false, 'email_queued', false);
  end if;
  return jsonb_build_object('id', v_row.id, 'created', true, 'email_queued', v_row.email_status = 'pending');
end $$;
revoke all on function public.submit_prelaunch_signup(jsonb, uuid) from public;
grant execute on function public.submit_prelaunch_signup(jsonb, uuid) to anon, authenticated;

-- ---------------------------------------------------------------- thank-you email (service_role)
-- Claims the thank-you email of one sign-up: pending or failed (≤ 5 attempts), or stuck in
-- "sending" for over 5 minutes; only within 2 days of the sign-up. Skips it if the contact has
-- unsubscribed since.
create function public.claim_prelaunch_email(p_signup_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_s     public.prelaunch_signups;
  v_token text;
  v_out   boolean;
begin
  select * into v_s from public.prelaunch_signups s where s.id = p_signup_id for update;
  if not found or v_s.email_status is null then
    return jsonb_build_object('state', 'not_found');
  end if;
  if v_s.email_status = 'sent' then
    return jsonb_build_object('state', 'already_sent');
  end if;
  if v_s.email_status = 'skipped' then
    return jsonb_build_object('state', 'skipped');
  end if;
  if v_s.email_status = 'sending' and v_s.email_last_attempt_at > now() - interval '5 minutes' then
    return jsonb_build_object('state', 'in_progress');
  end if;
  if v_s.email_attempts >= 5 or v_s.submitted_at < now() - interval '2 days' then
    return jsonb_build_object('state', 'gave_up');
  end if;
  select c.unsubscribe_token, c.marketing_opt_out into v_token, v_out
    from public.customer_contacts c where c.id = v_s.contact_id;
  if v_token is null or v_out then
    update public.prelaunch_signups set email_status = 'skipped' where id = v_s.id;
    return jsonb_build_object('state', 'skipped');
  end if;
  update public.prelaunch_signups
     set email_status = 'sending', email_attempts = email_attempts + 1, email_last_attempt_at = now()
   where id = v_s.id;
  return jsonb_build_object('state', 'claimed', 'email', jsonb_build_object(
    'signup_id', v_s.id, 'recipient', v_s.email, 'locale', v_s.locale, 'name', v_s.contact_name,
    'unsubscribe_token', v_token, 'attempt', v_s.email_attempts + 1));
end $$;
revoke all on function public.claim_prelaunch_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_prelaunch_email(uuid) to service_role;

create function public.complete_prelaunch_email(
  p_signup_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.prelaunch_signups
     set email_status = case when p_sent then 'sent' else 'failed' end,
         email_sent_at = case when p_sent then now() else email_sent_at end,
         email_provider_id = case when p_sent then left(p_provider_message_id, 200) else email_provider_id end,
         email_error = case when p_sent then null else left(coalesce(p_error, 'unknown error'), 500) end
   where id = p_signup_id and email_status = 'sending';
end $$;
revoke all on function public.complete_prelaunch_email(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.complete_prelaunch_email(uuid, boolean, text, text) to service_role;

-- ---------------------------------------------------------------- admin
-- Status (new / contacted / spam) and staff note.
create function public.admin_update_prelaunch_signup(p_signup_id uuid, p_status text, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_status is null or p_status not in ('new', 'contacted', 'spam') then
    raise exception using errcode = 'P0001', message = 'invalid_status';
  end if;
  if char_length(coalesce(v_note, '')) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_note';
  end if;
  update public.prelaunch_signups set status = p_status, staff_note = v_note where id = p_signup_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
end $$;
revoke all on function public.admin_update_prelaunch_signup(uuid, text, text) from public, anon;
grant execute on function public.admin_update_prelaunch_signup(uuid, text, text) to authenticated;

-- Deletes a sign-up (spam, or a person asking to be removed). The customer contact stays; record
-- an unsubscribe there if the person asked not to be contacted.
create function public.admin_delete_prelaunch_signup(p_signup_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  delete from public.prelaunch_signups where id = p_signup_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'not_found';
  end if;
end $$;
revoke all on function public.admin_delete_prelaunch_signup(uuid) from public, anon;
grant execute on function public.admin_delete_prelaunch_signup(uuid) to authenticated;
