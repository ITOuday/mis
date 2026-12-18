-- Customer contacts (a simple CRM) and the win-back ("we haven't seen you in a while") email.
-- Forward-only. Builds on the applied order, quote, review and survey migrations; changes none of
-- their functions.
--
-- Contacts
--   * public.customer_contacts: one row per person, keyed by lower-case email and linked to the
--     account when there is one. Filled automatically by triggers: confirmed accounts (auth.users),
--     orders and quote requests (name, phone, company, city, language); reviews and survey answers
--     only update the last activity. Order counts, money spent and dates are computed live from
--     the orders when an admin lists contacts, so they never go stale.
--   * Admins only: RLS read policy for admins, every other access through SECURITY DEFINER
--     functions that re-check the role (admin_list_contacts, admin_update_contact,
--     admin_unsubscribe_contact).
--
-- Marketing consent (opt-out model chosen by the owner)
--   * marketing_opt_out on the contact. Order, quote and account emails are transactional and are
--     not affected. Set by: the sign-up checkbox (metadata marketing_opt_in = false), the account
--     page and checkout checkbox (set_my_marketing_preference), the one-click unsubscribe link in
--     every marketing email (unsubscribe_marketing, token based, no sign-in) and an admin
--     recording a request (admin_unsubscribe_contact). Admins cannot re-subscribe anyone.
--
-- Win-back email
--   * Rules: the contact has an account, at least one delivered order, no order in the last
--     winback_after (90 days) and no open (placed/shipped) order; not unsubscribed; not staff;
--     no win-back email in the last winback_repeat (6 months). At most daily_cap new emails per
--     24 hours, queued only 09:00-17:59 Libya time and never on Friday.
--   * Off by default (app_private.marketing_settings.winback_enabled = false); admins switch it
--     with admin_set_winback_enabled. Switching off skips every unsent win-back email.
--   * public.marketing_emails is the outbox. pg_cron calls app_private.dispatch_marketing_emails()
--     hourly, which POSTs to the dispatch-marketing-emails Edge Function (same Vault secrets and
--     x-dispatch-secret as the order dispatcher). The function queues (queue_winback_emails),
--     claims (claim_marketing_email re-checks every rule at send time), sends with Resend and
--     completes. Only service_role can queue, claim or complete.

-- ---------------------------------------------------------------- settings
create table app_private.marketing_settings (
  id               boolean primary key default true check (id),
  winback_enabled  boolean not null default false,
  winback_after    interval not null default interval '90 days' check (winback_after >= interval '30 days'),
  winback_repeat   interval not null default interval '6 months' check (winback_repeat >= interval '30 days'),
  daily_cap        integer not null default 50 check (daily_cap between 1 and 500),
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);
insert into app_private.marketing_settings default values;
revoke all on app_private.marketing_settings from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- contacts
create table public.customer_contacts (
  id                       uuid primary key default gen_random_uuid(),
  email                    text not null unique check (email = lower(email) and char_length(email) <= 254
                                                       and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  customer_id              uuid unique references auth.users (id) on delete set null,
  name                     text check (name is null or char_length(name) between 1 and 150),
  phone                    text check (phone is null or char_length(phone) between 1 and 40),
  company                  text check (company is null or char_length(company) between 1 and 150),
  city                     text check (city is null or char_length(city) between 1 and 150),
  locale                   text not null default 'en' check (locale in ('en', 'ar')),
  -- How the contact first reached us.
  source                   text not null check (source in ('account', 'order', 'quote')),
  tags                     text[] not null default '{}'
                           check (cardinality(tags) <= 20 and char_length(array_to_string(tags, ',')) <= 800),
  notes                    text check (notes is null or char_length(notes) <= 4000),
  marketing_opt_out        boolean not null default false,
  marketing_opt_out_at     timestamptz,
  marketing_opt_out_source text check (marketing_opt_out_source is null or marketing_opt_out_source in
                                        ('signup', 'account', 'checkout', 'unsubscribe_link', 'admin')),
  unsubscribe_token        text not null unique
                           default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
                           check (unsubscribe_token ~ '^[0-9a-f]{64}$'),
  first_seen_at            timestamptz not null default now(),
  last_activity_at         timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint customer_contacts_opt_out_consistent check (
    marketing_opt_out = (marketing_opt_out_at is not null)
    and (marketing_opt_out_at is null) = (marketing_opt_out_source is null))
);
create index customer_contacts_last_activity_idx on public.customer_contacts (last_activity_at desc);

-- ---------------------------------------------------------------- marketing outbox
create table public.marketing_emails (
  id                  uuid primary key default gen_random_uuid(),
  contact_id          uuid not null references public.customer_contacts (id) on delete cascade,
  campaign            text not null check (campaign in ('winback')),
  recipient           text not null,
  status              text not null default 'pending'
                      check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  skip_reason         text check (skip_reason is null or skip_reason in
                                  ('campaign_off', 'unsubscribed', 'open_order', 'ordered_recently',
                                   'not_eligible')),
  attempts            smallint not null default 0 check (attempts >= 0),
  last_attempt_at     timestamptz,
  sent_at             timestamptz,
  provider_message_id text,
  last_error          text,
  created_at          timestamptz not null default now(),
  constraint marketing_emails_skip_consistent check ((status = 'skipped') = (skip_reason is not null))
);
create index marketing_emails_contact_idx on public.marketing_emails (contact_id, created_at desc);
create index marketing_emails_due_idx on public.marketing_emails (created_at) where status in ('pending', 'sending', 'failed');

-- ---------------------------------------------------------------- grants and RLS
revoke all on public.customer_contacts, public.marketing_emails from anon, authenticated, service_role;
grant select on public.customer_contacts, public.marketing_emails to authenticated;   -- RLS: admins only
grant select on public.marketing_emails to service_role;
alter table public.customer_contacts enable row level security;
alter table public.marketing_emails  enable row level security;
create policy customer_contacts_admin_read on public.customer_contacts for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));
create policy marketing_emails_admin_read on public.marketing_emails for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- contact upkeep (internal)
-- Creates or updates the contact for an account (p_customer_id) or a guest email. With
-- p_overwrite (orders, quote requests) the newest non-empty details win; without it (account
-- metadata) only empty fields are filled. A given language always wins. p_at (null = no activity)
-- moves first_seen_at / last_activity_at. Returns the contact id, or null when there is no usable
-- email or the email already belongs to another account's contact.
create function app_private.upsert_contact(
  p_customer_id uuid, p_email text, p_name text, p_phone text, p_company text, p_city text,
  p_locale text, p_source text, p_at timestamptz, p_overwrite boolean)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id      uuid;
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_account text;
  v_name    text := nullif(left(btrim(coalesce(p_name, '')), 150), '');
  v_phone   text := nullif(left(btrim(coalesce(p_phone, '')), 40), '');
  v_company text := nullif(left(btrim(coalesce(p_company, '')), 150), '');
  v_city    text := nullif(left(btrim(coalesce(p_city, '')), 150), '');
  v_locale  text := case when p_locale in ('en', 'ar') then p_locale end;
begin
  if p_customer_id is not null then
    select c.id into v_id from public.customer_contacts c where c.customer_id = p_customer_id for update;
    if v_id is null then
      -- An account contact uses the account email (where order emails go).
      select lower(u.email) into v_account from auth.users u where u.id = p_customer_id;
      v_email := coalesce(nullif(v_account, ''), v_email);
      select c.id into v_id from public.customer_contacts c
       where c.email = v_email and c.customer_id is null for update;
      if v_id is not null then
        update public.customer_contacts set customer_id = p_customer_id where id = v_id;
      end if;
    end if;
  else
    select c.id into v_id from public.customer_contacts c where c.email = v_email for update;
  end if;

  if v_id is null then
    if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      return null;
    end if;
    insert into public.customer_contacts
      (email, customer_id, name, phone, company, city, locale, source, first_seen_at, last_activity_at)
    values (v_email, p_customer_id, v_name, v_phone, v_company, v_city, coalesce(v_locale, 'en'), p_source,
            coalesce(p_at, now()), coalesce(p_at, now()))
    on conflict do nothing
    returning id into v_id;
    return v_id;
  end if;

  update public.customer_contacts c set
    name    = case when p_overwrite then coalesce(v_name, c.name) else coalesce(c.name, v_name) end,
    phone   = case when p_overwrite then coalesce(v_phone, c.phone) else coalesce(c.phone, v_phone) end,
    company = case when p_overwrite then coalesce(v_company, c.company) else coalesce(c.company, v_company) end,
    city    = case when p_overwrite then coalesce(v_city, c.city) else coalesce(c.city, v_city) end,
    locale  = coalesce(v_locale, c.locale),
    first_seen_at    = least(c.first_seen_at, coalesce(p_at, c.first_seen_at)),
    last_activity_at = greatest(c.last_activity_at, coalesce(p_at, c.last_activity_at)),
    updated_at = now()
   where c.id = v_id;
  return v_id;
end $$;
revoke all on function app_private.upsert_contact(uuid, text, text, text, text, text, text, text, timestamptz, boolean)
  from public, anon, authenticated, service_role;

-- Account changes. SECURITY DEFINER because Supabase Auth (supabase_auth_admin) writes auth.users.
-- Only confirmed accounts become contacts. Never blocks sign-up or sign-in: errors become warnings.
create function app_private.contact_from_auth_user()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta    jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_existed boolean;
  v_id      uuid;
begin
  if new.email_confirmed_at is null or coalesce(new.email, '') = '' then
    return new;
  end if;
  begin
    v_existed := exists (select 1 from public.customer_contacts c where c.customer_id = new.id);
    v_id := app_private.upsert_contact(
      new.id, new.email, v_meta ->> 'full_name', null, v_meta ->> 'company', null,
      v_meta ->> 'preferred_lang', 'account', case when v_existed then null else coalesce(new.created_at, now()) end,
      false);
    if v_id is null then
      return new;
    end if;
    if not v_existed and v_meta ->> 'marketing_opt_in' = 'false' then
      update public.customer_contacts
         set marketing_opt_out = true, marketing_opt_out_at = now(), marketing_opt_out_source = 'signup'
       where id = v_id and not marketing_opt_out;
    end if;
    -- The account email changed: follow it unless another contact already uses that email.
    if v_existed and lower(new.email) is distinct from (select c.email from public.customer_contacts c where c.id = v_id)
       and not exists (select 1 from public.customer_contacts c where c.email = lower(new.email)) then
      update public.customer_contacts set email = lower(new.email), updated_at = now() where id = v_id;
    end if;
  exception when others then
    raise warning 'customer contact not updated for an account: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function app_private.contact_from_auth_user() from public, anon, authenticated, service_role;
create trigger customer_contact_sync
  after insert or update of email, email_confirmed_at, raw_user_meta_data on auth.users
  for each row execute function app_private.contact_from_auth_user();

create function app_private.contact_from_order()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform app_private.upsert_contact(new.customer_id, new.contact_email, new.contact_name, new.contact_phone,
                                     new.company, new.delivery_city, new.locale, 'order', new.placed_at, true);
  return new;
end $$;
revoke all on function app_private.contact_from_order() from public, anon, authenticated, service_role;
create trigger customer_contact_sync after insert on public.orders
  for each row execute function app_private.contact_from_order();

create function app_private.contact_from_quote()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform app_private.upsert_contact(new.customer_id, new.email, new.contact_name, new.phone,
                                     new.company, new.city, new.locale, 'quote', new.submitted_at, true);
  return new;
end $$;
revoke all on function app_private.contact_from_quote() from public, anon, authenticated, service_role;
create trigger customer_contact_sync after insert on public.quote_requests
  for each row execute function app_private.contact_from_quote();

-- Reviews and survey answers only count as activity.
create function app_private.contact_activity()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.customer_contacts c
     set last_activity_at = greatest(c.last_activity_at, coalesce(new.submitted_at, now()))
   where c.customer_id = new.customer_id;
  return new;
end $$;
revoke all on function app_private.contact_activity() from public, anon, authenticated, service_role;
create trigger customer_contact_activity after insert or update of submitted_at on public.store_reviews
  for each row execute function app_private.contact_activity();
create trigger customer_contact_activity after update of submitted_at on public.order_surveys
  for each row when (new.submitted_at is not null)
  execute function app_private.contact_activity();

-- ---------------------------------------------------------------- win-back rules (internal)
-- Contacts that would receive the win-back email at p_now (ignoring the on/off switch, the daily
-- cap and the sending hours).
create function app_private.winback_candidates(p_now timestamptz)
returns table (contact_id uuid)
language sql stable security invoker set search_path = '' as $$
  select c.id
    from public.customer_contacts c
   cross join app_private.marketing_settings s
   where c.customer_id is not null
     and not c.marketing_opt_out
     and exists (select 1 from public.orders o where o.customer_id = c.customer_id and o.status = 'delivered')
     and not exists (select 1 from public.orders o where o.customer_id = c.customer_id
                      and (o.status in ('placed', 'shipped') or o.placed_at > p_now - s.winback_after))
     and not exists (select 1 from public.marketing_emails m
                      where m.contact_id = c.id and m.campaign = 'winback' and m.status <> 'skipped'
                        and m.created_at > p_now - s.winback_repeat)
     and not exists (select 1 from public.staff_members st where st.user_id = c.customer_id and st.is_active);
$$;
revoke all on function app_private.winback_candidates(timestamptz) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- sending (service_role only)
-- Queues win-back emails for eligible contacts. Does nothing while the campaign is off, outside
-- 09:00-17:59 Libya time, on Fridays, or once daily_cap emails were queued in the last 24 hours.
create function public.queue_winback_emails(p_limit integer default 50, p_now timestamptz default now())
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_s     app_private.marketing_settings;
  v_local timestamp := p_now at time zone 'Africa/Tripoli';
  v_room  integer;
  v_count integer;
begin
  select * into v_s from app_private.marketing_settings where id;
  if not found or not v_s.winback_enabled then
    return 0;
  end if;
  if extract(isodow from v_local) = 5 or extract(hour from v_local) not between 9 and 17 then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtext('mis-winback-queue'));
  select greatest(v_s.daily_cap - count(*)::integer, 0) into v_room
    from public.marketing_emails m
   where m.campaign = 'winback' and m.status <> 'skipped' and m.created_at > p_now - interval '24 hours';
  insert into public.marketing_emails (contact_id, campaign, recipient, created_at)
  select c.id, 'winback', c.email, p_now
    from app_private.winback_candidates(p_now) w
    join public.customer_contacts c on c.id = w.contact_id
   order by c.last_activity_at, c.id
   limit least(greatest(coalesce(p_limit, 50), 0), v_room);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.queue_winback_emails(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.queue_winback_emails(integer, timestamptz) to service_role;

create function public.claim_due_marketing_emails(p_limit integer default 25)
returns table (email_id uuid)
language sql stable security invoker set search_path = '' as $$
  select m.id from public.marketing_emails m
   where m.attempts < 5
     and (m.status in ('pending', 'failed')
          or (m.status = 'sending' and m.last_attempt_at < now() - interval '5 minutes'))
   order by m.created_at
   limit least(greatest(coalesce(p_limit, 25), 1), 100);
$$;
revoke all on function public.claim_due_marketing_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_due_marketing_emails(integer) to service_role;

-- Claims one email for sending after re-checking every rule; a job that no longer qualifies is
-- marked skipped and never sent. The payload carries the contact's current email and language.
create function public.claim_marketing_email(p_email_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row    public.marketing_emails;
  v_c      public.customer_contacts;
  v_s      app_private.marketing_settings;
  v_reason text;
begin
  select * into v_row from public.marketing_emails m where m.id = p_email_id for update;
  if not found then
    return jsonb_build_object('state', 'not_found');
  elsif v_row.status = 'sent' then
    return jsonb_build_object('state', 'already_sent');
  elsif v_row.status = 'skipped' then
    return jsonb_build_object('state', 'skipped');
  elsif v_row.status = 'sending' and v_row.last_attempt_at >= now() - interval '5 minutes' then
    return jsonb_build_object('state', 'in_progress');
  elsif v_row.attempts >= 5 then
    return jsonb_build_object('state', 'gave_up');
  end if;

  select * into v_s from app_private.marketing_settings where id;
  select * into v_c from public.customer_contacts c where c.id = v_row.contact_id for update;
  v_reason := case
    when not coalesce(v_s.winback_enabled, false) then 'campaign_off'
    when v_c.marketing_opt_out then 'unsubscribed'
    when v_c.customer_id is null then 'not_eligible'
    when exists (select 1 from public.orders o where o.customer_id = v_c.customer_id
                  and o.status in ('placed', 'shipped')) then 'open_order'
    when exists (select 1 from public.orders o where o.customer_id = v_c.customer_id
                  and o.placed_at > now() - v_s.winback_after) then 'ordered_recently'
    when exists (select 1 from public.staff_members st where st.user_id = v_c.customer_id and st.is_active)
      then 'not_eligible'
    when exists (select 1 from public.marketing_emails m
                  where m.contact_id = v_c.id and m.id <> v_row.id and m.campaign = v_row.campaign
                    and m.status in ('sent', 'sending') and m.created_at > now() - v_s.winback_repeat)
      then 'not_eligible'
  end;
  if v_reason is not null then
    update public.marketing_emails set status = 'skipped', skip_reason = v_reason where id = v_row.id;
    return jsonb_build_object('state', 'skipped', 'reason', v_reason);
  end if;

  update public.marketing_emails
     set status = 'sending', attempts = attempts + 1, last_attempt_at = now(), recipient = v_c.email
   where id = v_row.id
  returning * into v_row;
  return jsonb_build_object(
    'state', 'claimed',
    'email', jsonb_build_object(
      'email_id', v_row.id, 'campaign', v_row.campaign, 'recipient', v_c.email,
      'locale', v_c.locale, 'name', v_c.name, 'unsubscribe_token', v_c.unsubscribe_token,
      'attempt', v_row.attempts));
end $$;
revoke all on function public.claim_marketing_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_marketing_email(uuid) to service_role;

create function public.complete_marketing_email(
  p_email_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.marketing_emails m
     set status = case when p_sent then 'sent' else 'failed' end,
         sent_at = case when p_sent then now() end,
         provider_message_id = case when p_sent then left(p_provider_message_id, 200) else m.provider_message_id end,
         last_error = case when p_sent then null else left(coalesce(p_error, 'unknown error'), 500) end
   where m.id = p_email_id and m.status = 'sending';
end $$;
revoke all on function public.complete_marketing_email(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.complete_marketing_email(uuid, boolean, text, text) to service_role;

-- ---------------------------------------------------------------- unsubscribe (anyone with the link)
create function app_private.mask_email(p_email text)
returns text
language sql immutable security invoker set search_path = '' as $$
  select left(p_email, 1) || '***@' || split_part(p_email, '@', 2);
$$;
revoke all on function app_private.mask_email(text) from public, anon, authenticated, service_role;

-- One click from the email: no sign-in, the unguessable token is the proof. Repeat calls are safe.
create function public.unsubscribe_marketing(p_token text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.customer_contacts;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'not_found');
  end if;
  select * into v_c from public.customer_contacts c where c.unsubscribe_token = p_token for update;
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  if not v_c.marketing_opt_out then
    update public.customer_contacts
       set marketing_opt_out = true, marketing_opt_out_at = now(),
           marketing_opt_out_source = 'unsubscribe_link', updated_at = now()
     where id = v_c.id;
    update public.marketing_emails set status = 'skipped', skip_reason = 'unsubscribed'
     where contact_id = v_c.id and status in ('pending', 'failed');
    return jsonb_build_object('state', 'unsubscribed', 'email', app_private.mask_email(v_c.email), 'locale', v_c.locale);
  end if;
  return jsonb_build_object('state', 'already_unsubscribed', 'email', app_private.mask_email(v_c.email),
                            'locale', v_c.locale);
end $$;
revoke all on function public.unsubscribe_marketing(text) from public;
grant execute on function public.unsubscribe_marketing(text) to anon, authenticated, service_role;

-- "Undo" on the unsubscribe page (same token).
create function public.resubscribe_marketing(p_token text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'not_found');
  end if;
  update public.customer_contacts
     set marketing_opt_out = false, marketing_opt_out_at = null, marketing_opt_out_source = null, updated_at = now()
   where unsubscribe_token = p_token;
  if not found then
    return jsonb_build_object('state', 'not_found');
  end if;
  return jsonb_build_object('state', 'subscribed');
end $$;
revoke all on function public.resubscribe_marketing(text) from public;
grant execute on function public.resubscribe_marketing(text) to anon, authenticated;

-- ---------------------------------------------------------------- the customer's own preference
create function public.my_marketing_preference()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_out  boolean;
  v_meta jsonb;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  select c.marketing_opt_out into v_out from public.customer_contacts c where c.customer_id = v_uid;
  if v_out is null then
    select coalesce(u.raw_user_meta_data, '{}') into v_meta from auth.users u where u.id = v_uid;
    v_out := coalesce(v_meta ->> 'marketing_opt_in', '') = 'false';
  end if;
  return jsonb_build_object('subscribed', not v_out);
end $$;
revoke all on function public.my_marketing_preference() from public, anon;
grant execute on function public.my_marketing_preference() to authenticated;

create function public.set_my_marketing_preference(p_subscribed boolean, p_source text default 'account')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_user record;
  v_id   uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if p_subscribed is null or p_source is null or p_source not in ('account', 'checkout') then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  select u.email, u.raw_user_meta_data as meta into v_user
    from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;
  if not found then
    raise exception using errcode = '42501', message = 'email_not_verified';
  end if;
  v_id := app_private.upsert_contact(v_uid, v_user.email, v_user.meta ->> 'full_name', null,
                                     v_user.meta ->> 'company', null, v_user.meta ->> 'preferred_lang',
                                     'account', now(), false);
  if v_id is null then
    raise exception using errcode = 'P0001', message = 'contact_unavailable';
  end if;
  if p_subscribed then
    update public.customer_contacts
       set marketing_opt_out = false, marketing_opt_out_at = null, marketing_opt_out_source = null, updated_at = now()
     where id = v_id and marketing_opt_out;
  else
    update public.customer_contacts
       set marketing_opt_out = true, marketing_opt_out_at = now(), marketing_opt_out_source = p_source,
           updated_at = now()
     where id = v_id and not marketing_opt_out;
    update public.marketing_emails set status = 'skipped', skip_reason = 'unsubscribed'
     where contact_id = v_id and status in ('pending', 'failed');
  end if;
  return jsonb_build_object('subscribed', p_subscribed);
end $$;
revoke all on function public.set_my_marketing_preference(boolean, text) from public, anon;
grant execute on function public.set_my_marketing_preference(boolean, text) to authenticated;

-- ---------------------------------------------------------------- admin
-- One page of contacts with live order figures. p_filter: all | customers (at least one
-- non-cancelled order) | quote_only (quote requests, no order) | accounts_only (account, no order,
-- no quote) | winback_ready (would receive the win-back email now) | unsubscribed.
-- p_search matches email, name, phone, company, city and tags. p_limit up to 5000 (CSV export).
create function public.admin_list_contacts(
  p_search text default null, p_filter text default 'all', p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q      text := nullif(btrim(coalesce(p_search, '')), '');
  v_filter text := coalesce(p_filter, 'all');
  v_limit  integer := least(greatest(coalesce(p_limit, 50), 1), 5000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if v_filter not in ('all', 'customers', 'quote_only', 'accounts_only', 'winback_ready', 'unsubscribed') then
    raise exception using errcode = 'P0001', message = 'invalid_filter';
  end if;
  if char_length(coalesce(v_q, '')) > 100 then
    raise exception using errcode = 'P0001', message = 'invalid_search';
  end if;
  v_q := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with ready as (
    select w.contact_id from app_private.winback_candidates(now()) w
  ), stats as (
    select c.*,
           coalesce(o.orders_count, 0) as orders_count,
           coalesce(o.delivered_count, 0) as delivered_count,
           coalesce(o.open_count, 0) as open_count,
           coalesce(o.total_spent, 0) as total_spent,
           o.first_order_at, o.last_order_at,
           coalesce(q.quotes_count, 0) as quotes_count, q.last_quote_at,
           r.rating as review_rating,
           sv.survey_rating,
           mw.last_winback_at,
           (rd.contact_id is not null) as winback_ready
      from public.customer_contacts c
      left join lateral (
        select count(*) filter (where o.status <> 'cancelled') as orders_count,
               count(*) filter (where o.status = 'delivered') as delivered_count,
               count(*) filter (where o.status in ('placed', 'shipped')) as open_count,
               sum(o.amount_collected_lyd) filter (where o.payment_status = 'paid') as total_spent,
               min(o.placed_at) filter (where o.status <> 'cancelled') as first_order_at,
               max(o.placed_at) filter (where o.status <> 'cancelled') as last_order_at
          from public.orders o where o.customer_id = c.customer_id) o on true
      left join lateral (
        select count(*) as quotes_count, max(qr.submitted_at) as last_quote_at
          from public.quote_requests qr
         where (c.customer_id is not null and qr.customer_id = c.customer_id)
            or (qr.customer_id is null and lower(qr.email) = c.email)) q on true
      left join public.store_reviews r on c.customer_id is not null and r.customer_id = c.customer_id
      left join lateral (
        select round(avg(s.rating), 1) as survey_rating
          from public.order_surveys s where s.customer_id = c.customer_id and s.rating is not null) sv on true
      left join lateral (
        select max(m.sent_at) as last_winback_at
          from public.marketing_emails m where m.contact_id = c.id and m.status = 'sent') mw on true
      left join ready rd on rd.contact_id = c.id
  ), filtered as (
    select * from stats s
     where (v_filter = 'all'
            or (v_filter = 'customers' and s.orders_count > 0)
            or (v_filter = 'quote_only' and s.orders_count = 0 and s.quotes_count > 0)
            or (v_filter = 'accounts_only' and s.customer_id is not null and s.orders_count = 0 and s.quotes_count = 0)
            or (v_filter = 'winback_ready' and s.winback_ready)
            or (v_filter = 'unsubscribed' and s.marketing_opt_out))
       and (v_q = '%%'
            or s.email ilike v_q or s.name ilike v_q or s.phone ilike v_q or s.company ilike v_q
            or s.city ilike v_q or array_to_string(s.tags, ' ') ilike v_q)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.id, 'email', f.email, 'has_account', f.customer_id is not null,
               'name', f.name, 'phone', f.phone, 'company', f.company, 'city', f.city,
               'locale', f.locale, 'source', f.source, 'tags', to_jsonb(f.tags), 'notes', f.notes,
               'subscribed', not f.marketing_opt_out, 'unsubscribed_at', f.marketing_opt_out_at,
               'unsubscribed_via', f.marketing_opt_out_source,
               'first_seen_at', f.first_seen_at, 'last_activity_at', f.last_activity_at,
               'orders_count', f.orders_count, 'delivered_count', f.delivered_count,
               'open_orders', f.open_count, 'total_spent_lyd', f.total_spent,
               'first_order_at', f.first_order_at, 'last_order_at', f.last_order_at,
               'quotes_count', f.quotes_count, 'last_quote_at', f.last_quote_at,
               'review_rating', f.review_rating, 'survey_rating', f.survey_rating,
               'last_winback_at', f.last_winback_at, 'winback_ready', f.winback_ready)
             order by f.last_activity_at desc, f.id)
        from (select * from filtered order by last_activity_at desc, id limit v_limit offset v_offset) f),
      '[]'::jsonb))
    into v_result;
  return v_result;
end $$;
revoke all on function public.admin_list_contacts(text, text, integer, integer) from public, anon;
grant execute on function public.admin_list_contacts(text, text, integer, integer) to authenticated;

-- Staff notes and tags (tags are trimmed, lower-cased, de-duplicated; up to 20 of 1-40 characters).
create function public.admin_update_contact(p_contact_id uuid, p_notes text, p_tags text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_tags  text[];
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if char_length(coalesce(v_notes, '')) > 4000 then
    raise exception using errcode = 'P0001', message = 'invalid_contact', detail = 'notes';
  end if;
  select coalesce(array_agg(t order by t), '{}') into v_tags
    from (select distinct lower(btrim(x)) as t from unnest(coalesce(p_tags, '{}')) x
           where btrim(coalesce(x, '')) <> '') s;
  if cardinality(v_tags) > 20 or exists (select 1 from unnest(v_tags) t where char_length(t) > 40) then
    raise exception using errcode = 'P0001', message = 'invalid_contact', detail = 'tags';
  end if;
  update public.customer_contacts set notes = v_notes, tags = v_tags, updated_at = now()
   where id = p_contact_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'contact_not_found';
  end if;
  return jsonb_build_object('notes', v_notes, 'tags', to_jsonb(v_tags));
end $$;
revoke all on function public.admin_update_contact(uuid, text, text[]) from public, anon;
grant execute on function public.admin_update_contact(uuid, text, text[]) to authenticated;

-- Records an unsubscribe request received another way (phone, email). Admins cannot re-subscribe.
create function public.admin_unsubscribe_contact(p_contact_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if not exists (select 1 from public.customer_contacts c where c.id = p_contact_id) then
    raise exception using errcode = 'P0001', message = 'contact_not_found';
  end if;
  update public.customer_contacts
     set marketing_opt_out = true, marketing_opt_out_at = now(), marketing_opt_out_source = 'admin', updated_at = now()
   where id = p_contact_id and not marketing_opt_out;
  update public.marketing_emails set status = 'skipped', skip_reason = 'unsubscribed'
   where contact_id = p_contact_id and status in ('pending', 'failed');
  return jsonb_build_object('subscribed', false);
end $$;
revoke all on function public.admin_unsubscribe_contact(uuid) from public, anon;
grant execute on function public.admin_unsubscribe_contact(uuid) to authenticated;

create function public.admin_winback_overview()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_s app_private.marketing_settings;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select * into v_s from app_private.marketing_settings where id;
  return jsonb_build_object(
    'enabled', v_s.winback_enabled,
    'after_days', extract(day from v_s.winback_after)::integer,
    'repeat_months', (extract(year from v_s.winback_repeat) * 12 + extract(month from v_s.winback_repeat))::integer,
    'daily_cap', v_s.daily_cap,
    'updated_at', v_s.updated_at,
    'ready_now', (select count(*) from app_private.winback_candidates(now())),
    'sent_30_days', (select count(*) from public.marketing_emails m
                      where m.campaign = 'winback' and m.status = 'sent' and m.sent_at > now() - interval '30 days'),
    'sent_total', (select count(*) from public.marketing_emails m where m.campaign = 'winback' and m.status = 'sent'),
    'waiting', (select count(*) from public.marketing_emails m
                 where m.campaign = 'winback' and m.status in ('pending', 'sending', 'failed') and m.attempts < 5),
    'unsubscribed', (select count(*) from public.customer_contacts c where c.marketing_opt_out),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'contact_id', x.contact_id, 'email', x.recipient, 'name', x.name, 'status', x.status,
               'skip_reason', x.skip_reason, 'created_at', x.created_at, 'sent_at', x.sent_at,
               'attempts', x.attempts, 'last_error', x.last_error) order by x.created_at desc)
        from (select m.*, c.name from public.marketing_emails m
                join public.customer_contacts c on c.id = m.contact_id
               where m.campaign = 'winback' order by m.created_at desc limit 100) x), '[]'::jsonb));
end $$;
revoke all on function public.admin_winback_overview() from public, anon;
grant execute on function public.admin_winback_overview() to authenticated;

create function public.admin_set_winback_enabled(p_enabled boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_changed boolean;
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
  update app_private.marketing_settings
     set winback_enabled = p_enabled, updated_at = now(), updated_by = v_uid
   where id and winback_enabled is distinct from p_enabled;
  v_changed := found;
  if not p_enabled then
    update public.marketing_emails set status = 'skipped', skip_reason = 'campaign_off'
     where campaign = 'winback' and status in ('pending', 'failed');
  end if;
  return jsonb_build_object('enabled', p_enabled, 'changed', v_changed);
end $$;
revoke all on function public.admin_set_winback_enabled(boolean) from public, anon;
grant execute on function public.admin_set_winback_enabled(boolean) to authenticated;

-- ---------------------------------------------------------------- backfill existing data
do $$
declare
  r record;
begin
  for r in select u.id, u.email, u.created_at, coalesce(u.raw_user_meta_data, '{}') as meta
             from auth.users u
            where u.email_confirmed_at is not null and coalesce(u.email, '') <> ''
            order by u.created_at loop
    if app_private.upsert_contact(r.id, r.email, r.meta ->> 'full_name', null, r.meta ->> 'company', null,
                                  r.meta ->> 'preferred_lang', 'account', r.created_at, false) is not null
       and r.meta ->> 'marketing_opt_in' = 'false' then
      update public.customer_contacts
         set marketing_opt_out = true, marketing_opt_out_at = now(), marketing_opt_out_source = 'signup'
       where customer_id = r.id and not marketing_opt_out;
    end if;
  end loop;
  for r in select * from public.orders order by placed_at loop
    perform app_private.upsert_contact(r.customer_id, r.contact_email, r.contact_name, r.contact_phone,
                                       r.company, r.delivery_city, r.locale, 'order', r.placed_at, true);
  end loop;
  for r in select * from public.quote_requests order by submitted_at loop
    perform app_private.upsert_contact(r.customer_id, r.email, r.contact_name, r.phone,
                                       r.company, r.city, r.locale, 'quote', r.submitted_at, true);
  end loop;
  update public.customer_contacts c set last_activity_at = a.at
    from (select customer_id, max(submitted_at) as at from (
            select customer_id, submitted_at from public.store_reviews
            union all
            select customer_id, submitted_at from public.order_surveys where submitted_at is not null) x
           group by customer_id) a
   where c.customer_id = a.customer_id and a.at > c.last_activity_at;
end $$;

-- ---------------------------------------------------------------- hourly dispatch
-- Same Vault secrets as app_private.dispatch_order_emails(); does nothing until both exist.
create function app_private.dispatch_marketing_emails()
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
    url := rtrim(v_url, '/') || '/dispatch-marketing-emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret),
    body := jsonb_build_object('limit', 25),
    timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function app_private.dispatch_marketing_emails() from public, anon, authenticated, service_role;

do $do$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net')
     or not exists (select 1 from pg_namespace where nspname = 'vault') then
    raise notice 'pg_cron, pg_net or vault not available: marketing email dispatch is not scheduled';
    return;
  end if;
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.schedule('mis-dispatch-marketing-emails', '17 * * * *',
                        'select app_private.dispatch_marketing_emails()');
end;
$do$;
