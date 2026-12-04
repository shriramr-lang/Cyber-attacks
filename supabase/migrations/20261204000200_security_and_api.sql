-- =============================================================================
-- Cyberattacks.fyi — row level security, grants, public views and RPCs
--
-- Access model
--   anon           : read-only access to published, sourced records.
--   authenticated  : same as anon, plus full read/write when the user is listed
--                    in public.admin_users (checked with public.is_admin()).
--   service_role   : used only by Edge Functions (bypasses RLS).
-- =============================================================================

-- Start from a clean slate: Supabase grants broad default privileges on public
-- tables. We grant explicitly and rely on RLS for row filtering.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Helpers that RLS policies and triggers call must remain executable.
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.slugify(text) to anon, authenticated;
grant execute on function public.normalize_name(text) to anon, authenticated;
grant execute on function public.touch_updated_at() to authenticated;
grant execute on function public.incidents_before_insert() to authenticated;
grant execute on function public.incidents_before_update() to authenticated;
grant execute on function public.incident_search_text(public.incidents) to authenticated;
grant execute on function public.incidents_refresh_search() to authenticated;
grant execute on function public.organisations_propagate_search() to authenticated;
grant execute on function public.threat_actors_propagate_search() to authenticated;

-- Admins (authenticated + admin_users row) can write; RLS enforces is_admin().
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke insert, update, delete on public.admin_users from authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.countries           enable row level security;
alter table public.industries          enable row level security;
alter table public.threat_actors       enable row level security;
alter table public.organisations       enable row level security;
alter table public.sources             enable row level security;
alter table public.ingestion_runs      enable row level security;
alter table public.ingestion_logs      enable row level security;
alter table public.source_items        enable row level security;
alter table public.incidents           enable row level security;
alter table public.incident_sources    enable row level security;
alter table public.incident_revisions  enable row level security;
alter table public.advisories          enable row level security;
alter table public.briefings           enable row level security;
alter table public.admin_users         enable row level security;

-- Reference data: public.
grant select on public.countries, public.industries to anon;
create policy countries_read on public.countries for select to anon, authenticated using (true);
create policy industries_read on public.industries for select to anon, authenticated using (true);
create policy countries_admin on public.countries for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy industries_admin on public.industries for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Incidents: published rows are public.
grant select (
  id, public_id, organisation_id, industry_slug, country_code, city, attack_date, attack_date_precision,
  reported_date, category, secondary_categories, description, threat_actor_id, attribution_basis,
  affected_count, affected_count_note, financial_impact_usd, financial_impact_note, data_compromised,
  severity, verification_status, incident_status, publication_status, primary_source_item_id,
  search_text, created_at, updated_at, published_at, verified_at
) on public.incidents to anon;
create policy incidents_read on public.incidents for select to anon, authenticated
  using (publication_status = 'published' or public.is_admin());
create policy incidents_admin on public.incidents for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Organisations and threat actors are visible once linked to a published incident.
grant select (id, name, aliases, organisation_type, industry_slug, country_code, website) on public.organisations to anon;
create policy organisations_read on public.organisations for select to anon, authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.incidents i
      where i.organisation_id = organisations.id and i.publication_status = 'published'
    )
  );
create policy organisations_admin on public.organisations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select (id, name, aliases, actor_type, description) on public.threat_actors to anon;
create policy threat_actors_read on public.threat_actors for select to anon, authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.incidents i
      where i.threat_actor_id = threat_actors.id and i.publication_status = 'published'
    )
  );
create policy threat_actors_admin on public.threat_actors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Source registry: public metadata only (config and errors stay private).
grant select (
  id, slug, name, homepage_url, feed_url, source_type, integration_method, content_kind,
  reliability, enabled, last_fetch_at, last_success_at, last_status
) on public.sources to anon;
create policy sources_read on public.sources for select to anon, authenticated using (true);
create policy sources_admin on public.sources for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Source items: links/titles of reports behind published records. Excerpts and
-- extraction payloads are never exposed to anon.
grant select (id, source_id, url, title, published_at) on public.source_items to anon;
create policy source_items_read on public.source_items for select to anon, authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.incident_sources s
      join public.incidents i on i.id = s.incident_id
      where s.source_item_id = source_items.id and i.publication_status = 'published'
    )
  );
create policy source_items_admin on public.source_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.incident_sources to anon;
create policy incident_sources_read on public.incident_sources for select to anon, authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.incidents i
      where i.id = incident_sources.incident_id and i.publication_status = 'published'
    )
  );
create policy incident_sources_admin on public.incident_sources for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select (id, incident_id, source_item_id, kind, changes, created_at) on public.incident_revisions to anon;
create policy incident_revisions_read on public.incident_revisions for select to anon, authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.incidents i
      where i.id = incident_revisions.incident_id and i.publication_status = 'published'
    )
  );
create policy incident_revisions_admin on public.incident_revisions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.advisories to anon;
create policy advisories_read on public.advisories for select to anon, authenticated
  using (publication_status = 'published' or public.is_admin());
create policy advisories_admin on public.advisories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.briefings to anon;
create policy briefings_read on public.briefings for select to anon, authenticated
  using (status = 'published' or public.is_admin());
create policy briefings_admin on public.briefings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Operational data: administrators only.
create policy ingestion_runs_admin on public.ingestion_runs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy ingestion_logs_admin on public.ingestion_logs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy admin_users_read on public.admin_users for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Public views (security_invoker: RLS of the querying role applies)
-- ---------------------------------------------------------------------------
create view public.incident_feed
with (security_invoker = true) as
select
  i.id,
  i.public_id,
  lower(i.public_id) || '-' || left(public.slugify(o.name), 60) as slug,
  i.organisation_id,
  o.name                                   as organisation_name,
  o.organisation_type,
  i.industry_slug,
  ind.name                                 as industry_name,
  i.country_code,
  c.name                                   as country_name,
  c.region                                 as region,
  i.city,
  i.attack_date,
  i.attack_date_precision,
  i.reported_date,
  i.created_at,
  i.updated_at,
  i.category,
  i.secondary_categories,
  i.description,
  i.threat_actor_id,
  t.name                                   as threat_actor_name,
  i.attribution_basis,
  i.affected_count,
  i.affected_count_note,
  i.financial_impact_usd,
  i.financial_impact_note,
  i.data_compromised,
  i.severity,
  case i.severity when 'critical' then 4 when 'high' then 3 when 'medium' then 2 when 'low' then 1 else 0 end as severity_rank,
  i.verification_status,
  i.incident_status,
  i.search_text,
  ps.url                                   as primary_source_url,
  ps.title                                 as primary_source_title,
  ps.source_name                           as primary_source_name,
  (select count(*) from public.incident_sources s2 where s2.incident_id = i.id)::int as source_count
from public.incidents i
join public.organisations o on o.id = i.organisation_id
left join public.industries ind on ind.slug = i.industry_slug
left join public.countries c on c.code = i.country_code
left join public.threat_actors t on t.id = i.threat_actor_id
left join lateral (
  select si.url, si.title, src.name as source_name
  from public.incident_sources s
  join public.source_items si on si.id = s.source_item_id
  join public.sources src on src.id = si.source_id
  where s.incident_id = i.id
  order by (s.role = 'primary') desc, si.published_at asc nulls last
  limit 1
) ps on true
where i.publication_status = 'published'
  and exists (select 1 from public.incident_sources s3 where s3.incident_id = i.id);

create view public.incident_source_links
with (security_invoker = true) as
select
  s.incident_id,
  s.source_item_id,
  s.role,
  s.added_at,
  si.url,
  si.title,
  si.published_at,
  src.name          as publication,
  src.slug          as source_slug,
  src.source_type,
  src.homepage_url  as source_homepage
from public.incident_sources s
join public.source_items si on si.id = s.source_item_id
join public.sources src on src.id = si.source_id;

create view public.advisory_feed
with (security_invoker = true) as
select
  a.id, a.external_id, a.kind, a.title, a.summary, a.url, a.published_date, a.cve_ids,
  a.vendor, a.product, a.cvss_score, a.severity, a.exploited_in_wild, a.ransomware_use,
  a.remediation_due, a.created_at, a.updated_at,
  src.name as source_name, src.slug as source_slug
from public.advisories a
left join public.sources src on src.id = a.source_id
where a.publication_status = 'published';

create view public.incident_revision_feed
with (security_invoker = true) as
select r.id, r.incident_id, r.kind, r.changes, r.created_at, si.url as source_url, si.title as source_title
from public.incident_revisions r
left join public.source_items si on si.id = r.source_item_id;

grant select on public.incident_feed, public.incident_source_links, public.advisory_feed, public.incident_revision_feed
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public RPCs
-- ---------------------------------------------------------------------------

-- Compact index of every published incident. Powers the cyber cloud, map,
-- trend charts and analytics. Returned as column-oriented JSON to keep payloads
-- small: {"columns": [...], "rows": [[...], ...]}.
create or replace function public.incident_index()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'generated_at', now(),
    'columns', jsonb_build_array(
      'public_id', 'slug', 'organisation', 'organisation_id', 'country', 'industry', 'category',
      'reported', 'attack', 'severity', 'verification', 'affected', 'financial', 'actor', 'added'
    ),
    'rows', coalesce(jsonb_agg(jsonb_build_array(
      i.public_id,
      lower(i.public_id) || '-' || left(public.slugify(o.name), 60),
      o.name,
      o.id,
      i.country_code,
      i.industry_slug,
      i.category,
      i.reported_date,
      i.attack_date,
      i.severity,
      i.verification_status,
      i.affected_count,
      i.financial_impact_usd,
      t.name,
      i.created_at::date
    ) order by i.reported_date desc, i.public_id desc), '[]'::jsonb)
  )
  from public.incidents i
  join public.organisations o on o.id = i.organisation_id
  left join public.threat_actors t on t.id = i.threat_actor_id
  where i.publication_status = 'published'
    and exists (select 1 from public.incident_sources s where s.incident_id = i.id);
$$;

-- Headline numbers and freshness for the homepage and navigation.
create or replace function public.get_site_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with pub as (
    select i.* from public.incidents i
    where i.publication_status = 'published'
      and exists (select 1 from public.incident_sources s where s.incident_id = i.id)
  ),
  last_ok as (
    select r.finished_at, r.status from public.ingestion_runs r
    where r.status in ('succeeded', 'partial') and r.finished_at is not null
    order by r.finished_at desc limit 1
  ),
  last_any as (
    select r.started_at, r.status, r.stage from public.ingestion_runs r
    order by r.started_at desc limit 1
  )
  select jsonb_build_object(
    'last_refreshed_at', (select finished_at from last_ok),
    'last_refresh_status', (select status from last_ok),
    'last_run_started_at', (select started_at from last_any),
    'last_run_status', (select status from last_any),
    'total_incidents', (select count(*) from pub),
    'incidents_this_month', (select count(*) from pub where reported_date >= date_trunc('month', now())::date),
    'countries_affected', (select count(distinct country_code) from pub where country_code is not null),
    'organisations', (select count(distinct organisation_id) from pub),
    'advisories', (select count(*) from public.advisories a where a.publication_status = 'published'),
    'active_sources', (select count(*) from public.sources s where s.enabled and s.adapter <> 'manual'),
    'latest_briefing_date', (select max(edition_date) from public.briefings b where b.status = 'published'),
    'first_reported_date', (select min(reported_date) from pub)
  );
$$;

grant execute on function public.incident_index() to anon, authenticated;
grant execute on function public.get_site_status() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pipeline / admin RPCs
-- ---------------------------------------------------------------------------
create or replace function public.request_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
$$;

-- Fuzzy organisation lookup used by deduplication.
create or replace function public.match_organisations(p_name text, p_limit integer default 5)
returns table (id uuid, name text, normalized_name text, country_code char(2), industry_slug text, similarity real)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.request_role() <> 'service_role' and not public.is_admin() then
    raise exception 'not authorised';
  end if;
  return query
    select o.id, o.name, o.normalized_name, o.country_code, o.industry_slug,
           greatest(
             extensions.similarity(o.normalized_name, public.normalize_name(p_name)),
             case when public.normalize_name(p_name) = any (select public.normalize_name(a) from unnest(o.aliases) a) then 1.0 else 0 end
           )::real as similarity
    from public.organisations o
    where o.normalized_name operator(extensions.%) public.normalize_name(p_name)
       or o.normalized_name = public.normalize_name(p_name)
       or public.normalize_name(p_name) = any (select public.normalize_name(a) from unnest(o.aliases) a)
    order by similarity desc
    limit greatest(1, least(p_limit, 25));
end;
$$;

-- Merge a duplicate incident into a target incident. Moves source links, fills
-- missing fields on the target and records the merge in the revision history.
create or replace function public.merge_incidents(p_target uuid, p_duplicate uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.incidents;
  d public.incidents;
  v_changes jsonb := '{}'::jsonb;
begin
  if public.request_role() <> 'service_role' and not public.is_admin() then
    raise exception 'not authorised';
  end if;
  if p_target = p_duplicate then
    raise exception 'cannot merge an incident into itself';
  end if;

  select * into t from public.incidents where id = p_target for update;
  select * into d from public.incidents where id = p_duplicate for update;
  if t.id is null or d.id is null then
    raise exception 'incident not found';
  end if;

  insert into public.incident_sources (incident_id, source_item_id, role)
  select p_target, s.source_item_id, 'additional'
  from public.incident_sources s where s.incident_id = p_duplicate
  on conflict do nothing;

  if t.attack_date is null and d.attack_date is not null and d.attack_date <= t.reported_date then
    v_changes := v_changes || jsonb_build_object('attack_date', d.attack_date);
  end if;
  if t.threat_actor_id is null and d.threat_actor_id is not null then
    v_changes := v_changes || jsonb_build_object('threat_actor_id', d.threat_actor_id);
  end if;
  if coalesce(d.affected_count, -1) > coalesce(t.affected_count, -1) then
    v_changes := v_changes || jsonb_build_object('affected_count', d.affected_count);
  end if;
  if t.financial_impact_usd is null and d.financial_impact_usd is not null then
    v_changes := v_changes || jsonb_build_object('financial_impact_usd', d.financial_impact_usd);
  end if;

  update public.incidents set
    attack_date          = case when attack_date is null and d.attack_date is not null and d.attack_date <= reported_date then d.attack_date else attack_date end,
    attack_date_precision= case when attack_date is null and d.attack_date is not null and d.attack_date <= reported_date then d.attack_date_precision else attack_date_precision end,
    threat_actor_id      = coalesce(threat_actor_id, d.threat_actor_id),
    attribution_basis    = case when threat_actor_id is null then d.attribution_basis else attribution_basis end,
    affected_count       = greatest(affected_count, d.affected_count),
    financial_impact_usd = coalesce(financial_impact_usd, d.financial_impact_usd),
    data_compromised     = coalesce(data_compromised, d.data_compromised),
    city                 = coalesce(city, d.city),
    verification_status  = case
                             when 'confirmed' in (verification_status, d.verification_status) then 'confirmed'::public.verification_status
                             when 'reported' in (verification_status, d.verification_status) then 'reported'::public.verification_status
                             else 'alleged'::public.verification_status end,
    possible_duplicate_of = case when possible_duplicate_of = p_duplicate then null else possible_duplicate_of end
  where id = p_target;

  update public.incidents set
    publication_status = 'merged',
    merged_into_id = p_target,
    possible_duplicate_of = null
  where id = p_duplicate;

  update public.incidents set possible_duplicate_of = null where possible_duplicate_of = p_duplicate;

  insert into public.incident_revisions (incident_id, changed_by, kind, changes)
  values (p_target, auth.uid(), 'merged', jsonb_build_object('merged_incident', d.public_id) || v_changes);

  return p_target;
end;
$$;

revoke execute on function public.match_organisations(text, integer) from public, anon;
revoke execute on function public.merge_incidents(uuid, uuid) from public, anon;
grant execute on function public.request_role() to authenticated, service_role;
grant execute on function public.match_organisations(text, integer) to authenticated, service_role;
grant execute on function public.merge_incidents(uuid, uuid) to authenticated, service_role;

-- Atomic counter updates for ingestion runs (parallel workers write concurrently).
create or replace function public.bump_ingestion_run(p_run uuid, p_delta jsonb, p_stage text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.ingestion_runs set
    sources_attempted   = sources_attempted   + coalesce((p_delta ->> 'sources_attempted')::int, 0),
    sources_failed      = sources_failed      + coalesce((p_delta ->> 'sources_failed')::int, 0),
    items_fetched       = items_fetched       + coalesce((p_delta ->> 'items_fetched')::int, 0),
    items_new           = items_new           + coalesce((p_delta ->> 'items_new')::int, 0),
    items_processed     = items_processed     + coalesce((p_delta ->> 'items_processed')::int, 0),
    items_failed        = items_failed        + coalesce((p_delta ->> 'items_failed')::int, 0),
    incidents_created   = incidents_created   + coalesce((p_delta ->> 'incidents_created')::int, 0),
    incidents_updated   = incidents_updated   + coalesce((p_delta ->> 'incidents_updated')::int, 0),
    incidents_queued    = incidents_queued    + coalesce((p_delta ->> 'incidents_queued')::int, 0),
    advisories_upserted = advisories_upserted + coalesce((p_delta ->> 'advisories_upserted')::int, 0),
    llm_calls           = llm_calls           + coalesce((p_delta ->> 'llm_calls')::int, 0),
    continuations       = continuations       + coalesce((p_delta ->> 'continuations')::int, 0),
    stage               = coalesce(p_stage, stage),
    heartbeat_at        = now()
  where id = p_run;
$$;
revoke execute on function public.bump_ingestion_run(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.bump_ingestion_run(uuid, jsonb, text) to service_role;
