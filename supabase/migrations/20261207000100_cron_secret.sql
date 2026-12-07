-- =============================================================================
-- Scheduler secret generated in Supabase Vault.
--
-- The daily schedule sends this secret to the Edge Functions in the
-- x-cron-secret header. This migration creates it in Vault with a random value
-- (if it does not exist yet), and gives the Edge Functions a service-role-only
-- RPC to read it. Nobody has to create or copy the secret by hand.
--
-- The CRON_SECRET function secret is optional. If set, it takes precedence and
-- must equal the Vault value, because the schedule always sends the Vault value.
--
-- Skipped automatically on databases without Supabase Vault.
-- =============================================================================

create or replace function public.pipeline_cron_secret()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return (
    select decrypted_secret from vault.decrypted_secrets
    where name = 'cron_secret'
    order by created_at
    limit 1
  );
exception
  when undefined_table or invalid_schema_name then
    return null;
end;
$$;

revoke execute on function public.pipeline_cron_secret() from public, anon, authenticated;
grant execute on function public.pipeline_cron_secret() to service_role;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'vault') then
    if not exists (select 1 from vault.secrets where name = 'cron_secret') then
      perform vault.create_secret(
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        'cron_secret',
        'Sent by the daily schedule to the ingest Edge Function (x-cron-secret).'
      );
    end if;
  else
    raise notice 'Supabase Vault not available; skipping cron secret. Set CRON_SECRET on the functions instead.';
  end if;
end
$$;
