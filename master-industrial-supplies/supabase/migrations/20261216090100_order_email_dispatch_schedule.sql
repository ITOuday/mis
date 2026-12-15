-- Scheduled sending of due order emails (P1c, part 2).
--
-- Every 10 minutes pg_cron calls app_private.dispatch_order_emails(), which POSTs to the
-- dispatch-order-emails Edge Function through pg_net. The function sends each due job from
-- public.order_emails: the satisfaction survey once its delay has passed, and retries of emails
-- that failed earlier.
--
-- Secrets are not in this file. The call reads two Vault secrets at run time:
--   mis_functions_url  e.g. https://<project-ref>.supabase.co/functions/v1
--   mis_dispatch_secret the same value as the Edge Function secret DISPATCH_SECRET
-- Until both exist the scheduled call does nothing. Where pg_cron or pg_net is not available
-- (plain local Postgres in tests) only the function is created and no job is scheduled.

create function app_private.dispatch_order_emails()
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
    url := rtrim(v_url, '/') || '/dispatch-order-emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret),
    body := jsonb_build_object('limit', 50),
    timeout_milliseconds := 20000
  );
end;
$$;
revoke all on function app_private.dispatch_order_emails() from public, anon, authenticated, service_role;

do $do$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net')
     or not exists (select 1 from pg_namespace where nspname = 'vault') then
    raise notice 'pg_cron, pg_net or vault not available: order email dispatch is not scheduled';
    return;
  end if;
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.schedule('mis-dispatch-order-emails', '*/10 * * * *',
                        'select app_private.dispatch_order_emails()');
end;
$do$;
