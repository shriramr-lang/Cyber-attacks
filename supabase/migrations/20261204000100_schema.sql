-- =============================================================================
-- Cyberattacks.fyi — core schema
-- A public record of publicly reported cyberattacks.
--
-- Design notes
--   * `sources`         = the source registry (publications, feeds, APIs).
--   * `source_items`    = individual reports fetched from a source (articles,
--                         disclosures, advisories). We keep links + metadata,
--                         never full article text.
--   * `incidents`       = one row per real-world incident. Many reports about
--                         the same incident are merged into one incident and
--                         linked through `incident_sources`.
--   * `advisories`      = vulnerabilities and security advisories. These are
--                         NOT attacks and never appear in the incident feed.
--   * Public reads go through RLS-protected tables and security_invoker views.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.attack_category as enum (
  'ransomware', 'data_breach', 'phishing', 'ddos', 'malware',
  'business_email_compromise', 'supply_chain', 'insider_threat',
  'cloud_compromise', 'espionage', 'other'
);

-- Only real attacks become incidents. Their verification level:
--   confirmed = confirmed by the affected organisation or an official body
--   reported  = reported by credible media/researchers, not yet confirmed
--   alleged   = claimed (e.g. by a threat actor) and not independently verified
create type public.verification_status as enum ('confirmed', 'reported', 'alleged');

create type public.publication_status as enum ('pending_review', 'published', 'rejected', 'merged');
create type public.incident_status as enum ('ongoing', 'under_investigation', 'contained', 'resolved', 'unknown');
create type public.severity_level as enum ('critical', 'high', 'medium', 'low', 'unknown');
create type public.organisation_type as enum (
  'company', 'government', 'public_institution', 'non_profit', 'individual', 'other', 'unknown'
);
create type public.attribution_basis as enum (
  'claimed_by_actor', 'attributed_by_authorities', 'attributed_by_researchers', 'attributed_by_victim', 'reported'
);

create type public.source_type as enum (
  'government', 'publication', 'research', 'threat_intel', 'company_disclosure', 'database'
);
create type public.integration_method as enum ('rss', 'json_api', 'manual');
create type public.reliability_level as enum ('high', 'medium', 'low', 'unreliable');
create type public.fetch_status as enum ('never', 'ok', 'error', 'disabled');

-- Classification of every fetched report (the full taxonomy from the brief).
create type public.report_classification as enum (
  'confirmed_attack', 'reported_attack', 'alleged_attack',
  'vulnerability', 'advisory', 'potential_threat',
  'non_malicious_incident', 'not_relevant'
);
create type public.item_status as enum ('pending', 'processing', 'processed', 'skipped', 'failed', 'needs_llm');

create type public.run_status as enum ('running', 'succeeded', 'partial', 'failed');
create type public.briefing_status as enum ('draft', 'published', 'rejected');
create type public.advisory_kind as enum ('vulnerability', 'advisory');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.slugify(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, ''))), '[^a-z0-9]+', '-', 'g'));
$$;

-- Normalise organisation / actor names for matching: lowercase, strip accents,
-- punctuation and common legal suffixes.
create or replace function public.normalize_name(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(regexp_replace(
    regexp_replace(
      regexp_replace(replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, ''))), '.', ''), '[^a-z0-9 ]+', ' ', 'g'),
      '\m(the|inc|incorporated|ltd|limited|llc|llp|plc|corp|corporation|co|company|gmbh|ag|sa|nv|bv|pty|pvt|private|holdings?|group)\M', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  ));
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference tables
-- ---------------------------------------------------------------------------
create table public.countries (
  code         char(2) primary key,
  iso3         char(3),
  numeric_code smallint,
  name         text not null,
  region       text not null,
  subregion    text,
  lat          double precision,
  lng          double precision
);

create table public.industries (
  slug       text primary key,
  name       text not null,
  sort_order smallint not null default 100
);

create table public.threat_actors (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  normalized_name   text not null unique,
  aliases           text[] not null default '{}',
  actor_type        text check (actor_type in ('ransomware_group', 'state_linked', 'hacktivist', 'cybercriminal', 'insider', 'unknown')),
  description       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger threat_actors_touch before update on public.threat_actors
  for each row execute function public.touch_updated_at();

create table public.organisations (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  normalized_name   text not null,
  aliases           text[] not null default '{}',
  organisation_type public.organisation_type not null default 'unknown',
  industry_slug     text references public.industries (slug) on update cascade,
  country_code      char(2) references public.countries (code),
  website           text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index organisations_identity_idx on public.organisations (normalized_name, country_code) nulls not distinct;
create index organisations_name_trgm_idx on public.organisations using gin (normalized_name extensions.gin_trgm_ops);
create trigger organisations_touch before update on public.organisations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Source registry
-- ---------------------------------------------------------------------------
create table public.sources (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique,
  name                  text not null,
  homepage_url          text not null,
  feed_url              text,
  source_type           public.source_type not null,
  integration_method    public.integration_method not null,
  -- Which fetch adapter handles this source (see supabase/functions/_shared/adapters).
  adapter               text not null default 'rss'
                        check (adapter in ('rss', 'cisa_kev', 'nvd', 'sec_8k', 'ransomware_live', 'manual')),
  -- What the source usually produces; 'incidents' items go through LLM extraction,
  -- 'advisories' items are stored as advisories.
  content_kind          text not null default 'incidents' check (content_kind in ('incidents', 'advisories', 'mixed')),
  reliability           public.reliability_level not null default 'medium',
  enabled               boolean not null default true,
  -- Incidents extracted from this source may be published without manual review
  -- (subject to confidence thresholds in the pipeline).
  auto_publish          boolean not null default false,
  config                jsonb not null default '{}'::jsonb,
  notes                 text,
  last_fetch_at         timestamptz,
  last_success_at       timestamptz,
  last_status           public.fetch_status not null default 'never',
  last_error            text,
  consecutive_failures  integer not null default 0,
  items_fetched_total   integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger sources_touch before update on public.sources
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Ingestion runs and logs
-- ---------------------------------------------------------------------------
create table public.ingestion_runs (
  id                   uuid primary key default gen_random_uuid(),
  trigger              text not null check (trigger in ('cron', 'manual', 'continuation', 'test')),
  triggered_by         uuid,
  status               public.run_status not null default 'running',
  stage                text not null default 'fetch' check (stage in ('fetch', 'process', 'finalize', 'done')),
  started_at           timestamptz not null default now(),
  heartbeat_at         timestamptz not null default now(),
  finished_at          timestamptz,
  sources_attempted    integer not null default 0,
  sources_failed       integer not null default 0,
  items_fetched        integer not null default 0,
  items_new            integer not null default 0,
  items_processed      integer not null default 0,
  items_failed         integer not null default 0,
  incidents_created    integer not null default 0,
  incidents_updated    integer not null default 0,
  incidents_queued     integer not null default 0,
  advisories_upserted  integer not null default 0,
  llm_calls            integer not null default 0,
  continuations        integer not null default 0,
  llm_enabled          boolean not null default false,
  summary              text
);
create index ingestion_runs_started_idx on public.ingestion_runs (started_at desc);

create table public.ingestion_logs (
  id          bigint generated always as identity primary key,
  run_id      uuid references public.ingestion_runs (id) on delete cascade,
  source_id   uuid references public.sources (id) on delete set null,
  level       text not null default 'info' check (level in ('debug', 'info', 'warn', 'error')),
  stage       text not null check (stage in ('fetch', 'extract', 'dedupe', 'store', 'advisory', 'finalize', 'briefing', 'admin')),
  message     text not null,
  details     jsonb,
  created_at  timestamptz not null default now()
);
create index ingestion_logs_run_idx on public.ingestion_logs (run_id, created_at);
create index ingestion_logs_level_idx on public.ingestion_logs (level, created_at desc);

-- ---------------------------------------------------------------------------
-- Source items (individual reports)
-- ---------------------------------------------------------------------------
create table public.source_items (
  id              uuid primary key default gen_random_uuid(),
  source_id       uuid not null references public.sources (id) on delete cascade,
  url             text not null unique,
  external_id     text,
  title           text not null,
  -- Short excerpt (<= 600 chars) kept for review and briefing context only. Never public.
  excerpt         text,
  -- Text handed to the extractor (feed-provided summary/body). Cleared after processing.
  body_text       text,
  author          text,
  published_at    timestamptz,
  fetched_at      timestamptz not null default now(),
  status          public.item_status not null default 'pending',
  classification  public.report_classification,
  attempts        smallint not null default 0,
  claimed_at      timestamptz,
  llm_model       text,
  extraction      jsonb,
  error           text,
  run_id          uuid references public.ingestion_runs (id) on delete set null,
  processed_at    timestamptz
);
create index source_items_status_idx on public.source_items (status, fetched_at);
create index source_items_source_idx on public.source_items (source_id, published_at desc);

-- ---------------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------------
create sequence public.incident_public_seq start 1;

create table public.incidents (
  id                      uuid primary key default gen_random_uuid(),
  public_id               text not null unique,
  organisation_id         uuid not null references public.organisations (id),
  industry_slug           text references public.industries (slug) on update cascade,
  country_code            char(2) references public.countries (code),
  city                    text,
  attack_date             date,
  attack_date_precision   text check (attack_date_precision in ('day', 'month', 'year')),
  reported_date           date not null,
  category                public.attack_category not null,
  secondary_categories    public.attack_category[] not null default '{}',
  description             text not null,
  threat_actor_id         uuid references public.threat_actors (id) on delete set null,
  attribution_basis       public.attribution_basis,
  affected_count          bigint check (affected_count is null or affected_count >= 0),
  affected_count_note     text,
  financial_impact_usd    numeric(18, 2) check (financial_impact_usd is null or financial_impact_usd >= 0),
  financial_impact_note   text,
  data_compromised        text[],
  severity                public.severity_level not null default 'unknown',
  verification_status     public.verification_status not null,
  incident_status         public.incident_status not null default 'unknown',
  publication_status      public.publication_status not null default 'pending_review',
  review_reason           text,
  possible_duplicate_of   uuid references public.incidents (id) on delete set null,
  merged_into_id          uuid references public.incidents (id) on delete set null,
  primary_source_item_id  uuid references public.source_items (id) on delete set null,
  extraction_confidence   real,
  search_text             text not null default '',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  published_at            timestamptz,
  verified_at             timestamptz,
  verified_by             uuid,
  constraint incidents_attack_before_report check (attack_date is null or attack_date <= reported_date),
  constraint incidents_threat_actor_basis check (threat_actor_id is null or attribution_basis is not null)
);
create index incidents_pub_reported_idx on public.incidents (publication_status, reported_date desc);
create index incidents_org_idx on public.incidents (organisation_id);
create index incidents_country_idx on public.incidents (country_code);
create index incidents_industry_idx on public.incidents (industry_slug);
create index incidents_category_idx on public.incidents (category);
create index incidents_actor_idx on public.incidents (threat_actor_id);
create index incidents_updated_idx on public.incidents (updated_at desc);
create index incidents_search_trgm_idx on public.incidents using gin (search_text extensions.gin_trgm_ops);

-- Incident <-> report relationships. Every published incident has >= 1.
create table public.incident_sources (
  incident_id     uuid not null references public.incidents (id) on delete cascade,
  source_item_id  uuid not null references public.source_items (id) on delete cascade,
  role            text not null default 'additional' check (role in ('primary', 'additional')),
  added_at        timestamptz not null default now(),
  primary key (incident_id, source_item_id)
);
create index incident_sources_item_idx on public.incident_sources (source_item_id);

-- What changed on an incident, and which report it came from.
create table public.incident_revisions (
  id              bigint generated always as identity primary key,
  incident_id     uuid not null references public.incidents (id) on delete cascade,
  source_item_id  uuid references public.source_items (id) on delete set null,
  changed_by      uuid,
  kind            text not null check (kind in ('created', 'source_added', 'fields_updated', 'merged', 'published', 'verified', 'edited')),
  changes         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index incident_revisions_incident_idx on public.incident_revisions (incident_id, created_at);

-- Public incident IDs, e.g. CA-000123
create or replace function public.incidents_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.public_id is null or new.public_id = '' then
    new.public_id := 'CA-' || lpad(nextval('public.incident_public_seq')::text, 6, '0');
  end if;
  -- New incidents must be linked to a source before they can be published.
  if new.publication_status = 'published' then
    raise exception 'Incidents cannot be inserted as published; link a source first, then publish.';
  end if;
  return new;
end;
$$;
create trigger incidents_before_insert before insert on public.incidents
  for each row execute function public.incidents_before_insert();

-- Integrity guard: no traceable source, no publication.
create or replace function public.incidents_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.publication_status = 'published' and old.publication_status is distinct from 'published' then
    if not exists (select 1 from public.incident_sources s where s.incident_id = new.id) then
      raise exception 'Incident % has no linked source and cannot be published.', new.public_id;
    end if;
    new.published_at := coalesce(new.published_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger incidents_before_update before update on public.incidents
  for each row execute function public.incidents_before_update();

-- Denormalised search text (organisation, aliases, actor, country, industry, category, description).
create or replace function public.incident_search_text(p_incident public.incidents)
returns text
language sql
stable
set search_path = ''
as $$
  select lower(concat_ws(' ',
    o.name, array_to_string(o.aliases, ' '),
    t.name, array_to_string(t.aliases, ' '),
    c.name, p_incident.country_code, p_incident.city,
    ind.name, replace(p_incident.category::text, '_', ' '),
    p_incident.public_id, p_incident.description
  ))
  from public.organisations o
  left join public.threat_actors t on t.id = p_incident.threat_actor_id
  left join public.countries c on c.code = p_incident.country_code
  left join public.industries ind on ind.slug = p_incident.industry_slug
  where o.id = p_incident.organisation_id;
$$;

create or replace function public.incidents_refresh_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := coalesce(public.incident_search_text(new), '');
  return new;
end;
$$;
create trigger incidents_refresh_search before insert or update of
  organisation_id, threat_actor_id, country_code, city, industry_slug, category, description, public_id
  on public.incidents
  for each row execute function public.incidents_refresh_search();

create or replace function public.organisations_propagate_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name is distinct from old.name or new.aliases is distinct from old.aliases then
    update public.incidents i set search_text = coalesce(public.incident_search_text(i), '') where i.organisation_id = new.id;
  end if;
  return new;
end;
$$;
create trigger organisations_propagate_search after update on public.organisations
  for each row execute function public.organisations_propagate_search();

create or replace function public.threat_actors_propagate_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name is distinct from old.name or new.aliases is distinct from old.aliases then
    update public.incidents i set search_text = coalesce(public.incident_search_text(i), '') where i.threat_actor_id = new.id;
  end if;
  return new;
end;
$$;
create trigger threat_actors_propagate_search after update on public.threat_actors
  for each row execute function public.threat_actors_propagate_search();

-- ---------------------------------------------------------------------------
-- Advisories (vulnerabilities & security advisories — not attacks)
-- ---------------------------------------------------------------------------
create table public.advisories (
  id                  uuid primary key default gen_random_uuid(),
  external_id         text not null unique,           -- e.g. kev:CVE-2026-1234, nvd:CVE-..., cisa:aa26-123a
  kind                public.advisory_kind not null,
  source_id           uuid references public.sources (id) on delete set null,
  source_item_id      uuid references public.source_items (id) on delete set null,
  title               text not null,
  summary             text,
  url                 text not null,
  published_date      date not null,
  cve_ids             text[] not null default '{}',
  vendor              text,
  product             text,
  cvss_score          numeric(3, 1),
  severity            public.severity_level not null default 'unknown',
  exploited_in_wild   boolean not null default false,
  ransomware_use      boolean,
  remediation_due     date,
  publication_status  public.publication_status not null default 'published',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index advisories_published_idx on public.advisories (publication_status, published_date desc);
create trigger advisories_touch before update on public.advisories
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Daily briefings
-- ---------------------------------------------------------------------------
create table public.briefings (
  id             uuid primary key default gen_random_uuid(),
  edition_date   date not null unique,
  title          text not null,
  summary        text not null,
  -- [{incident_id, public_id, headline, what_happened, impact, why_noteworthy, sources:[{title,url,publication}]}]
  items          jsonb not null default '[]'::jsonb,
  status         public.briefing_status not null default 'draft',
  generator      text not null default 'template' check (generator in ('llm', 'template', 'manual')),
  model          text,
  generated_at   timestamptz not null default now(),
  published_at   timestamptz,
  reviewed_by    uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index briefings_status_date_idx on public.briefings (status, edition_date desc);
create trigger briefings_touch before update on public.briefings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Administrators
-- ---------------------------------------------------------------------------
create table public.admin_users (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  role        text not null default 'admin' check (role in ('admin', 'editor')),
  created_at  timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid());
$$;
