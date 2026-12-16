/**
 * Cyberattacks.fyi: the Google Sheet backend.
 *
 * Paste this file into the spreadsheet's Apps Script editor (Extensions >
 * Apps Script), set WRITE_KEY below, run setup() once, then deploy it as a
 * web app (Execute as: Me, Who has access: Anyone). See sheet/README.md.
 *
 * What it does:
 *   - collect()  fetches the feeds listed in the "feeds" tab every morning:
 *                news articles go to the "queue" tab, CISA KEV and NVD entries
 *                go straight to "advisories".
 *   - doPost()   is the write API for the daily Claude scheduled task. It
 *                hands out queued articles (next_batch), takes one extraction
 *                result per article (submit), validates every field and
 *                creates or updates incidents. enrich_batch / enrich add the
 *                technical analysis (how, why, response) to records that lack
 *                it, from their source articles. records / revise let an
 *                editorial pass read and rewrite the text of stored records;
 *                set_status publishes, holds or rejects a record on an editor's say.
 *                feeds / preview_feed / backfill add sources, try a feed
 *                before adding it, and queue older articles from a feed's
 *                archive pages. Every call needs WRITE_KEY.
 *   - doGet()    is the read API for the website. It only ever returns
 *                published incidents and briefings, never the queue.
 *
 * Editors work in the sheet itself: set an incident's status to "published",
 * "review" or "rejected"; the website follows within a few minutes.
 */

// A long random value. The daily Claude task sends it with every write.
// Keep it private: anyone who has it and the web app URL can add rows.
const WRITE_KEY = '';

const SETTINGS = {
  autoPublishMinConfidence: 0.75,
  duplicateWindowDays: 45,
  recentDays: 120,
  leaseMinutes: 60,
  maxText: 8000,
  // Feeds that only carry a short summary: the article page itself is fetched for the full text.
  minFeedText: 1500,
  maxArticleText: 12000,
  maxBatch: 25,
  maxEnrichBatch: 10,
  feedMaxAgeDays: 14,
  userAgent: 'CyberattacksFYI/1.0 (+https://cyberattacks-fyi.vercel.app/methodology)',
};

const TABS = {
  incidents: ['public_id', 'status', 'review_note', 'reported_date', 'organisation', 'organisation_type', 'industry', 'country',
    'city', 'category', 'secondary_categories', 'attack_date', 'attack_date_precision', 'description', 'threat_actor',
    'threat_actor_type', 'attribution_basis', 'affected_count', 'affected_count_note', 'financial_impact_usd',
    'financial_impact_note', 'data_compromised', 'severity', 'verification', 'incident_status', 'confidence',
    'initial_access', 'exploited_cves', 'affected_technology', 'how_it_happened', 'root_cause', 'response', 'discovered_date',
    'created_at', 'updated_at', 'enriched_at', 'enrich_lease_until'],
  links: ['public_id', 'role', 'url', 'title', 'publication', 'source', 'published_at', 'added_at'],
  queue: ['url', 'source', 'publication', 'title', 'published_at', 'status', 'classification', 'result', 'text', 'added_at',
    'processed_at', 'lease_until'],
  advisories: ['external_id', 'kind', 'title', 'summary', 'url', 'published_date', 'cve_ids', 'vendor', 'product', 'cvss_score',
    'severity', 'exploited_in_wild', 'ransomware_use', 'remediation_due', 'source'],
  briefings: ['edition_date', 'status', 'title', 'summary', 'items_json', 'generated_at'],
  feeds: ['slug', 'name', 'type', 'feed_url', 'homepage_url', 'source_type', 'content_kind', 'reliability', 'auto_publish',
    'enabled', 'max_age_days', 'last_fetch_at', 'last_status', 'last_error', 'items_total'],
  runs: ['started_at', 'finished_at', 'status', 'summary'],
};

const ENUMS = {
  classification: ['confirmed_attack', 'reported_attack', 'alleged_attack', 'vulnerability', 'advisory', 'potential_threat',
    'non_malicious_incident', 'not_relevant'],
  category: ['ransomware', 'data_breach', 'phishing', 'ddos', 'malware', 'business_email_compromise', 'supply_chain',
    'insider_threat', 'cloud_compromise', 'espionage', 'other'],
  organisationType: ['company', 'government', 'public_institution', 'non_profit', 'individual', 'other', 'unknown'],
  industry: ['government', 'healthcare', 'education', 'financial-services', 'technology', 'telecommunications', 'retail',
    'manufacturing', 'energy', 'transportation', 'media', 'hospitality', 'professional-services', 'construction-real-estate',
    'defence', 'non-profit', 'food-agriculture', 'pharmaceuticals', 'crypto', 'automotive', 'other'],
  actorType: ['ransomware_group', 'state_linked', 'hacktivist', 'cybercriminal', 'insider', 'unknown'],
  attribution: ['claimed_by_actor', 'attributed_by_authorities', 'attributed_by_researchers', 'attributed_by_victim', 'reported'],
  severity: ['critical', 'high', 'medium', 'low', 'unknown'],
  incidentStatus: ['ongoing', 'under_investigation', 'contained', 'resolved', 'unknown'],
  precision: ['day', 'month', 'year'],
  initialAccess: ['phishing', 'stolen_credentials', 'exploited_vulnerability', 'third_party', 'misconfiguration', 'brute_force',
    'social_engineering', 'insider', 'malicious_software', 'other'],
};
const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };
const VERIFICATION_RANK = { alleged: 0, reported: 1, confirmed: 2 };
const VERIFICATION_BY_CLASS = { confirmed_attack: 'confirmed', reported_attack: 'reported', alleged_attack: 'alleged' };

// ===========================================================================
// Entry points
// ===========================================================================

/** Read API for the website: ?view=site | advisories | status. Published data only. */
function doGet(e) {
  const view = (e && e.parameter && e.parameter.view) || 'status';
  try {
    if (view === 'site') return json_(siteView_());
    if (view === 'advisories') return json_({ generated_at: nowIso_(), advisories: readTable_('advisories').rows.map(advisoryOut_) });
    if (view === 'status') return json_(statusView_());
    return json_({ error: 'unknown view' });
  } catch (err) {
    return json_({ error: String((err && err.message) || err) });
  }
}

/** Write API for the daily Claude task. Body: {"key": WRITE_KEY, "action": "...", ...}. */
function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ error: 'The request body must be JSON.' });
  }
  if (!WRITE_KEY || WRITE_KEY.length < 24) return json_({ error: 'WRITE_KEY is not set in the script.' });
  if (!body || body.key !== WRITE_KEY) return json_({ error: 'unauthorized' });
  // These fetch from the web, so they take the lock only while they write.
  const unlocked = {
    collect: function () { return collectFeeds_(body.slugs); },
    enrich_batch: function () { return enrichBatch_(body.limit); },
    preview_feed: function () { return previewFeed_(body.url, body.page); },
    backfill: function () { return backfill_(body); },
  };
  if (unlocked[body.action]) {
    try { return json_(unlocked[body.action]()); } catch (err) { return json_({ error: String((err && err.message) || err) }); }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    switch (body.action) {
      case 'next_batch': return json_(nextBatch_(body.limit));
      case 'recent': return json_(recentIncidents_(body.days));
      case 'submit': return json_(submit_(body.results));
      case 'enrich': return json_(enrich_(body.results));
      case 'records': return json_(records_(body.offset, body.limit));
      case 'revise': return json_(revise_(body.results));
      case 'set_status': return json_(setStatus_(body.items));
      case 'enqueue': return json_(enqueue_(body.items));
      case 'feeds': return json_(upsertFeeds_(body.items));
      case 'advisories': return json_(upsertAdvisories_(body.items));
      case 'briefing': return json_(saveBriefing_(body));
      case 'run': return json_(saveRun_(body));
      case 'status': return json_(statusView_());
      default: return json_({ error: 'unknown action: ' + body.action });
    }
  } catch (err) {
    return json_({ error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

/** Run once from the editor: creates the tabs and the daily feed fetch. */
// The feeds setup() adds to an empty "feeds" tab. Edit the tab afterwards, not this list.
const DEFAULT_FEEDS = [
  ['bleepingcomputer', 'BleepingComputer', 'rss', 'https://www.bleepingcomputer.com/feed/', 'https://www.bleepingcomputer.com', 'publication', 'incidents', 'high', true],
  ['cyberscoop', 'CyberScoop', 'rss', 'https://cyberscoop.com/feed/', 'https://cyberscoop.com', 'publication', 'incidents', 'high', true],
  ['dark-reading', 'Dark Reading', 'rss', 'https://www.darkreading.com/rss.xml', 'https://www.darkreading.com', 'publication', 'incidents', 'high', true],
  ['databreaches-net', 'DataBreaches.net', 'rss', 'https://databreaches.net/feed/', 'https://databreaches.net', 'publication', 'incidents', 'medium', false],
  ['hipaa-journal', 'The HIPAA Journal', 'rss', 'https://www.hipaajournal.com/feed/', 'https://www.hipaajournal.com', 'publication', 'incidents', 'high', true],
  ['krebs-on-security', 'Krebs on Security', 'rss', 'https://krebsonsecurity.com/feed/', 'https://krebsonsecurity.com', 'publication', 'incidents', 'high', true],
  ['securityweek', 'SecurityWeek', 'rss', 'https://www.securityweek.com/feed/', 'https://www.securityweek.com', 'publication', 'incidents', 'high', true],
  ['the-hacker-news', 'The Hacker News', 'rss', 'https://feeds.feedburner.com/TheHackersNews', 'https://thehackernews.com', 'publication', 'mixed', 'medium', false],
  ['the-record', 'The Record by Recorded Future', 'rss', 'https://therecord.media/feed', 'https://therecord.media', 'publication', 'incidents', 'high', true],
  // Indian sources: most of the feeds above rarely cover attacks on Indian organisations.
  ['medianama-data-breach', 'MediaNama', 'rss', 'https://www.medianama.com/tag/data-breach/feed/', 'https://www.medianama.com', 'publication', 'incidents', 'high', true],
  ['etciso', 'ETCISO', 'rss', 'https://ciso.economictimes.indiatimes.com/rss/recentstories', 'https://ciso.economictimes.indiatimes.com', 'publication', 'incidents', 'high', true],
  ['businessline-infotech', 'BusinessLine', 'rss', 'https://www.thehindubusinessline.com/info-tech/feeder/default.rss', 'https://www.thehindubusinessline.com', 'publication', 'mixed', 'high', true],
  ['thecyberexpress-india', 'The Cyber Express', 'rss', 'https://thecyberexpress.com/?s=India&feed=rss2', 'https://thecyberexpress.com', 'publication', 'incidents', 'medium', false],
  ['medianama-cyberattack', 'MediaNama', 'rss', 'https://www.medianama.com/?s=cyberattack&feed=rss2', 'https://www.medianama.com', 'publication', 'incidents', 'high', true],
  ['medianama-ransomware', 'MediaNama', 'rss', 'https://www.medianama.com/?s=ransomware&feed=rss2', 'https://www.medianama.com', 'publication', 'incidents', 'high', true],
  ['inc42-data-breach', 'Inc42', 'rss', 'https://inc42.com/?s=data+breach&feed=rss2', 'https://inc42.com', 'publication', 'mixed', 'high', true],
  ['inc42-cyberattack', 'Inc42', 'rss', 'https://inc42.com/?s=cyberattack&feed=rss2', 'https://inc42.com', 'publication', 'mixed', 'high', true],
  ['medianama-hacked', 'MediaNama', 'rss', 'https://www.medianama.com/?s=hacked&feed=rss2', 'https://www.medianama.com', 'publication', 'incidents', 'high', true],
  ['thecyberexpress-indian', 'The Cyber Express', 'rss', 'https://thecyberexpress.com/?s=Indian&feed=rss2', 'https://thecyberexpress.com', 'publication', 'incidents', 'medium', false],
  ['ncsc-uk', 'UK National Cyber Security Centre', 'rss', 'https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml', 'https://www.ncsc.gov.uk', 'government', 'mixed', 'high', false],
  ['cisa-advisories', 'CISA Cybersecurity Advisories', 'rss', 'https://www.cisa.gov/cybersecurity-advisories/all.xml', 'https://www.cisa.gov/news-events/cybersecurity-advisories', 'government', 'advisories', 'high', false],
  ['cisa-kev', 'CISA Known Exploited Vulnerabilities', 'cisa_kev', 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', 'government', 'advisories', 'high', false, 30],
  ['nist-nvd', 'NIST National Vulnerability Database', 'nvd', 'https://services.nvd.nist.gov/rest/json/cves/2.0', 'https://nvd.nist.gov', 'government', 'advisories', 'high', false, 2],
];

function setup() {
  Object.keys(TABS).forEach(function (name) { sheet_(name); });
  const feeds = readTable_('feeds');
  if (!feeds.rows.length) {
    appendRows_(feeds, DEFAULT_FEEDS.map(function (d) {
      return { slug: d[0], name: d[1], type: d[2], feed_url: d[3], homepage_url: d[4], source_type: d[5], content_kind: d[6],
        reliability: d[7], auto_publish: d[8], enabled: true, max_age_days: d[9] || '', items_total: 0 };
    }));
  }
  const exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'collect'; });
  if (!exists) ScriptApp.newTrigger('collect').timeBased().everyDays(1).atHour(5).create();
  return 'Setup complete.';
}

/** Fetches every enabled feed. Runs daily from setup()'s trigger, and on demand from the Claude task. */
function collect() { return collectFeeds_(null); }

/** Fetches the enabled feeds, or only those whose slugs are listed. */
function collectFeeds_(slugs) {
  const only = Array.isArray(slugs) && slugs.length ? slugs.map(String) : null;
  const feeds = readTable_('feeds');
  const summary = [];
  feeds.rows.forEach(function (r) {
    const f = r.obj;
    if (!truthy_(f.enabled) || (only && only.indexOf(f.slug) < 0)) return;
    const started = nowIso_();
    let note;
    try {
      let n;
      if (f.type === 'rss') n = collectRss_(f);
      else if (f.type === 'cisa_kev') n = collectKev_(f);
      else if (f.type === 'nvd') n = collectNvd_(f);
      else throw new Error('Unknown feed type "' + f.type + '"');
      note = { ok: true, added: n };
      setCells_(feeds, r.row, { last_fetch_at: started, last_status: 'ok', last_error: '', items_total: Number(f.items_total || 0) + n });
    } catch (err) {
      note = { ok: false, error: String((err && err.message) || err).slice(0, 300) };
      setCells_(feeds, r.row, { last_fetch_at: started, last_status: 'error', last_error: note.error });
    }
    summary.push(Object.assign({ feed: f.slug }, note));
  });
  return { collected_at: nowIso_(), feeds: summary };
}

// ===========================================================================
// Queue: enqueue, next batch, submit
// ===========================================================================

function enqueue_(items) {
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const q = readTable_('queue');
  const seen = {};
  q.rows.forEach(function (r) { seen[r.obj.url] = true; });
  const rows = [];
  let existing = 0;
  items.forEach(function (it) {
    const url = canonicalUrl_(String((it && it.url) || ''));
    if (!/^https?:\/\//.test(url) || !it.title) return;
    if (seen[url]) { existing++; return; }
    seen[url] = true;
    const skipped = it.status === 'skipped';
    rows.push({
      url: url, source: it.source || '', publication: it.publication || '', title: String(it.title).slice(0, 400),
      published_at: isoOrBlank_(it.published_at), status: skipped ? 'skipped' : 'waiting',
      classification: skipped ? 'not_relevant' : '', result: '', text: skipped ? '' : String(it.text || '').slice(0, SETTINGS.maxText),
      added_at: nowIso_(), processed_at: skipped ? nowIso_() : '', lease_until: '',
    });
  });
  appendRows_(q, rows);
  return { added: rows.filter(function (r) { return r.status === 'waiting'; }).length, skipped: rows.filter(function (r) { return r.status === 'skipped'; }).length, already_queued: existing };
}

function waitingRows_(q, now) {
  return q.rows.filter(function (r) {
    return r.obj.status === 'waiting' && (!r.obj.lease_until || r.obj.lease_until < now);
  });
}

function nextBatch_(limit) {
  const n = Math.max(1, Math.min(Number(limit) || 10, SETTINGS.maxBatch));
  const q = readTable_('queue');
  const now = nowIso_();
  const waiting = waitingRows_(q, now).sort(function (a, b) {
    return (a.obj.published_at || '9999').localeCompare(b.obj.published_at || '9999');
  });
  const batch = waiting.slice(0, n);
  const lease = new Date(Date.now() + SETTINGS.leaseMinutes * 60000).toISOString();
  batch.forEach(function (r) { setCells_(q, r.row, { lease_until: lease }); });
  return {
    items: batch.map(function (r) {
      return { url: r.obj.url, publication: r.obj.publication, published: r.obj.published_at || null, title: r.obj.title, text: r.obj.text };
    }),
    remaining_after_this_batch: waiting.length - batch.length,
  };
}

function recentIncidents_(days) {
  const d = Math.max(1, Math.min(Number(days) || SETTINGS.recentDays, 730));
  const since = shiftDate_(todayIso_(), -d);
  return {
    since: since,
    incidents: readTable_('incidents').rows
      .filter(function (r) { return r.obj.status !== 'rejected' && r.obj.reported_date >= since; })
      .map(function (r) {
        const i = r.obj;
        return {
          public_id: i.public_id, status: i.status, organisation: i.organisation, category: i.category, reported_date: i.reported_date,
          attack_date: i.attack_date || null, threat_actor: i.threat_actor || null, verification: i.verification,
          description: String(i.description || '').slice(0, 160),
        };
      }),
  };
}

/**
 * One result per queued article: {url, classification, incidents: [...], advisory}.
 * An incident may carry merge_into: "CA-000123" to add the article to an
 * existing incident instead of creating a new one.
 */
function submit_(results) {
  if (!Array.isArray(results)) throw new Error('results must be an array');
  const q = readTable_('queue');
  const incidents = readTable_('incidents');
  const links = readTable_('links');
  const feeds = feedMap_();
  const today = todayIso_();
  const byUrl = {};
  q.rows.forEach(function (r) { byUrl[r.obj.url] = r; });
  const out = { accepted: 0, rejected: [], created: [], merged: [] };

  results.forEach(function (raw) {
    const url = canonicalUrl_(String((raw && raw.url) || ''));
    const item = byUrl[url];
    const reject = function (reason) { out.rejected.push({ url: url, reason: reason }); };
    if (!item) return reject('not in the queue');
    if (item.obj.status !== 'waiting') return reject('already processed (' + item.obj.status + ')');
    if (ENUMS.classification.indexOf(raw.classification) < 0) return reject('classification must be one of: ' + ENUMS.classification.join(', '));
    if (!Array.isArray(raw.incidents)) return reject('incidents must be an array (empty when there is no named victim)');

    const isAttack = !!VERIFICATION_BY_CLASS[raw.classification];
    const feed = feeds[item.obj.source] || {};
    const fallbackDate = (item.obj.published_at || '').slice(0, 10) || today;
    const drafts = [];
    const dropped = [];
    const editorial = [];
    if (isAttack) {
      raw.incidents.slice(0, 8).forEach(function (candidate) {
        const s = sanitizeIncident_(candidate, today);
        if (s.editorial) editorial.push(s.error);
        else if (s.error) dropped.push(s.error);
        else drafts.push(s.value);
      });
    } else if (raw.incidents.length) {
      dropped.push('incidents ignored for classification ' + raw.classification);
    }
    if (editorial.length) return reject('editorial standard: ' + editorial.join('; ') + '. Rewrite and submit this result again');
    if (isAttack && raw.incidents.length && !drafts.length) return reject('no valid incident: ' + dropped.join('; '));

    const notes = [];
    drafts.forEach(function (draft) {
      draft.verification = VERIFICATION_BY_CLASS[raw.classification];
      draft.reported_date = draft.reported_date || fallbackDate;
      if (draft.attack_date && draft.attack_date > draft.reported_date) { draft.attack_date = ''; draft.attack_date_precision = ''; }
      const target = draft.merge_into ? findIncident_(incidents, draft.merge_into) : null;
      if (target && target.obj.status !== 'rejected') {
        mergeIncident_(incidents, links, target, draft, item.obj, feed);
        out.merged.push(target.obj.public_id);
        notes.push(target.obj.public_id + ' merged');
      } else {
        const created = createIncident_(incidents, links, draft, item.obj, feed);
        out.created.push({ public_id: created.public_id, organisation: created.organisation, status: created.status });
        notes.push(created.public_id + ' ' + created.status);
      }
    });
    if (!isAttack && raw.advisory && (raw.classification === 'vulnerability' || raw.classification === 'advisory')) {
      const a = advisoryFromReport_(raw.advisory, raw.classification, item.obj, feed);
      if (a) { upsertAdvisories_([a]); notes.push('advisory ' + a.external_id); }
    }
    if (dropped.length) notes.push('dropped: ' + dropped.join('; '));
    setCells_(q, item.row, {
      status: 'done', classification: raw.classification, result: notes.join(' | ').slice(0, 1000), text: '',
      processed_at: nowIso_(), lease_until: '',
    });
    out.accepted++;
  });
  out.still_waiting = waitingRows_(readTable_('queue'), nowIso_()).length;
  return out;
}

// ===========================================================================
// Incidents
// ===========================================================================

function str_(v, max) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return max ? s.slice(0, max) : s;
}
function oneOf_(v, list, fallback) { return list.indexOf(v) >= 0 ? v : fallback; }
function date_(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }

/** Validates one extracted incident. Returns {value} or {error}. Mirrors sanitizeResult in the old pipeline. */
function sanitizeIncident_(c, today) {
  if (!c || typeof c !== 'object') return { error: 'incident is not an object' };
  const org = str_(c.organisation_name, 200);
  if (org.length < 2) return { error: 'missing organisation_name' };
  if (/^(unnamed|unknown|undisclosed|an? )/i.test(org)) return { error: 'unnamed victim: ' + org };
  if (ENUMS.category.indexOf(c.category) < 0) return { error: 'invalid category for ' + org };
  const description = str_(c.description, 600);
  if (description.length < 10) return { error: 'description too short for ' + org };

  const v = {
    organisation: org,
    organisation_type: oneOf_(c.organisation_type, ENUMS.organisationType, 'unknown'),
    industry: oneOf_(c.industry, ENUMS.industry, ''),
    country: /^[A-Za-z]{2}$/.test(str_(c.country_code)) ? str_(c.country_code).toUpperCase() : '',
    city: str_(c.city, 120),
    category: c.category,
    secondary_categories: [],
    attack_date: date_(c.attack_date),
    attack_date_precision: oneOf_(c.attack_date_precision, ENUMS.precision, ''),
    reported_date: date_(c.reported_date),
    description: description,
    threat_actor: str_(c.threat_actor, 120),
    threat_actor_type: oneOf_(c.threat_actor_type, ENUMS.actorType, ''),
    attribution_basis: oneOf_(c.attribution_basis, ENUMS.attribution, ''),
    affected_count: Number.isInteger(c.affected_count) && c.affected_count >= 0 && c.affected_count <= 1e10 ? c.affected_count : '',
    affected_count_note: str_(c.affected_count_note, 300),
    financial_impact_usd: typeof c.financial_impact_usd === 'number' && c.financial_impact_usd >= 0 && c.financial_impact_usd <= 1e13 ? c.financial_impact_usd : '',
    financial_impact_note: str_(c.financial_impact_note, 300),
    data_compromised: (Array.isArray(c.data_compromised) ? c.data_compromised : [])
      .map(function (d) { return str_(d, 80); }).filter(function (d) { return d.length >= 2; }).slice(0, 20),
    severity: oneOf_(c.severity, ENUMS.severity, 'unknown'),
    incident_status: oneOf_(c.incident_status, ENUMS.incidentStatus, 'unknown'),
    confidence: typeof c.confidence === 'number' && c.confidence >= 0 && c.confidence <= 1 ? c.confidence : 0.5,
    merge_into: /^CA-\d{6,}$/i.test(str_(c.merge_into)) ? str_(c.merge_into).toUpperCase() : '',
  };
  Object.assign(v, sanitizeTechnical_(c, today));
  const seen = {};
  (Array.isArray(c.secondary_categories) ? c.secondary_categories : []).forEach(function (s) {
    if (ENUMS.category.indexOf(s) >= 0 && s !== v.category && !seen[s]) { seen[s] = true; v.secondary_categories.push(s); }
  });
  // Dates: never in the future, attack date never after the report date.
  if (v.attack_date > today) v.attack_date = '';
  if (v.reported_date > today) v.reported_date = '';
  if (v.attack_date && v.reported_date && v.attack_date > v.reported_date) v.attack_date = '';
  if (!v.attack_date) v.attack_date_precision = '';
  else if (!v.attack_date_precision) v.attack_date_precision = 'day';
  if (v.discovered_date && v.attack_date && v.discovered_date < v.attack_date) v.discovered_date = '';
  // Attribution needs a basis.
  if (!v.threat_actor || !v.attribution_basis) { v.threat_actor = ''; v.threat_actor_type = ''; v.attribution_basis = ''; }
  // Severity floor from disclosed scale (never lowers the assessment).
  if (v.affected_count !== '') {
    if (v.affected_count >= 10000000) v.severity = 'critical';
    else if (v.affected_count >= 100000 && SEVERITY_RANK[v.severity] < SEVERITY_RANK.high) v.severity = 'high';
  }
  const problem = editorialProblem_(v);
  if (problem) return { error: org + ': ' + problem, editorial: true };
  return { value: v };
}

// The written fields of a record. Everything in them follows the editorial standard (sheet/EDITORIAL_STANDARD.md).
const PROSE_FIELDS = ['description', 'affected_count_note', 'financial_impact_note', 'how_it_happened', 'root_cause', 'response'];

/** The one rule of the editorial standard a machine can check: no em or en dashes in prose. Returns a reason, or ''. */
function editorialProblem_(obj, fields) {
  const keys = fields || PROSE_FIELDS;
  for (let n = 0; n < keys.length; n++) {
    const v = obj[keys[n]];
    if (v && /[\u2013\u2014]/.test(String(v))) {
      return keys[n] + ' contains an em or en dash (use a full stop, comma, colon or brackets, and "to" for ranges)';
    }
  }
  return '';
}

/** Like longText_, but keeps paragraph breaks (a response can hold dated updates, one per paragraph). */
function paragraphs_(v, max) {
  const s = String(v === null || v === undefined ? '' : v).split(/\n\s*\n/)
    .map(function (p) { return p.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n\n');
  return s.length < 15 ? '' : truncate_(s, max);
}

/**
 * The technical analysis of an incident: how the attackers got in and what they did, why it was possible, and what was done
 * about it. Every field is optional: the sources often do not say, and a blank is better than a guess.
 */
function sanitizeTechnical_(c, today) {
  const t = {
    initial_access: oneOf_(c.initial_access, ENUMS.initialAccess, ''),
    exploited_cves: extractCves_((Array.isArray(c.exploited_cves) ? c.exploited_cves : []).join(' ')).slice(0, 20),
    affected_technology: uniqueText_((Array.isArray(c.affected_technology) ? c.affected_technology : [])
      .map(function (s) { return str_(s, 80); }).filter(function (s) { return s.length >= 2; })).slice(0, 10),
    how_it_happened: longText_(c.how_it_happened, 900),
    root_cause: longText_(c.root_cause, 500),
    response: longText_(c.response, 900),
    discovered_date: date_(c.discovered_date),
  };
  if (t.discovered_date > today) t.discovered_date = '';
  return t;
}

function longText_(v, max) {
  const s = str_(v).replace(/\s+/g, ' ');
  return s.length < 15 ? '' : truncate_(s, max);
}

function uniqueText_(list) {
  const seen = {};
  return list.filter(function (s) { const k = s.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; });
}

function hasTechnical_(t) {
  return !!(t.initial_access || t.how_it_happened || t.root_cause || t.response || t.discovered_date ||
    splitList_(t.exploited_cves, ',').length || splitList_(t.affected_technology, ';').length);
}

/**
 * What new technical facts add to a stored record. Lists are combined; a description of how it happened or why is kept
 * if the new one is not clearly longer; a new response is added as a dated update, because responses develop over time.
 */
function technicalPatch_(cur, t, asOf) {
  const patch = {};
  if (!cur.initial_access && t.initial_access) patch.initial_access = t.initial_access;
  const cves = splitList_(cur.exploited_cves, ',');
  t.exploited_cves.forEach(function (c) { if (cves.indexOf(c) < 0) cves.push(c); });
  if (cves.length !== splitList_(cur.exploited_cves, ',').length) patch.exploited_cves = cves.slice(0, 20).join(', ');
  const tech = splitList_(cur.affected_technology, ';');
  const techAll = uniqueText_(tech.concat(t.affected_technology)).slice(0, 10);
  if (techAll.length !== tech.length) patch.affected_technology = techAll.join('; ');
  ['how_it_happened', 'root_cause'].forEach(function (k) {
    if (t[k] && (!cur[k] || t[k].length > String(cur[k]).length * 1.2)) patch[k] = t[k];
  });
  if (t.response) {
    const before = String(cur.response || '');
    if (!before) patch.response = t.response;
    else if (before.indexOf(t.response) < 0 && t.response.indexOf(before) < 0) {
      patch.response = truncate_(before + '\n\nUpdate ' + asOf + ': ' + t.response, 2000);
    } else if (t.response.length > before.length) patch.response = t.response;
  }
  if (!cur.discovered_date && t.discovered_date && !(cur.attack_date && t.discovered_date < cur.attack_date)) patch.discovered_date = t.discovered_date;
  return patch;
}

function findIncident_(t, publicId) {
  for (let i = 0; i < t.rows.length; i++) if (String(t.rows[i].obj.public_id).toUpperCase() === publicId) return t.rows[i];
  return null;
}

function nextPublicId_(t) {
  let max = 0;
  t.rows.forEach(function (r) {
    const m = /^CA-(\d+)$/i.exec(String(r.obj.public_id));
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'CA-' + ('00000' + (max + 1)).slice(-Math.max(6, String(max + 1).length));
}

function publicationDecision_(draft, feed) {
  if (draft.verification === 'alleged') return 'Alleged: claimed by a threat actor or an unverified source.';
  if (!truthy_(feed.auto_publish)) return 'Source "' + (feed.name || feed.slug || 'unknown') + '" requires manual review.';
  if (feed.reliability !== 'high') return 'Source reliability is ' + (feed.reliability || 'unknown') + '.';
  if (draft.confidence < SETTINGS.autoPublishMinConfidence) return 'Extraction confidence ' + draft.confidence.toFixed(2) + ' is below ' + SETTINGS.autoPublishMinConfidence + '.';
  return '';
}

function possibleDuplicate_(t, draft) {
  const name = normalizeName_(draft.organisation);
  for (let i = 0; i < t.rows.length; i++) {
    const r = t.rows[i].obj;
    if (r.status === 'rejected' || normalizeName_(r.organisation) !== name) continue;
    if (Math.abs(daysBetween_(r.reported_date, draft.reported_date)) <= SETTINGS.duplicateWindowDays) return r.public_id;
  }
  return '';
}

function createIncident_(incidents, links, draft, item, feed) {
  const dup = possibleDuplicate_(incidents, draft);
  const reason = dup ? 'Possible duplicate of ' + dup + '.' : publicationDecision_(draft, feed);
  const now = nowIso_();
  const row = Object.assign({}, draft, {
    public_id: nextPublicId_(incidents),
    status: reason ? 'review' : 'published',
    review_note: reason,
    secondary_categories: draft.secondary_categories.join(', '),
    data_compromised: draft.data_compromised.join('; '),
    exploited_cves: draft.exploited_cves.join(', '),
    affected_technology: draft.affected_technology.join('; '),
    created_at: now,
    updated_at: now,
  });
  // An analysis that found nothing technical is left for enrich_batch, which reads the full articles.
  row.enriched_at = hasTechnical_(row) ? now : '';
  delete row.merge_into;
  appendRows_(incidents, [row]);
  appendRows_(links, [linkRow_(row.public_id, 'primary', item, feed)]);
  return row;
}

function linkRow_(publicId, role, item, feed) {
  return {
    public_id: publicId, role: role, url: item.url, title: item.title, publication: item.publication || feed.name || '',
    source: item.source || '', published_at: item.published_at || '', added_at: nowIso_(),
  };
}

/** Adds the article to an existing incident and fills in what it adds. */
function mergeIncident_(incidents, links, target, draft, item, feed) {
  const cur = target.obj;
  const linked = links.rows.some(function (r) { return r.obj.public_id === cur.public_id && r.obj.url === item.url; });
  if (!linked) appendRows_(links, [linkRow_(cur.public_id, 'additional', item, feed)]);
  const patch = { updated_at: nowIso_() };
  ['industry', 'country', 'city'].forEach(function (k) { if (!cur[k] && draft[k]) patch[k] = draft[k]; });
  if (!cur.attack_date && draft.attack_date) { patch.attack_date = draft.attack_date; patch.attack_date_precision = draft.attack_date_precision; }
  if (!cur.threat_actor && draft.threat_actor) {
    patch.threat_actor = draft.threat_actor; patch.threat_actor_type = draft.threat_actor_type; patch.attribution_basis = draft.attribution_basis;
  }
  if (draft.affected_count !== '' && (cur.affected_count === '' || Number(draft.affected_count) > Number(cur.affected_count))) {
    patch.affected_count = draft.affected_count; patch.affected_count_note = draft.affected_count_note;
  }
  if (draft.financial_impact_usd !== '' && (cur.financial_impact_usd === '' || Number(draft.financial_impact_usd) > Number(cur.financial_impact_usd))) {
    patch.financial_impact_usd = draft.financial_impact_usd; patch.financial_impact_note = draft.financial_impact_note;
  }
  const data = splitList_(cur.data_compromised, ';');
  draft.data_compromised.forEach(function (d) { if (data.indexOf(d) < 0) data.push(d); });
  patch.data_compromised = data.slice(0, 20).join('; ');
  const cats = splitList_(cur.secondary_categories, ',');
  [draft.category].concat(draft.secondary_categories).forEach(function (c) { if (c !== cur.category && cats.indexOf(c) < 0) cats.push(c); });
  patch.secondary_categories = cats.join(', ');
  if (SEVERITY_RANK[draft.severity] > (SEVERITY_RANK[cur.severity] || 0)) patch.severity = draft.severity;
  Object.assign(patch, technicalPatch_(cur, draft, (item.published_at || '').slice(0, 10) || todayIso_()));
  if (draft.incident_status !== 'unknown') patch.incident_status = draft.incident_status;
  if ((VERIFICATION_RANK[draft.verification] || 0) > (VERIFICATION_RANK[cur.verification] || 0)) {
    patch.verification = draft.verification;
    // An alleged incident now confirmed or reported by a trusted source can go live.
    if (cur.status === 'review' && /^Alleged/.test(String(cur.review_note)) && !publicationDecision_(draft, feed)) {
      patch.status = 'published'; patch.review_note = '';
    }
  }
  setCells_(incidents, target.row, patch);
  Object.assign(cur, patch);
}

// ===========================================================================
// Enrichment: technical analysis for records that lack it
// ===========================================================================

function enrichCandidates_(incidents, now) {
  return incidents.rows.filter(function (r) {
    const i = r.obj;
    return (i.status === 'published' || i.status === 'review') && !i.enriched_at && (!i.enrich_lease_until || i.enrich_lease_until < now);
  });
}

/** Hands out records without a technical analysis, newest first, with the text of their source articles (fetched now). */
function enrichBatch_(limit) {
  const n = Math.max(1, Math.min(Number(limit) || 5, SETTINGS.maxEnrichBatch));
  const picked = withLock_(function () {
    const incidents = readTable_('incidents');
    const now = nowIso_();
    const candidates = enrichCandidates_(incidents, now).sort(function (a, b) {
      return String(b.obj.reported_date).localeCompare(String(a.obj.reported_date));
    });
    const batch = candidates.slice(0, n);
    const lease = new Date(Date.now() + SETTINGS.leaseMinutes * 60000).toISOString();
    batch.forEach(function (r) { setCells_(incidents, r.row, { enrich_lease_until: lease }); });
    const links = readTable_('links').rows.map(function (r) { return r.obj; });
    return {
      remaining: candidates.length - batch.length,
      records: batch.map(function (r) {
        const own = links.filter(function (l) { return l.public_id === r.obj.public_id; })
          .sort(function (a, b) { return (a.role === 'primary' ? 0 : 1) - (b.role === 'primary' ? 0 : 1); }).slice(0, 3);
        return { incident: r.obj, links: own };
      }),
    };
  });
  const urls = [];
  picked.records.forEach(function (p) { p.links.forEach(function (l) { urls.push(l.url); }); });
  const pages = fetchArticles_(urls);
  return {
    records: picked.records.map(function (p) {
      const i = p.incident;
      return {
        public_id: i.public_id, organisation: i.organisation, category: i.category, reported_date: i.reported_date,
        attack_date: i.attack_date || null, description: i.description, threat_actor: i.threat_actor || null,
        sources: p.links.map(function (l) {
          const page = pages[l.url] || { text: '', error: 'not fetched' };
          return { url: l.url, title: l.title, publication: l.publication, published_at: l.published_at || null, text: page.text, fetch_error: page.error || null };
        }),
      };
    }),
    remaining_after_this_batch: picked.remaining,
  };
}

/** Saves technical analyses: {results: [{public_id, initial_access, exploited_cves, ...}]}. A result with nothing found still marks the record as done. */
function enrich_(results) {
  if (!Array.isArray(results)) throw new Error('results must be an array');
  const incidents = readTable_('incidents');
  const today = todayIso_();
  const now = nowIso_();
  const out = { updated: [], nothing_new: [], rejected: [] };
  results.forEach(function (raw) {
    const id = str_(raw && raw.public_id).toUpperCase();
    const row = /^CA-\d{6,}$/.test(id) ? findIncident_(incidents, id) : null;
    if (!row) return out.rejected.push({ public_id: id, reason: 'no such record' });
    const t = sanitizeTechnical_(raw, today);
    const problem = editorialProblem_(t);
    if (problem) return out.rejected.push({ public_id: id, reason: 'editorial standard: ' + problem });
    if (t.discovered_date && row.obj.attack_date && t.discovered_date < row.obj.attack_date) t.discovered_date = '';
    const patch = technicalPatch_(row.obj, t, today);
    const changed = Object.keys(patch).length > 0;
    if (changed) patch.updated_at = now;
    patch.enriched_at = now;
    patch.enrich_lease_until = '';
    setCells_(incidents, row.row, patch);
    (changed ? out.updated : out.nothing_new).push(id);
  });
  out.still_waiting = enrichCandidates_(incidents, now).length;
  return out;
}

// ===========================================================================
// Editorial revision of stored records
// ===========================================================================

/** The written fields of live records (published and in review), in public_id order. Page with {offset, limit}. */
function records_(offset, limit) {
  const all = readTable_('incidents').rows.map(function (r) { return r.obj; })
    .filter(function (i) { return i.status === 'published' || i.status === 'review'; })
    .sort(function (a, b) { return String(a.public_id).localeCompare(String(b.public_id)); });
  const o = Math.max(0, Math.floor(Number(offset) || 0));
  const n = Math.max(1, Math.min(Math.floor(Number(limit) || 50), 100));
  return {
    total: all.length, offset: o,
    records: all.slice(o, o + n).map(function (i) {
      return {
        public_id: i.public_id, status: i.status, organisation: i.organisation, category: i.category, verification: i.verification,
        reported_date: i.reported_date || null, attack_date: i.attack_date || null, threat_actor: i.threat_actor || null,
        description: i.description, affected_count: num_(i.affected_count), affected_count_note: i.affected_count_note || null,
        financial_impact_usd: num_(i.financial_impact_usd), financial_impact_note: i.financial_impact_note || null,
        initial_access: i.initial_access || null, exploited_cves: splitList_(i.exploited_cves, ','),
        affected_technology: splitList_(i.affected_technology, ';'), how_it_happened: i.how_it_happened || null,
        root_cause: i.root_cause || null, response: i.response || null, discovered_date: i.discovered_date || null,
        analysed: !!i.enriched_at,
      };
    }),
  };
}

/**
 * Rewrites or clears the written and technical fields of stored records: {results: [{public_id, <field>: <new value>, ...}]}.
 * Only the fields present change; null, "" or [] clears one. "reenrich": true sends the record back for a new technical
 * analysis. Facts such as dates of the attack, counts and names are not editable here.
 */
function revise_(results) {
  if (!Array.isArray(results)) throw new Error('results must be an array');
  const incidents = readTable_('incidents');
  const today = todayIso_();
  const now = nowIso_();
  const out = { updated: [], unchanged: [], reenrich: [], rejected: [] };
  results.forEach(function (raw) {
    const id = str_(raw && raw.public_id).toUpperCase();
    const row = /^CA-\d{6,}$/.test(id) ? findIncident_(incidents, id) : null;
    const reject = function (reason) { out.rejected.push({ public_id: id, reason: reason }); };
    if (!row) return reject('no such record');
    const has = function (k) { return Object.prototype.hasOwnProperty.call(raw, k); };
    const patch = {};
    if (has('description')) {
      patch.description = str_(raw.description, 600);
      if (patch.description.length < 10) return reject('description too short');
    }
    if (has('affected_count_note')) patch.affected_count_note = str_(raw.affected_count_note, 300);
    if (has('financial_impact_note')) patch.financial_impact_note = str_(raw.financial_impact_note, 300);
    if (has('how_it_happened')) patch.how_it_happened = longText_(raw.how_it_happened, 900);
    if (has('root_cause')) patch.root_cause = longText_(raw.root_cause, 500);
    if (has('response')) patch.response = paragraphs_(raw.response, 2000);
    if (has('initial_access')) patch.initial_access = oneOf_(raw.initial_access, ENUMS.initialAccess, '');
    if (has('exploited_cves')) {
      patch.exploited_cves = extractCves_((Array.isArray(raw.exploited_cves) ? raw.exploited_cves : []).join(' ')).slice(0, 20).join(', ');
    }
    if (has('affected_technology')) {
      patch.affected_technology = uniqueText_((Array.isArray(raw.affected_technology) ? raw.affected_technology : [])
        .map(function (s) { return str_(s, 80); }).filter(function (s) { return s.length >= 2; })).slice(0, 10).join('; ');
    }
    if (has('discovered_date')) {
      let d = date_(raw.discovered_date);
      if (d > today || (d && row.obj.attack_date && d < String(row.obj.attack_date))) d = '';
      patch.discovered_date = d;
    }
    const problem = editorialProblem_(patch);
    if (problem) return reject('editorial standard: ' + problem);
    Object.keys(patch).forEach(function (k) {
      const before = row.obj[k] === null || row.obj[k] === undefined ? '' : String(row.obj[k]);
      if (String(patch[k]) === before) delete patch[k];
    });
    const changed = Object.keys(patch).length > 0;
    if (changed) patch.updated_at = now;
    if (raw.reenrich === true) { patch.enriched_at = ''; patch.enrich_lease_until = ''; out.reenrich.push(id); }
    if (Object.keys(patch).length) setCells_(incidents, row.row, patch);
    (changed ? out.updated : out.unchanged).push(id);
  });
  return out;
}

/**
 * An editor's decision on stored records: {items: [{public_id, status, verification, review_note}]}.
 * status is published, review or rejected; verification (optional) is confirmed, reported or alleged;
 * review_note (optional) replaces the note. Only the fields present change. The scheduled tasks never call
 * this: it is for publishing or rejecting records when an editor says so.
 */
function setStatus_(items) {
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const incidents = readTable_('incidents');
  const out = { updated: [], unchanged: [], rejected: [] };
  items.forEach(function (raw) {
    const id = str_(raw && raw.public_id).toUpperCase();
    const row = /^CA-\d{6,}$/.test(id) ? findIncident_(incidents, id) : null;
    const reject = function (reason) { out.rejected.push({ public_id: id, reason: reason }); };
    if (!row) return reject('no such record');
    const patch = {};
    if (raw.status !== undefined) {
      if (['published', 'review', 'rejected'].indexOf(raw.status) < 0) return reject('status must be published, review or rejected');
      patch.status = raw.status;
    }
    if (raw.verification !== undefined) {
      if (!VERIFICATION_RANK.hasOwnProperty(raw.verification)) return reject('verification must be confirmed, reported or alleged');
      patch.verification = raw.verification;
    }
    if (raw.review_note !== undefined) patch.review_note = str_(raw.review_note, 300);
    const problem = editorialProblem_(patch, ['review_note']);
    if (problem) return reject('editorial standard: ' + problem);
    Object.keys(patch).forEach(function (k) {
      const before = row.obj[k] === null || row.obj[k] === undefined ? '' : String(row.obj[k]);
      if (String(patch[k]) === before) delete patch[k];
    });
    if (!Object.keys(patch).length) return out.unchanged.push(id);
    patch.updated_at = nowIso_();
    setCells_(incidents, row.row, patch);
    out.updated.push(id);
  });
  return out;
}

// ===========================================================================
// Advisories, briefings, runs
// ===========================================================================

function advisoryFromReport_(a, classification, item, feed) {
  if (!a || typeof a !== 'object') return null;
  const cves = (Array.isArray(a.cve_ids) ? a.cve_ids : []).map(function (c) { return String(c).trim().toUpperCase(); })
    .filter(function (c) { return /^CVE-\d{4}-\d{4,7}$/.test(c); });
  if (!cves.length && feed.source_type !== 'government') return null;
  if (cves.length) {
    const existing = readTable_('advisories').rows.some(function (r) {
      return splitList_(r.obj.cve_ids, ',').some(function (c) { return cves.indexOf(c) >= 0; });
    });
    if (existing) return null;
  }
  return {
    external_id: cves.length ? 'report:' + cves[0] : 'report:' + item.url, kind: classification === 'vulnerability' ? 'vulnerability' : 'advisory',
    title: str_(a.title, 400) || item.title, summary: str_(a.summary, 1000), url: item.url,
    published_date: (item.published_at || '').slice(0, 10) || todayIso_(), cve_ids: cves, vendor: str_(a.vendor, 120),
    product: str_(a.product, 200), cvss_score: '', severity: 'unknown', exploited_in_wild: a.exploited_in_wild === true,
    ransomware_use: '', remediation_due: '', source: item.source || '',
  };
}

function upsertAdvisories_(items) {
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const t = readTable_('advisories');
  const byId = {};
  t.rows.forEach(function (r) { byId[r.obj.external_id] = r; });
  const fresh = {};
  let updated = 0;
  items.forEach(function (a) {
    if (!a || !a.external_id || !a.title || !a.url) return;
    const row = Object.assign({}, a, { cve_ids: Array.isArray(a.cve_ids) ? a.cve_ids.join(', ') : str_(a.cve_ids) });
    if (byId[row.external_id]) { setCells_(t, byId[row.external_id].row, row); updated++; }
    else fresh[row.external_id] = row; // a repeated id in one call keeps the last version
  });
  const added = Object.keys(fresh).map(function (k) { return fresh[k]; });
  appendRows_(t, added);
  return { added: added.length, updated: updated };
}

function saveBriefing_(b) {
  if (!date_(b.edition_date) || !str_(b.title) || !Array.isArray(b.items)) throw new Error('briefing needs edition_date, title and items');
  const texts = { title: b.title, summary: b.summary };
  b.items.forEach(function (it, n) {
    ['headline', 'what_happened', 'impact', 'why_noteworthy'].forEach(function (k) { if (it) texts['item ' + (n + 1) + ' ' + k] = it[k]; });
  });
  const problem = editorialProblem_(texts, Object.keys(texts));
  if (problem) throw new Error('editorial standard: ' + problem + '. Rewrite and send the briefing again');
  const t = readTable_('briefings');
  const row = {
    edition_date: b.edition_date, status: b.status === 'draft' ? 'draft' : 'published', title: str_(b.title, 300),
    summary: str_(b.summary, 1500), items_json: JSON.stringify(b.items).slice(0, 45000), generated_at: nowIso_(),
  };
  const existing = t.rows.filter(function (r) { return r.obj.edition_date === b.edition_date; })[0];
  if (existing) setCells_(t, existing.row, row);
  else appendRows_(t, [row]);
  return { saved: b.edition_date };
}

function saveRun_(b) {
  const t = readTable_('runs');
  const row = { started_at: isoOrBlank_(b.started_at) || nowIso_(), finished_at: isoOrBlank_(b.finished_at), status: str_(b.status, 40), summary: str_(b.summary, 2000) };
  const existing = t.rows.filter(function (r) { return r.obj.started_at === row.started_at; })[0];
  if (existing) setCells_(t, existing.row, row);
  else appendRows_(t, [row]);
  return { saved: row.started_at };
}

// ===========================================================================
// Read views
// ===========================================================================

function incidentOut_(i) {
  return {
    public_id: i.public_id, organisation: i.organisation, organisation_type: i.organisation_type || 'unknown', industry: i.industry || null,
    country: i.country || null, city: i.city || null, category: i.category, secondary_categories: splitList_(i.secondary_categories, ','),
    attack_date: i.attack_date || null, attack_date_precision: i.attack_date_precision || null, reported_date: i.reported_date,
    description: i.description, threat_actor: i.threat_actor || null, threat_actor_type: i.threat_actor_type || null,
    attribution_basis: i.attribution_basis || null, affected_count: num_(i.affected_count), affected_count_note: i.affected_count_note || null,
    financial_impact_usd: num_(i.financial_impact_usd), financial_impact_note: i.financial_impact_note || null,
    data_compromised: splitList_(i.data_compromised, ';'), severity: oneOf_(i.severity, ENUMS.severity, 'unknown'),
    verification: oneOf_(i.verification, ['confirmed', 'reported', 'alleged'], 'reported'),
    incident_status: oneOf_(i.incident_status, ENUMS.incidentStatus, 'unknown'), created_at: i.created_at, updated_at: i.updated_at || i.created_at,
    initial_access: oneOf_(i.initial_access, ENUMS.initialAccess, null), exploited_cves: splitList_(i.exploited_cves, ','),
    affected_technology: splitList_(i.affected_technology, ';'), how_it_happened: i.how_it_happened || null, root_cause: i.root_cause || null,
    response: i.response || null, discovered_date: i.discovered_date || null,
  };
}

function advisoryOut_(r) {
  const a = r.obj;
  return {
    external_id: a.external_id, kind: a.kind === 'advisory' ? 'advisory' : 'vulnerability', title: a.title, summary: a.summary || null,
    url: a.url, published_date: a.published_date, cve_ids: splitList_(a.cve_ids, ','), vendor: a.vendor || null, product: a.product || null,
    cvss_score: num_(a.cvss_score), severity: oneOf_(a.severity, ENUMS.severity, 'unknown'), exploited_in_wild: bool_(a.exploited_in_wild),
    ransomware_use: bool_(a.ransomware_use), remediation_due: a.remediation_due || null, source: a.source || null,
  };
}

function feedOut_(f) {
  return {
    slug: f.slug, name: f.name, type: f.type, feed_url: f.feed_url || null, homepage_url: f.homepage_url || f.feed_url || '',
    source_type: f.source_type || 'publication', content_kind: f.content_kind || 'incidents', reliability: f.reliability || 'medium',
    enabled: truthy_(f.enabled), last_fetch_at: f.last_fetch_at || null, last_status: f.last_status || 'never',
  };
}

function siteView_() {
  const published = readTable_('incidents').rows.map(function (r) { return r.obj; })
    .filter(function (i) { return i.status === 'published' && i.public_id && i.organisation && i.reported_date; });
  const ids = {};
  published.forEach(function (i) { ids[i.public_id] = true; });
  return {
    generated_at: nowIso_(),
    incidents: published.map(incidentOut_),
    links: readTable_('links').rows.map(function (r) { return r.obj; }).filter(function (l) { return ids[l.public_id]; }).map(function (l) {
      return { public_id: l.public_id, role: l.role === 'primary' ? 'primary' : 'additional', url: l.url, title: l.title, publication: l.publication, source: l.source, published_at: l.published_at || null, added_at: l.added_at };
    }),
    briefings: readTable_('briefings').rows.map(function (r) { return r.obj; }).filter(function (b) { return b.status === 'published'; }).map(function (b) {
      let items = [];
      try { items = JSON.parse(b.items_json || '[]'); } catch (err) { items = []; }
      return { edition_date: b.edition_date, title: b.title, summary: b.summary, items: items, generated_at: b.generated_at };
    }),
    feeds: readTable_('feeds').rows.map(function (r) { return feedOut_(r.obj); }),
    status: statusView_(),
  };
}

function statusView_() {
  const runs = readTable_('runs').rows.map(function (r) { return r.obj; });
  const last = runs.filter(function (r) { return r.finished_at; }).sort(function (a, b) { return String(b.finished_at).localeCompare(String(a.finished_at)); })[0] || null;
  const queue = readTable_('queue').rows;
  return {
    last_run_finished_at: last ? last.finished_at : null,
    last_run_status: last ? last.status : null,
    last_run_summary: last ? last.summary : null,
    queue_waiting: queue.filter(function (r) { return r.obj.status === 'waiting'; }).length,
  };
}

// ===========================================================================
// Feed collection
// ===========================================================================

const PREFILTER = new RegExp([
  'cyber ?-?attack', 'ransomware', 'breach', 'hack(?:ed|ers?|ing)?\\b', 'compromis', 'stolen', '\\bleak', 'exfiltrat', 'extort',
  'ddos', 'denial[- ]of[- ]service', 'phish', 'malware', 'wiper', 'intrusion', 'unauthori[sz]ed (?:access|party|actor)',
  'threat actor', 'espionage', 'cyber ?incident', 'security incident', 'claims? (?:responsibility|attack)',
  'business email compromise', '\\bbec\\b', 'account takeover', 'infostealer', 'supply[- ]chain attack', 'zero[- ]day',
  'exploit', 'item 1\\.05', 'data theft', 'disrupt', 'outage',
].join('|'), 'i');

function looksRelevant_(title, text) { return PREFILTER.test(title + ' ' + (text || '')); }

function fetchText_(url, accept) {
  const res = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true, followRedirects: true,
    headers: { 'User-Agent': SETTINGS.userAgent, Accept: accept || 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('HTTP ' + code + ' from ' + url);
  return res.getContentText();
}

function collectRss_(f) {
  const maxAge = Number(f.max_age_days) || SETTINGS.feedMaxAgeDays;
  const cutoff = Date.now() - maxAge * 86400000;
  const entries = parseFeed_(fetchText_(f.feed_url)).filter(function (e) {
    return !e.publishedAt || new Date(e.publishedAt).getTime() >= cutoff;
  });
  if (f.content_kind === 'advisories') {
    const items = entries.map(function (e) {
      const summary = truncate_(stripHtml_(e.summaryHtml || e.contentHtml), 600);
      return {
        external_id: 'rss:' + e.url, kind: 'advisory', title: truncate_(e.title, 400), summary: summary, url: e.url,
        published_date: (e.publishedAt || nowIso_()).slice(0, 10), cve_ids: extractCves_(e.title + ' ' + summary), vendor: '',
        product: '', cvss_score: '', severity: 'unknown', exploited_in_wild: '', ransomware_use: '', remediation_due: '', source: f.slug,
      };
    });
    return withLock_(function () { return upsertAdvisories_(items).added; });
  }
  return queueEntries_(f, entries).added;
}

/** Queues feed entries: irrelevant ones as skipped, and short ones with their article page fetched. */
function queueEntries_(f, entries) {
  const items = entries.map(function (e) {
    const summary = stripHtml_(e.summaryHtml);
    const content = stripHtml_(e.contentHtml);
    // Keep the summary too: feeds often put facts there that the full text leaves out.
    const body = content && summary && content.indexOf(summary) === -1 ? summary + '\n\n' + content : (content || summary);
    const relevant = looksRelevant_(e.title, body);
    return {
      url: e.url, source: f.slug, publication: f.name, title: e.title, published_at: e.publishedAt,
      text: body, status: relevant ? 'waiting' : 'skipped',
    };
  });
  // Many feeds carry only a teaser: fetch the article itself for new items, so the analysis can say how and why it happened.
  const queued = {};
  readTable_('queue').rows.forEach(function (r) { queued[r.obj.url] = true; });
  const short = items.filter(function (it) {
    return it.status === 'waiting' && !queued[canonicalUrl_(it.url)] && it.text.length < SETTINGS.minFeedText;
  });
  const pages = fetchArticles_(short.map(function (it) { return it.url; }));
  items.forEach(function (it) {
    const page = pages[it.url];
    if (page && page.text.length > it.text.length) it.text = it.text && page.text.indexOf(it.text.slice(0, 80)) < 0 ? it.text + '\n\n' + page.text : page.text;
    it.text = truncate_(it.text, SETTINGS.maxText);
  });
  return withLock_(function () { return enqueue_(items); });
}

/** Page n of a feed, for feeds (such as WordPress) that take ?paged=n. */
function pagedUrl_(url, n) {
  return n > 1 ? url + (url.indexOf('?') >= 0 ? '&' : '?') + 'paged=' + n : url;
}

/** Fetches a feed without queueing anything, to judge whether it is worth adding. */
function previewFeed_(url, page) {
  url = String(url || '');
  if (!/^https:\/\//.test(url)) throw new Error('url must start with https://');
  const res = UrlFetchApp.fetch(pagedUrl_(url, Math.max(1, Math.floor(Number(page) || 1))), {
    muteHttpExceptions: true, followRedirects: true,
    headers: { 'User-Agent': SETTINGS.userAgent, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) return { ok: false, status: code };
  const entries = parseFeed_(res.getContentText());
  const items = entries.map(function (e) {
    const text = stripHtml_(e.contentHtml) || stripHtml_(e.summaryHtml);
    return { title: truncate_(e.title, 160), published_at: e.publishedAt, host: e.url.replace(/^https?:\/\/([^\/]+).*$/, '$1'),
      text_chars: text.length, relevant: looksRelevant_(e.title, text) };
  });
  const dates = items.map(function (i) { return i.published_at; }).filter(Boolean).sort();
  return { ok: items.length > 0, status: code, count: items.length, relevant: items.filter(function (i) { return i.relevant; }).length,
    newest: dates[dates.length - 1] || null, oldest: dates[0] || null, items: items.slice(0, 40) };
}

/**
 * Queues older articles from a feed's archive pages (?paged=2, 3, ...), back to `days` ago.
 * Body: {slug, days, from_page, pages}. Reads at most 5 pages a call; call again from next_page until done.
 */
function backfill_(body) {
  const slug = String(body.slug || '');
  const r = readTable_('feeds').rows.filter(function (x) { return x.obj.slug === slug; })[0];
  if (!r) throw new Error('no feed "' + slug + '"');
  const f = r.obj;
  if (f.type !== 'rss') throw new Error('only rss feeds can be backfilled');
  const days = Math.max(1, Math.min(Number(body.days) || 90, 400));
  const cutoff = Date.now() - days * 86400000;
  const from = Math.max(1, Math.floor(Number(body.from_page) || 1));
  const pages = Math.max(1, Math.min(Math.floor(Number(body.pages) || 3), 5));
  const seen = {};
  let entries = [];
  let read = 0;
  let done = false;
  let stopped = '';
  let oldest = null;
  for (let p = from; p < from + pages; p++) {
    let list;
    try {
      list = parseFeed_(fetchText_(pagedUrl_(f.feed_url, p)));
    } catch (err) {
      if (p === 1) throw err;
      done = true; stopped = 'page ' + p + ' could not be read (end of the archive)';
      break;
    }
    read++;
    const fresh = list.filter(function (e) { return !seen[e.url]; });
    fresh.forEach(function (e) {
      seen[e.url] = true;
      if (e.publishedAt && (!oldest || e.publishedAt < oldest)) oldest = e.publishedAt;
    });
    if (!fresh.length) { done = true; stopped = 'page ' + p + ' repeated earlier items (the feed has no archive pages)'; break; }
    entries = entries.concat(fresh.filter(function (e) { return !e.publishedAt || new Date(e.publishedAt).getTime() >= cutoff; }));
    // Archive pages run newest first: once a page reaches past the window, later pages are older still.
    if (fresh.some(function (e) { return e.publishedAt && new Date(e.publishedAt).getTime() < cutoff; })) {
      done = true; stopped = 'reached articles older than ' + days + ' days';
      break;
    }
  }
  const queued = entries.length ? queueEntries_(f, entries) : { added: 0, skipped: 0, already_queued: 0 };
  return { feed: slug, from_page: from, pages_read: read, entries: entries.length, added: queued.added, skipped: queued.skipped,
    already_queued: queued.already_queued, oldest_seen: oldest, done: done, stopped: stopped, next_page: done ? null : from + read };
}

const FEED_ENUMS = {
  type: ['rss', 'cisa_kev', 'nvd'],
  source_type: ['government', 'publication', 'research', 'threat_intel', 'company_disclosure', 'database'],
  content_kind: ['incidents', 'advisories', 'mixed'],
  reliability: ['high', 'medium', 'low'],
};

/** Adds feeds or changes them, by slug. Only the fields present change. */
function upsertFeeds_(items) {
  if (!Array.isArray(items)) throw new Error('items must be an array');
  const feeds = readTable_('feeds');
  const bySlug = {};
  feeds.rows.forEach(function (r) { bySlug[r.obj.slug] = r; });
  const added = [], updated = [], rejected = [], rows = [];
  items.forEach(function (it) {
    it = it || {};
    const slug = String(it.slug || '');
    const reject = function (reason) { rejected.push({ slug: slug, reason: reason }); };
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)) return reject('slug must be 2 to 40 lower-case letters, digits or hyphens');
    const v = {};
    if ('name' in it) v.name = str_(it.name, 120);
    if ('feed_url' in it) {
      if (!/^https:\/\/\S+$/.test(String(it.feed_url))) return reject('feed_url must start with https://');
      v.feed_url = String(it.feed_url).slice(0, 500);
    }
    if ('homepage_url' in it) {
      if (it.homepage_url && !/^https:\/\/\S+$/.test(String(it.homepage_url))) return reject('homepage_url must start with https://');
      v.homepage_url = String(it.homepage_url || '').slice(0, 300);
    }
    for (const k in FEED_ENUMS) {
      if (!(k in it)) continue;
      if (FEED_ENUMS[k].indexOf(it[k]) < 0) return reject(k + ' must be one of ' + FEED_ENUMS[k].join(', '));
      v[k] = it[k];
    }
    if ('auto_publish' in it) v.auto_publish = it.auto_publish === true;
    if ('enabled' in it) v.enabled = it.enabled === true;
    if ('max_age_days' in it) v.max_age_days = Number(it.max_age_days) > 0 ? Math.min(Math.floor(Number(it.max_age_days)), 3650) : '';
    const existing = bySlug[slug];
    if (existing && existing.row) {
      setCells_(feeds, existing.row, v);
      updated.push(slug);
    } else if (existing) {
      reject('slug repeated in this request');
    } else {
      if (!v.name || !v.feed_url) return reject('a new feed needs a name and a feed_url');
      rows.push(Object.assign({ slug: slug, type: 'rss', homepage_url: '', source_type: 'publication', content_kind: 'incidents',
        reliability: 'medium', auto_publish: false, enabled: true, max_age_days: '', items_total: 0 }, v));
      bySlug[slug] = {};
      added.push(slug);
    }
  });
  appendRows_(feeds, rows);
  return { added: added, updated: updated, rejected: rejected };
}

/** Fetches article pages in parallel. Returns {url: {text, error}}; a site that refuses or fails gives an error, not an exception. */
function fetchArticles_(urls) {
  const out = {};
  const list = urls.filter(function (u, i) { return /^https?:\/\//.test(u) && urls.indexOf(u) === i; });
  for (let i = 0; i < list.length; i += 10) {
    const chunk = list.slice(i, i + 10);
    let responses;
    try {
      responses = UrlFetchApp.fetchAll(chunk.map(function (u) {
        return { url: u, muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': SETTINGS.userAgent, Accept: 'text/html,application/xhtml+xml' } };
      }));
    } catch (err) {
      chunk.forEach(function (u) { out[u] = { text: '', error: String((err && err.message) || err).slice(0, 200) }; });
      continue;
    }
    responses.forEach(function (res, n) {
      const code = res.getResponseCode();
      out[chunk[n]] = code >= 200 && code < 300
        ? { text: articleText_(res.getContentText()), error: '' }
        : { text: '', error: 'HTTP ' + code };
    });
  }
  return out;
}

/** The readable text of an article page: its paragraphs, list items and subheadings, without menus, scripts or footers. */
function articleText_(html) {
  let h = String(html || '').replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const articles = h.match(/<article\b[\s\S]*?<\/article>/gi);
  if (articles) h = articles.sort(function (a, b) { return b.length - a.length; })[0];
  else h = h.replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const blocks = [];
  const re = /<(p|li|h2|h3|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(h))) {
    const text = stripHtml_(m[2]).replace(/\s+/g, ' ').trim();
    if (text.length >= (m[1] === 'p' || m[1] === 'blockquote' ? 40 : 15) && blocks.indexOf(text) < 0) blocks.push(text);
  }
  const text = blocks.length >= 3 ? blocks.join('\n\n') : stripHtml_(h);
  return truncate_(text, SETTINGS.maxArticleText);
}

function collectKev_(f) {
  const data = JSON.parse(fetchText_(f.feed_url || 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json', 'application/json'));
  const lookback = Number(f.max_age_days) || 30;
  const cutoff = shiftDate_(todayIso_(), -lookback);
  const items = (data.vulnerabilities || []).filter(function (v) { return v.cveID && v.dateAdded && v.dateAdded >= cutoff; }).map(function (v) {
    const title = truncate_(([v.vendorProject, v.product].filter(Boolean).join(' ') + (v.vulnerabilityName ? ': ' + v.vulnerabilityName : '')) || v.cveID, 400);
    return {
      external_id: 'kev:' + v.cveID, kind: 'vulnerability', title: title, summary: v.shortDescription || '',
      url: 'https://nvd.nist.gov/vuln/detail/' + encodeURIComponent(v.cveID), published_date: v.dateAdded, cve_ids: [v.cveID],
      vendor: v.vendorProject || '', product: v.product || '', cvss_score: '', severity: 'unknown', exploited_in_wild: true,
      ransomware_use: v.knownRansomwareCampaignUse ? String(v.knownRansomwareCampaignUse).toLowerCase() === 'known' : '',
      remediation_due: v.dueDate || '', source: f.slug,
    };
  });
  return withLock_(function () { return upsertAdvisories_(items).added; });
}

function collectNvd_(f) {
  const lookback = Math.min(Number(f.max_age_days) || 3, 30);
  const end = new Date();
  const start = new Date(end.getTime() - lookback * 86400000);
  const ts = function (d) { return d.toISOString().replace('Z', ''); };
  const url = (f.feed_url || 'https://services.nvd.nist.gov/rest/json/cves/2.0') + '?pubStartDate=' + encodeURIComponent(ts(start)) +
    '&pubEndDate=' + encodeURIComponent(ts(end)) + '&cvssV3Severity=CRITICAL&resultsPerPage=200';
  const data = JSON.parse(fetchText_(url, 'application/json'));
  const items = (data.vulnerabilities || []).map(function (w) {
    const cve = w.cve;
    const description = ((cve.descriptions || []).filter(function (d) { return d.lang === 'en'; })[0] || {}).value || '';
    const m = cve.metrics || {};
    const metric = (m.cvssMetricV40 || m.cvssMetricV31 || m.cvssMetricV30 || [])[0];
    const data2 = (metric && metric.cvssData) || {};
    const sev = String(data2.baseSeverity || '').toLowerCase();
    return {
      external_id: 'nvd:' + cve.id, kind: 'vulnerability', title: truncate_(cve.id + ': ' + (description.split(/\.\s/)[0] || ''), 300),
      summary: description, url: 'https://nvd.nist.gov/vuln/detail/' + encodeURIComponent(cve.id), published_date: String(cve.published).slice(0, 10),
      cve_ids: [cve.id], vendor: '', product: '', cvss_score: typeof data2.baseScore === 'number' ? data2.baseScore : '',
      severity: ENUMS.severity.indexOf(sev) >= 0 ? sev : 'unknown', exploited_in_wild: !!cve.cisaExploitAdd, ransomware_use: '',
      remediation_due: '', source: f.slug,
    };
  });
  return withLock_(function () { return upsertAdvisories_(items).added; });
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/** RSS 2.0, RSS 1.0 and Atom, parsed with regular expressions (tolerant of sloppy feeds). */
function parseFeed_(xml) {
  const blocks = String(xml).match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  return blocks.map(function (b) {
    let link = '';
    (b.match(/<link\b[^>]*\/?>/gi) || []).some(function (tag) {
      const href = attr_(tag, 'href');
      const rel = attr_(tag, 'rel') || 'alternate';
      if (href && rel === 'alternate') { link = href; return true; }
      return false;
    });
    if (!link) link = tagText_(b, 'link');
    if (!link) { const guid = tagText_(b, 'guid'); if (/^https?:\/\//.test(guid)) link = guid; }
    const published = tagText_(b, 'pubDate') || tagText_(b, 'published') || tagText_(b, 'dc:date') || tagText_(b, 'updated');
    const d = published ? new Date(published) : null;
    return {
      title: stripHtml_(tagText_(b, 'title')),
      url: link ? canonicalUrl_(decodeEntities_(link)) : '',
      publishedAt: d && !isNaN(d.getTime()) ? d.toISOString() : null,
      summaryHtml: tagText_(b, 'description') || tagText_(b, 'summary'),
      contentHtml: tagText_(b, 'content:encoded') || tagText_(b, 'content'),
    };
  }).filter(function (e) { return /^https?:\/\//.test(e.url) && e.title; });
}

function tagText_(block, name) {
  const re = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i');
  const m = block.match(re);
  if (!m) return '';
  const inner = m[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(inner);
  return cdata ? cdata[1].trim() : decodeEntities_(inner);
}

function attr_(tag, name) {
  const m = new RegExp('\\s' + name + '\\s*=\\s*(["\'])([\\s\\S]*?)\\1', 'i').exec(tag);
  return m ? decodeEntities_(m[2]) : '';
}

// ===========================================================================
// Text helpers (ported from the old pipeline)
// ===========================================================================

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019',
  ldquo: '\u201c', rdquo: '\u201d', hellip: '\u2026', bull: '\u2022', middot: '\u00b7', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
};

function decodeEntities_(input) {
  return String(input).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, code) {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    const v = NAMED_ENTITIES[code.toLowerCase()];
    return v === undefined ? m : v;
  });
}

function stripHtml_(input) {
  if (!input) return '';
  return decodeEntities_(String(input)
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<(script|style|noscript|figure|figcaption)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncate_(input, max) {
  const s = String(input || '');
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.8 ? cut.slice(0, space) : cut).replace(/\s+$/, '') + '\u2026';
}

const TRACKING_PARAM = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|ref|cmpid|_hsenc|_hsmi|mkt_tok)$/i;

function canonicalUrl_(raw) {
  const s = String(raw || '').trim();
  const m = /^(https?:\/\/)([^\/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(s);
  if (!m) return s;
  const query = (m[4] || '').slice(1).split('&').filter(function (p) { return p && !TRACKING_PARAM.test(p.split('=')[0]); });
  return m[1].toLowerCase() + m[2].toLowerCase() + (m[3] || (query.length ? '/' : '')) + (query.length ? '?' + query.join('&') : '');
}

const LEGAL_SUFFIXES = /\b(the|inc|incorporated|ltd|limited|llc|llp|plc|corp|corporation|co|company|gmbh|ag|sa|nv|bv|pty|pvt|private|holding|holdings|group)\b/g;

function normalizeName_(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\./g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(LEGAL_SUFFIXES, ' ').replace(/\s+/g, ' ').trim();
}

function extractCves_(text) {
  const seen = {};
  return (String(text).match(/CVE-\d{4}-\d{4,7}/gi) || []).map(function (c) { return c.toUpperCase(); })
    .filter(function (c) { if (seen[c]) return false; seen[c] = true; return true; });
}

// ===========================================================================
// Sheet access
// ===========================================================================

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]);
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Reads a tab into {sheet, header, rows: [{row, obj}]}. Columns are found by header name, so they can be reordered. */
function readTable_(name) {
  const sh = sheet_(name);
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const values = sh.getDataRange().getValues();
  let header = (values[0] || []).map(function (h) { return String(h).trim(); });
  if (!header.some(Boolean)) {
    header = TABS[name].slice();
    sh.getRange(1, 1, 1, header.length).setValues([header]);
  }
  TABS[name].forEach(function (col) {
    if (header.indexOf(col) < 0) { header.push(col); sh.getRange(1, header.length).setValue(col); }
  });
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const obj = {};
    let empty = true;
    header.forEach(function (h, c) {
      let v = values[i][c];
      if (v instanceof Date) v = /_at$|_until$/.test(h) ? v.toISOString() : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      if (v === undefined || v === null) v = '';
      if (v !== '') empty = false;
      obj[h] = v;
    });
    if (!empty) rows.push({ row: i + 1, obj: obj });
  }
  return { sheet: sh, header: header, rows: rows };
}

/** Values that Sheets would turn into formulas, numbers, dates or booleans are stored as plain text. */
function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) v = v.join(', ');
  const s = String(v);
  return /^[=+\-@]/.test(s) || /^[\d\s.,:\/-]+$/.test(s) || /^\d{4}-\d{2}-\d{2}T/.test(s) || /^(true|false)$/i.test(s) ? "'" + s : s;
}

function appendRows_(t, objs) {
  if (!objs.length) return;
  const values = objs.map(function (o) { return t.header.map(function (h) { return cell_(o[h]); }); });
  const start = Math.max(t.sheet.getLastRow(), 1) + 1;
  t.sheet.getRange(start, 1, values.length, t.header.length).setValues(values);
  objs.forEach(function (o, i) {
    const obj = {};
    t.header.forEach(function (h) { obj[h] = o[h] === undefined || o[h] === null ? '' : o[h]; });
    t.rows.push({ row: start + i, obj: obj });
  });
}

function setCells_(t, row, patch) {
  Object.keys(patch).forEach(function (k) {
    const c = t.header.indexOf(k);
    if (c >= 0) t.sheet.getRange(row, c + 1).setValue(cell_(patch[k]));
  });
  const r = t.rows.filter(function (x) { return x.row === row; })[0];
  if (r) Object.keys(patch).forEach(function (k) { r.obj[k] = patch[k]; });
}

function feedMap_() {
  const m = {};
  readTable_('feeds').rows.forEach(function (r) { m[r.obj.slug] = r.obj; });
  return m;
}

// ===========================================================================
// Small utilities
// ===========================================================================

function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function nowIso_() { return new Date().toISOString(); }
function todayIso_() { return new Date().toISOString().slice(0, 10); }
function isoOrBlank_(v) { const d = v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d.toISOString() : ''; }
function shiftDate_(iso, days) { return new Date(new Date(iso + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10); }
function daysBetween_(a, b) { return (new Date(String(a).slice(0, 10) + 'T00:00:00Z') - new Date(String(b).slice(0, 10) + 'T00:00:00Z')) / 86400000 || 0; }
function truthy_(v) { return v === true || /^(true|yes|1)$/i.test(String(v).trim()); }
function bool_(v) { return v === '' || v === null || v === undefined ? null : truthy_(v); }
function num_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
function splitList_(v, sep) { return String(v || '').split(sep).map(function (s) { return s.trim(); }).filter(Boolean); }
