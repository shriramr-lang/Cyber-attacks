-- =============================================================================
-- Reference data: industries and the initial source registry.
-- This is configuration, not incident data. No incidents are seeded — every
-- incident in the database comes from the ingestion pipeline or an admin, with
-- at least one traceable source.
-- =============================================================================

insert into public.industries (slug, name, sort_order) values
  ('government',               'Government & public sector',     1),
  ('healthcare',               'Healthcare',                     2),
  ('education',                'Education & research',           3),
  ('financial-services',       'Financial services & insurance', 4),
  ('technology',               'Technology & software',          5),
  ('telecommunications',       'Telecommunications',             6),
  ('retail',                   'Retail & e-commerce',            7),
  ('manufacturing',            'Manufacturing & industrial',     8),
  ('energy',                   'Energy & utilities',             9),
  ('transportation',           'Transportation & logistics',     10),
  ('media',                    'Media, entertainment & gaming',  11),
  ('hospitality',              'Hospitality & travel',           12),
  ('professional-services',    'Legal & professional services',  13),
  ('construction-real-estate', 'Construction & real estate',     14),
  ('defence',                  'Defence & aerospace',            15),
  ('non-profit',               'Non-profit & NGOs',              16),
  ('food-agriculture',         'Food & agriculture',             17),
  ('pharmaceuticals',          'Pharmaceuticals & biotech',      18),
  ('crypto',                   'Cryptocurrency & Web3',          19),
  ('automotive',               'Automotive',                     20),
  ('other',                    'Other',                          99)
on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order;

-- Source registry. Sources can be added, edited or disabled from the admin
-- dashboard without redeploying. Adapters live in supabase/functions/_shared/adapters.
insert into public.sources
  (slug, name, homepage_url, feed_url, source_type, integration_method, adapter, content_kind, reliability, enabled, auto_publish, config, notes)
values
  -- Cybersecurity publications (RSS) -> LLM extraction
  ('the-record', 'The Record by Recorded Future', 'https://therecord.media', 'https://therecord.media/feed',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('bleepingcomputer', 'BleepingComputer', 'https://www.bleepingcomputer.com', 'https://www.bleepingcomputer.com/feed/',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('krebs-on-security', 'Krebs on Security', 'https://krebsonsecurity.com', 'https://krebsonsecurity.com/feed/',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('securityweek', 'SecurityWeek', 'https://www.securityweek.com', 'https://www.securityweek.com/feed/',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('dark-reading', 'Dark Reading', 'https://www.darkreading.com', 'https://www.darkreading.com/rss.xml',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('cyberscoop', 'CyberScoop', 'https://cyberscoop.com', 'https://cyberscoop.com/feed/',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}', null),
  ('hipaa-journal', 'The HIPAA Journal', 'https://www.hipaajournal.com', 'https://www.hipaajournal.com/feed/',
   'publication', 'rss', 'rss', 'incidents', 'high', true, true, '{}',
   'Healthcare breach reporting, frequently based on HHS OCR and state attorney general notifications.'),
  ('databreaches-net', 'DataBreaches.net', 'https://databreaches.net', 'https://databreaches.net/feed/',
   'publication', 'rss', 'rss', 'incidents', 'medium', true, false, '{}',
   'Covers many threat-actor claims; incidents are queued for review.'),
  ('the-hacker-news', 'The Hacker News', 'https://thehackernews.com', 'https://feeds.feedburner.com/TheHackersNews',
   'publication', 'rss', 'rss', 'mixed', 'medium', true, false, '{}', null),

  -- Government and official sources
  ('cisa-advisories', 'CISA Cybersecurity Advisories', 'https://www.cisa.gov/news-events/cybersecurity-advisories',
   'https://www.cisa.gov/cybersecurity-advisories/all.xml',
   'government', 'rss', 'rss', 'advisories', 'high', true, false, '{}',
   'Advisories and alerts. Stored in the advisories section, never as incidents.'),
  ('cisa-kev', 'CISA Known Exploited Vulnerabilities', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
   'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
   'government', 'json_api', 'cisa_kev', 'advisories', 'high', true, false, '{"lookback_days": 30}',
   'Vulnerabilities known to be exploited in the wild. Stored as vulnerabilities, not attacks.'),
  ('nist-nvd', 'NIST National Vulnerability Database', 'https://nvd.nist.gov',
   'https://services.nvd.nist.gov/rest/json/cves/2.0',
   'government', 'json_api', 'nvd', 'advisories', 'high', true, false, '{"lookback_days": 2, "min_severity": "CRITICAL"}',
   'Only critical-severity CVEs are stored. Optional NVD_API_KEY raises rate limits.'),
  ('ncsc-uk', 'UK National Cyber Security Centre', 'https://www.ncsc.gov.uk',
   'https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml',
   'government', 'rss', 'rss', 'mixed', 'high', true, false, '{}', null),
  ('cert-in', 'CERT-In (Indian Computer Emergency Response Team)', 'https://www.cert-in.org.in', null,
   'government', 'manual', 'manual', 'advisories', 'high', false, false, '{}',
   'CERT-In does not publish a machine-readable feed. Monitor manually and add records through the admin dashboard.'),
  ('sec-edgar-8k', 'SEC EDGAR — Form 8-K Item 1.05 disclosures', 'https://www.sec.gov/edgar/search/',
   'https://efts.sec.gov/LATEST/search-index',
   'company_disclosure', 'json_api', 'sec_8k', 'incidents', 'high', false, true, '{"lookback_days": 3}',
   'Official material cybersecurity incident disclosures by US-listed companies. Requires the SEC_USER_AGENT secret (SEC fair-access policy: identify yourself with a contact email) before enabling.'),

  -- Threat intelligence
  ('ransomware-live', 'Ransomware.live (leak-site claims)', 'https://www.ransomware.live',
   'https://api.ransomware.live/v2/recentvictims',
   'threat_intel', 'json_api', 'ransomware_live', 'incidents', 'low', false, false, '{"max_items": 100}',
   'Victim claims posted on ransomware leak sites. Claims are recorded as alleged and always queued for review. Check the API terms of use before enabling.'),

  -- Records entered by administrators
  ('manual', 'Manual submissions', 'https://cyberattacks.fyi', null,
   'database', 'manual', 'manual', 'incidents', 'high', true, false, '{}',
   'Source links added by administrators. Not fetched automatically.')
on conflict (slug) do nothing;
