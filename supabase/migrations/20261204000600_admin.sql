-- =============================================================================
-- Cyberattacks.fyi — administrator views and RPCs (admin dashboard)
--
-- Everything here requires public.is_admin(). Review actions and edits run as
-- single transactions and record who changed what in incident_revisions.
-- =============================================================================

-- Every incident regardless of publication status, with the context an editor
-- needs. security_invoker: RLS applies, so non-admins only ever see published rows.
create view public.admin_incident_queue
with (security_invoker = true) as
select
  i.id,
  i.public_id,
  lower(i.public_id) || '-' || left(public.slugify(o.name), 60) as slug,
  i.organisation_id,
  o.name                    as organisation_name,
  o.organisation_type,
  i.industry_slug,
  i.country_code,
  i.city,
  i.attack_date,
  i.attack_date_precision,
  i.reported_date,
  i.category,
  i.secondary_categories,
  i.description,
  i.threat_actor_id,
  t.name                    as threat_actor_name,
  i.attribution_basis,
  i.affected_count,
  i.affected_count_note,
  i.financial_impact_usd,
  i.financial_impact_note,
  i.data_compromised,
  i.severity,
  i.verification_status,
  i.incident_status,
  i.publication_status,
  i.review_reason,
  i.possible_duplicate_of,
  d.public_id               as duplicate_public_id,
  dorg.name                 as duplicate_organisation_name,
  d.reported_date           as duplicate_reported_date,
  d.category                as duplicate_category,
  i.merged_into_id,
  m.public_id               as merged_into_public_id,
  i.extraction_confidence,
  i.created_at,
  i.updated_at,
  i.published_at,
  i.verified_at,
  (select count(*) from public.incident_sources s where s.incident_id = i.id)::int as source_count
from public.incidents i
join public.organisations o on o.id = i.organisation_id
left join public.threat_actors t on t.id = i.threat_actor_id
left join public.incidents d on d.id = i.possible_duplicate_of
left join public.organisations dorg on dorg.id = d.organisation_id
left join public.incidents m on m.id = i.merged_into_id;

revoke all on public.admin_incident_queue from anon, authenticated;
grant select on public.admin_incident_queue to authenticated;

-- ---------------------------------------------------------------------------
-- Review actions: publish, reject, unpublish, verify, not_duplicate.
-- ---------------------------------------------------------------------------
create or replace function public.admin_review_incident(p_incident uuid, p_action text, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_status text;
begin
  if not public.is_admin() then
    raise exception 'not authorised';
  end if;

  if p_action = 'publish' then
    update public.incidents set publication_status = 'published', review_reason = null
    where id = p_incident and publication_status in ('pending_review', 'rejected');
    if not found then raise exception 'Only records awaiting review (or rejected) can be published.'; end if;
    insert into public.incident_revisions (incident_id, changed_by, kind, changes)
    values (p_incident, auth.uid(), 'published', '{}'::jsonb);

  elsif p_action = 'reject' then
    update public.incidents set publication_status = 'rejected', review_reason = coalesce(v_note, review_reason)
    where id = p_incident and publication_status in ('pending_review', 'published');
    if not found then raise exception 'Only records awaiting review (or published) can be rejected.'; end if;

  elsif p_action = 'unpublish' then
    update public.incidents set publication_status = 'pending_review',
           review_reason = coalesce(v_note, 'Withdrawn for review by an editor.')
    where id = p_incident and publication_status = 'published';
    if not found then raise exception 'Only published records can be withdrawn.'; end if;

  elsif p_action = 'verify' then
    -- An editor has checked the record against its sources. This does not change
    -- the verification level (confirmed / reported / alleged); edit that field instead.
    update public.incidents set verified_at = now(), verified_by = auth.uid() where id = p_incident;
    if not found then raise exception 'incident not found'; end if;
    insert into public.incident_revisions (incident_id, changed_by, kind, changes)
    values (p_incident, auth.uid(), 'verified', '{}'::jsonb);

  elsif p_action = 'not_duplicate' then
    update public.incidents set possible_duplicate_of = null where id = p_incident;
    if not found then raise exception 'incident not found'; end if;

  else
    raise exception 'unknown review action: %', p_action;
  end if;

  select publication_status::text into v_status from public.incidents where id = p_incident;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Editorial corrections. p_fields holds only the fields that changed, e.g.
--   {"severity": "high", "affected_count": 12000, "threat_actor_name": "Example"}
-- threat_actor_name ('' clears it) is resolved to an existing actor or created;
-- organisation_name / organisation_type update the organisation record.
-- Returns the list of fields that actually changed.
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_incident(p_incident uuid, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed constant text[] := array[
    'industry_slug', 'country_code', 'city', 'attack_date', 'attack_date_precision', 'reported_date',
    'category', 'secondary_categories', 'description', 'attribution_basis', 'affected_count',
    'affected_count_note', 'financial_impact_usd', 'financial_impact_note', 'data_compromised',
    'severity', 'verification_status', 'incident_status'
  ];
  v_old public.incidents;
  v_new public.incidents;
  v_plain jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_actor_name text;
  v_actor_norm text;
  v_actor uuid;
  v_old_actor text;
  v_org public.organisations;
  v_org_name text;
  k text;
begin
  if not public.is_admin() then
    raise exception 'not authorised';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'p_fields must be a JSON object';
  end if;

  select * into v_old from public.incidents where id = p_incident for update;
  if v_old.id is null then
    raise exception 'incident not found';
  end if;

  -- Plain incident fields (allow-listed).
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_plain
  from jsonb_each(p_fields) where key = any (allowed);
  v_new := jsonb_populate_record(v_old, v_plain);

  -- Threat actor by name.
  if p_fields ? 'threat_actor_name' then
    v_actor_name := nullif(trim(coalesce(p_fields ->> 'threat_actor_name', '')), '');
    if v_actor_name is null then
      v_new.threat_actor_id := null;
      v_new.attribution_basis := null;
    else
      v_actor_norm := coalesce(nullif(public.normalize_name(v_actor_name), ''), lower(v_actor_name));
      select id into v_actor from public.threat_actors where normalized_name = v_actor_norm;
      if v_actor is null then
        insert into public.threat_actors (name, normalized_name, actor_type)
        values (v_actor_name, v_actor_norm, 'unknown') returning id into v_actor;
      end if;
      v_new.threat_actor_id := v_actor;
      if v_new.attribution_basis is null then
        v_new.attribution_basis := 'reported';
      end if;
    end if;
  end if;

  -- Diff (values are public: they describe the record itself).
  foreach k in array allowed loop
    if (to_jsonb(v_old) -> k) is distinct from (to_jsonb(v_new) -> k) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(v_old) -> k, 'to', to_jsonb(v_new) -> k));
    end if;
  end loop;
  if v_old.threat_actor_id is distinct from v_new.threat_actor_id then
    select name into v_old_actor from public.threat_actors where id = v_old.threat_actor_id;
    v_changes := v_changes || jsonb_build_object('threat_actor', jsonb_build_object('from', v_old_actor, 'to', v_actor_name));
  end if;

  if v_changes <> '{}'::jsonb then
    update public.incidents set
      industry_slug         = v_new.industry_slug,
      country_code          = v_new.country_code,
      city                  = v_new.city,
      attack_date           = v_new.attack_date,
      attack_date_precision = case when v_new.attack_date is null then null else coalesce(v_new.attack_date_precision, 'day') end,
      reported_date         = v_new.reported_date,
      category              = v_new.category,
      secondary_categories  = coalesce(v_new.secondary_categories, '{}'),
      description           = v_new.description,
      threat_actor_id       = v_new.threat_actor_id,
      attribution_basis     = v_new.attribution_basis,
      affected_count        = v_new.affected_count,
      affected_count_note   = v_new.affected_count_note,
      financial_impact_usd  = v_new.financial_impact_usd,
      financial_impact_note = v_new.financial_impact_note,
      data_compromised      = v_new.data_compromised,
      severity              = v_new.severity,
      verification_status   = v_new.verification_status,
      incident_status       = v_new.incident_status,
      verified_at           = case when v_changes ? 'verification_status' then now() else verified_at end,
      verified_by           = case when v_changes ? 'verification_status' then auth.uid() else verified_by end
    where id = p_incident;
  end if;

  -- Organisation (renames apply to every incident of that organisation).
  if p_fields ? 'organisation_name' or p_fields ? 'organisation_type' then
    select * into v_org from public.organisations where id = v_old.organisation_id for update;
    v_org_name := coalesce(nullif(trim(coalesce(p_fields ->> 'organisation_name', '')), ''), v_org.name);
    if v_org_name is distinct from v_org.name then
      v_changes := v_changes || jsonb_build_object('organisation', jsonb_build_object('from', v_org.name, 'to', v_org_name));
    end if;
    if p_fields ? 'organisation_type' and (p_fields ->> 'organisation_type') is distinct from v_org.organisation_type::text then
      v_changes := v_changes || jsonb_build_object('organisation_type', jsonb_build_object('from', v_org.organisation_type, 'to', p_fields ->> 'organisation_type'));
    end if;
    update public.organisations set
      name = v_org_name,
      normalized_name = coalesce(nullif(public.normalize_name(v_org_name), ''), lower(v_org_name)),
      organisation_type = coalesce((p_fields ->> 'organisation_type')::public.organisation_type, organisation_type)
    where id = v_org.id
      and (name is distinct from v_org_name
           or (p_fields ? 'organisation_type' and organisation_type::text is distinct from p_fields ->> 'organisation_type'));
  end if;

  if v_changes <> '{}'::jsonb then
    insert into public.incident_revisions (incident_id, changed_by, kind, changes)
    values (p_incident, auth.uid(), 'edited', v_changes);
  end if;

  return coalesce((select jsonb_agg(key) from jsonb_object_keys(v_changes) key), '[]'::jsonb);
end;
$$;

revoke execute on function public.admin_review_incident(uuid, text, text) from public, anon;
revoke execute on function public.admin_update_incident(uuid, jsonb) from public, anon;
grant execute on function public.admin_review_incident(uuid, text, text) to authenticated, service_role;
grant execute on function public.admin_update_incident(uuid, jsonb) to authenticated, service_role;
