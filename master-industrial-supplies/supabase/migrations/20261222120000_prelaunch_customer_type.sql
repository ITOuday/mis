-- Pre-launch sign-ups are open to businesses and individuals (owner, 2026-12-22): a new optional
-- answer "Who are you buying for?" (customer_type: business | personal). Forward-only.
-- submit_prelaunch_signup is replaced with the same signature, grants and rules, plus this field;
-- older clients that do not send it keep working (stored as null).

alter table public.prelaunch_signups
  add column customer_type text check (customer_type is null or customer_type in ('business', 'personal'));

create or replace function public.submit_prelaunch_signup(p_signup jsonb, p_idempotency_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_type      text;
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

  foreach field in array array['customer_type','name','email','phone','company','city','sector','needs','purchase_frequency',
                               'order_size','current_channel','contact_method','wish','locale'] loop
    if p_signup ? field and jsonb_typeof(p_signup -> field) not in ('string', 'null') then
      raise exception using errcode = 'P0001', message = 'invalid_request', detail = field;
    end if;
  end loop;
  if coalesce(p_signup -> 'consent', 'null'::jsonb) <> 'true'::jsonb then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'consent';
  end if;

  v_type    := nullif(btrim(coalesce(p_signup ->> 'customer_type', '')), '');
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

  if v_type is not null and v_type not in ('business', 'personal') then
    raise exception using errcode = 'P0001', message = 'invalid_request', detail = 'customer_type';
  end if;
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

  insert into public.prelaunch_signups (customer_type, contact_name, email, phone, company, city, sector, categories, needs,
                                        purchase_frequency, order_size, current_channel, contact_method, wish,
                                        locale, contact_id, idempotency_key, email_status)
  values (v_type, v_name, v_email, v_phone, v_company, v_city, v_sector, v_cats, v_needs, v_freq, v_size, v_channel,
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
