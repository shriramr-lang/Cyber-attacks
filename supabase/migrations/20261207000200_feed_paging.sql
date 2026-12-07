-- =============================================================================
-- Archive paging for feeds that support it. Used only by one-off backfill runs
-- (ingest with a "backfill" body); the daily run always reads the newest page.
--   wordpress: <feed_url>?paged=N
--   blogger:   <paging_url>?start-index=..&max-results=25
-- Other feeds only serve their latest items and are read as usual.
-- =============================================================================

update public.sources set config = config || '{"paging": "wordpress"}'::jsonb
where slug in ('krebs-on-security', 'securityweek', 'cyberscoop', 'hipaa-journal', 'databreaches-net');

update public.sources
set config = config || '{"paging": "blogger", "paging_url": "https://thehackernews.com/feeds/posts/default"}'::jsonb
where slug = 'the-hacker-news';
