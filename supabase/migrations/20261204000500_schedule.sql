-- =============================================================================
-- Daily ingestion schedule (Supabase Cron = pg_cron + pg_net).
--
-- The job calls the `ingest` Edge Function once every 24 hours. It reads two
-- secrets from Supabase Vault at run time, so nothing sensitive lives in this
-- migration. Create them once (SQL editor):
--
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<long random string>', 'cron_secret');
--
-- and set the same cron secret on the functions:
--
--   supabase secrets set CRON_SECRET=<long random string>
--
-- Skipped automatically on databases without pg_cron (e.g. plain Postgres).
-- =============================================================================

do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net not available; skipping schedule. Use the admin dashboard or an external scheduler.';
    return;
  end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;

  -- 05:17 UTC daily: fetch, extract, deduplicate and store.
  perform cron.schedule(
    'cyberattacks-daily-ingest',
    '17 5 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/ingest',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
        ),
        body := jsonb_build_object('trigger', 'cron'),
        timeout_milliseconds := 30000
      );
    $job$
  );

  -- Hourly watchdog: resumes an ingestion run whose continuation chain broke
  -- (e.g. a timed-out function). It is a no-op when nothing is pending.
  perform cron.schedule(
    'cyberattacks-ingest-watchdog',
    '41 * * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/ingest',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
        ),
        body := jsonb_build_object('trigger', 'continuation', 'mode', 'resume'),
        timeout_milliseconds := 30000
      );
    $job$
  );
end
$outer$;
