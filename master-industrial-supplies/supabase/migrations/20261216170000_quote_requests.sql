-- Quote requests: customers (with or without an account) send a request; an admin reviews it,
-- which emails the customer that the request is being handled; the team then follows up by hand
-- and closes the request with an outcome.
-- Forward-only: no applied migration is modified.
--
-- Security model
--   * Anyone (anon or signed in) may submit, only through public.submit_quote_request(): input is
--     validated, submissions are rate limited per email address and overall, and nothing is
--     emailed at submission. The first email goes out only after an admin reviews the request,
--     so spam never makes the site send mail.
--   * Requests hold customer contact details: only active `admin` staff can read them (RLS),
--     edit the staff note (column grant + RLS), review or close them (SECURITY DEFINER functions
--     that re-check the role). Catalog managers, customers and anon read nothing.
--   * The email outbox (quote_emails) is written only by those functions and claimed/completed
--     by service_role (the review-quote Edge Function), like public.order_emails.

create type public.quote_status  as enum ('new', 'in_review', 'closed');
create type public.quote_outcome as enum ('won', 'lost', 'no_response', 'spam');

create sequence public.quote_number_seq;

create table public.quote_requests (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique
                  default ('Q-' || lpad(nextval('public.quote_number_seq')::text, 6, '0')),
  customer_id     uuid references auth.users (id) on delete set null,
  contact_name    text not null check (char_length(contact_name) between 2 and 150),
  email           text not null check (char_length(email) <= 254
                                       and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  phone           text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,25}$'),
  company         text check (company is null or char_length(company) between 1 and 150),
  city            text not null check (char_length(city) between 2 and 150),
  requirements    text not null check (char_length(requirements) between 10 and 6000),
  timeline        text check (timeline is null or char_length(timeline) between 1 and 200),
  items           jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 100),
  locale          text not null default 'en' check (locale in ('en', 'ar')),
  status          public.quote_status not null default 'new',
  outcome         public.quote_outcome,
  staff_note      text check (staff_note is null or char_length(staff_note) <= 2000),
  idempotency_key uuid not null unique,
  submitted_at    timestamptz not null default now(),
  reviewed_at     timestamptz,
  reviewed_by     uuid,
  closed_at       timestamptz,
  closed_by       uuid,
  updated_at      timestamptz not null default now(),
  constraint quote_requests_reviewed_check check (status <> 'in_review' or reviewed_at is not null),
  constraint quote_requests_closed_check check ((status = 'closed') = (outcome is not null and closed_at is not null))
);
create index quote_requests_status_idx on public.quote_requests (status, submitted_at desc);
create index quote_requests_email_idx on public.quote_requests (lower(email), submitted_at desc);
create trigger set_updated_at before update on public.quote_requests
  for each row execute function public.set_updated_at();

-- One "your request is being handled" email per request.
create table public.quote_emails (
  quote_id            uuid primary key references public.quote_requests (id) on delete restrict,
  recipient           text not null,
  status              public.email_delivery_status not null default 'pending',
  attempts            smallint not null default 0 check (attempts >= 0),
  last_attempt_at     timestamptz,
  sent_at             timestamptz,
  provider_message_id text,
  last_error          text,
  created_at          timestamptz not null default now()
);

-- ---------------------------------------------------------------- grants and RLS
revoke all on public.quote_requests, public.quote_emails from anon, authenticated, service_role;
revoke all on sequence public.quote_number_seq from anon, authenticated, service_role;
grant select on public.quote_requests, public.quote_emails to authenticated;   -- RLS: admins only
grant update (staff_note) on public.quote_requests to authenticated;          -- RLS: admins only
grant select on public.quote_requests to service_role;
grant select, update on public.quote_emails to service_role;

alter table public.quote_requests enable row level security;
alter table public.quote_emails   enable row level security;
create policy quote_requests_admin_read on public.quote_requests for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));
create policy quote_requests_admin_note on public.quote_requests for update to authenticated
  using ((select app_private.has_staff_role('{admin}')))
  with check ((select app_private.has_staff_role('{admin}')));
create policy quote_emails_admin_read on public.quote_emails for select to authenticated
  using ((select app_private.has_staff_role('{admin}')));

-- ---------------------------------------------------------------- submit (anyone)
-- p_request: {name, email, phone?, company?, city, requirements, timeline?, locale?,
--             items?: [{sku, name, quantity}]}. p_idempotency_key makes a retried submit return
-- the same request. SECURITY DEFINER because anon has no table grants; validation and the rate
-- limits below are the gate.
create function public.submit_quote_request(p_request jsonb, p_idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_clean   text;
  v_name    text;
  v_email   text;
  v_phone   text;
  v_company text;
  v_city    text;
  v_req     text;
  v_time    text;
  v_locale  text;
  v_items   jsonb := '[]';
  v_item    jsonb;
  v_row     public.quote_requests;
  field     text;
begin
  if p_idempotency_key is null or p_request is null or jsonb_typeof(p_request) <> 'object' then
    raise exception using errcode = 'P0001', message = 'invalid_request';
  end if;
  select * into v_row from public.quote_requests q where q.idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('reference', v_row.reference, 'submitted_at', v_row.submitted_at, 'created', false);
  end if;

  -- Trimmed text, with runs of spaces/tabs collapsed (line breaks kept for requirements).
  foreach field in array array['name','email','phone','company','city','requirements','timeline','locale'] loop
    if p_request ? field and jsonb_typeof(p_request -> field) not in ('string', 'null') then
      raise exception using errcode = 'P0001', message = 'invalid_request', detail = field;
    end if;
  end loop;
  v_name    := nullif(regexp_replace(btrim(coalesce(p_request ->> 'name', '')), '\s+', ' ', 'g'), '');
  v_email   := lower(nullif(btrim(coalesce(p_request ->> 'email', '')), ''));
  v_phone   := nullif(btrim(coalesce(p_request ->> 'phone', '')), '');
  v_company := nullif(regexp_replace(btrim(coalesce(p_request ->> 'company', '')), '\s+', ' ', 'g'), '');
  v_city    := nullif(regexp_replace(btrim(coalesce(p_request ->> 'city', '')), '\s+', ' ', 'g'), '');
  v_clean   := replace(coalesce(p_request ->> 'requirements', ''), E'\r\n', E'\n');
  v_req     := nullif(btrim(v_clean, E' \t\n'), '');
  v_time    := nullif(regexp_replace(btrim(coalesce(p_request ->> 'timeline', '')), '\s+', ' ', 'g'), '');
  v_locale  := case when p_request ->> 'locale' = 'ar' then 'ar' else 'en' end;

  if v_name is null or char_length(v_name) not between 2 and 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'name';
  end if;
  if v_email is null or char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'email';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{6,25}$' then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'phone';
  end if;
  if v_company is not null and char_length(v_company) > 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'company';
  end if;
  if v_city is null or char_length(v_city) not between 2 and 150 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'city';
  end if;
  if v_req is null or char_length(v_req) not between 10 and 6000 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'requirements';
  end if;
  if v_time is not null and char_length(v_time) > 200 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'timeline';
  end if;

  -- Optional cart snapshot: at most 100 lines of {sku, name, quantity}; only those keys are kept.
  if p_request ? 'items' and p_request -> 'items' <> 'null'::jsonb then
    if jsonb_typeof(p_request -> 'items') <> 'array' or jsonb_array_length(p_request -> 'items') > 100 then
      raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'items';
    end if;
    for v_item in select value from jsonb_array_elements(p_request -> 'items') loop
      if jsonb_typeof(v_item) <> 'object'
         or jsonb_typeof(v_item -> 'sku') <> 'string' or char_length(v_item ->> 'sku') not between 1 and 64
         or jsonb_typeof(v_item -> 'name') <> 'string' or char_length(v_item ->> 'name') not between 1 and 200
         or jsonb_typeof(v_item -> 'quantity') <> 'number'
         or (v_item ->> 'quantity') !~ '^[0-9]{1,6}$' or (v_item ->> 'quantity')::int < 1 then
        raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'items';
      end if;
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'sku', v_item ->> 'sku', 'name', v_item ->> 'name', 'quantity', (v_item ->> 'quantity')::int));
    end loop;
  end if;

  -- Rate limits: 5 requests per email address per 24 hours, 60 requests overall per 10 minutes.
  if (select count(*) from public.quote_requests q
       where lower(q.email) = v_email and q.submitted_at > now() - interval '24 hours') >= 5
     or (select count(*) from public.quote_requests q
          where q.submitted_at > now() - interval '10 minutes') >= 60 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  insert into public.quote_requests (customer_id, contact_name, email, phone, company, city,
                                     requirements, timeline, items, locale, idempotency_key)
  values (auth.uid(), v_name, v_email, v_phone, v_company, v_city, v_req, v_time, v_items,
          v_locale, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning * into v_row;
  if not found then   -- a concurrent retry with the same key won
    select * into v_row from public.quote_requests q where q.idempotency_key = p_idempotency_key;
    return jsonb_build_object('reference', v_row.reference, 'submitted_at', v_row.submitted_at, 'created', false);
  end if;
  return jsonb_build_object('reference', v_row.reference, 'submitted_at', v_row.submitted_at, 'created', true);
end $$;
revoke all on function public.submit_quote_request(jsonb, uuid) from public;
grant execute on function public.submit_quote_request(jsonb, uuid) to anon, authenticated;

-- ---------------------------------------------------------------- review (admin)
-- new -> in_review, and queues the "being handled" email once. Repeat calls change nothing and
-- return the email state, so the Edge Function can retry the email safely.
create function public.review_quote_request(p_quote_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_quote public.quote_requests;
  v_changed boolean := false;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  select * into v_quote from public.quote_requests q where q.id = p_quote_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'quote_not_found';
  end if;
  if v_quote.status = 'closed' then
    raise exception using errcode = 'P0001', message = 'quote_closed';
  end if;
  if v_quote.status = 'new' then
    update public.quote_requests
       set status = 'in_review', reviewed_at = now(), reviewed_by = v_uid
     where id = p_quote_id
     returning * into v_quote;
    insert into public.quote_emails (quote_id, recipient) values (p_quote_id, v_quote.email)
    on conflict (quote_id) do nothing;
    v_changed := true;
  end if;
  return jsonb_build_object('status', v_quote.status, 'reviewed_at', v_quote.reviewed_at, 'changed', v_changed);
end $$;
revoke all on function public.review_quote_request(uuid) from public, anon;
grant execute on function public.review_quote_request(uuid) to authenticated;

-- ---------------------------------------------------------------- close (admin)
-- new/in_review -> closed with an outcome, after the manual follow-up (or as spam). An email not
-- yet sent is stopped. An optional closing note is appended to the follow-up notes.
-- Repeat calls change nothing.
create function public.close_quote_request(p_quote_id uuid, p_outcome public.quote_outcome, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_quote public.quote_requests;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if not app_private.has_staff_role('{admin}') then
    raise exception using errcode = '42501', message = 'not_authorized';
  end if;
  if p_outcome is null then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'outcome';
  end if;
  if v_note is not null and char_length(v_note) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'note';
  end if;
  select * into v_quote from public.quote_requests q where q.id = p_quote_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'quote_not_found';
  end if;
  if v_note is not null and char_length(concat_ws(E'\n\n', v_quote.staff_note, v_note)) > 2000 then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'note';
  end if;
  if v_quote.status = 'closed' then
    return jsonb_build_object('status', v_quote.status, 'outcome', v_quote.outcome, 'changed', false);
  end if;
  update public.quote_requests
     set status = 'closed', outcome = p_outcome, closed_at = now(), closed_by = v_uid,
         staff_note = case when v_note is null then staff_note
                           else concat_ws(E'\n\n', staff_note, v_note) end
   where id = p_quote_id
   returning * into v_quote;
  update public.quote_emails
     set status = 'failed', attempts = greatest(attempts, 8), last_error = 'stopped: request closed'
   where quote_id = p_quote_id and status in ('pending', 'failed');
  return jsonb_build_object('status', v_quote.status, 'outcome', v_quote.outcome, 'changed', true);
end $$;
revoke all on function public.close_quote_request(uuid, public.quote_outcome, text) from public, anon;
grant execute on function public.close_quote_request(uuid, public.quote_outcome, text) to authenticated;

-- ---------------------------------------------------------------- email outbox (service_role)
-- Same lease rules as claim_order_email: at most 8 attempts, a stuck "sending" job is
-- reclaimable after 5 minutes.
create function public.claim_quote_email(p_quote_id uuid)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_row public.quote_emails;
begin
  update public.quote_emails e
     set status = 'sending', attempts = e.attempts + 1, last_attempt_at = now()
   where e.quote_id = p_quote_id
     and e.attempts < 8
     and (e.status in ('pending', 'failed')
          or (e.status = 'sending' and e.last_attempt_at < now() - interval '5 minutes'))
  returning * into v_row;
  if not found then
    select * into v_row from public.quote_emails e where e.quote_id = p_quote_id;
    return jsonb_build_object('state', case
      when not found then 'not_found'
      when v_row.status = 'sent' then 'already_sent'
      when v_row.status = 'sending' then 'in_progress'
      else 'gave_up' end);
  end if;
  return jsonb_build_object(
    'state', 'claimed',
    'email', (
      select jsonb_build_object(
        'quote_id', q.id, 'reference', q.reference, 'locale', q.locale,
        'recipient', v_row.recipient, 'attempt', v_row.attempts,
        'contact_name', q.contact_name, 'company', q.company, 'city', q.city,
        'submitted_at', q.submitted_at, 'requirements', q.requirements, 'items', q.items)
      from public.quote_requests q where q.id = p_quote_id));
end $$;

create function public.complete_quote_email(
  p_quote_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.quote_emails e
     set status = case when p_sent then 'sent'::public.email_delivery_status else 'failed' end,
         sent_at = case when p_sent then now() end,
         provider_message_id = case when p_sent then left(p_provider_message_id, 200) else e.provider_message_id end,
         last_error = case when p_sent then null else left(coalesce(p_error, 'unknown error'), 500) end
   where e.quote_id = p_quote_id and e.status = 'sending';
end $$;
revoke all on function public.claim_quote_email(uuid) from public, anon, authenticated;
revoke all on function public.complete_quote_email(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.claim_quote_email(uuid) to service_role;
grant execute on function public.complete_quote_email(uuid, boolean, text, text) to service_role;
