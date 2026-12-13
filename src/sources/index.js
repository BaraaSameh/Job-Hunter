'use strict';

const { getJson, getText, stripHtml, hash, UA } = require('../util');
const { makeJob } = require('../normalise');

// ---------------------------------------------------------------------------
// Remotive - https://remotive.com/api/remote-jobs
// Free, no key, no card. Terms: link back to the Remotive URL and name Remotive
// as the source, do not republish to other job sites, max ~4 calls a day.
// The public feed is small and runs 24 hours behind.
// ---------------------------------------------------------------------------
async function remotive(cfg) {
  const data = await getJson('https://remotive.com/api/remote-jobs');
  return (data.jobs || []).map((j) => makeJob({
    source: 'remotive',
    sourceName: 'Remotive',
    title: j.title,
    company: j.company_name,
    location: j.candidate_required_location,
    url: j.url,
    postedAt: j.publication_date,
    salary: j.salary,
    tags: j.tags,
    description: j.description,
    remote: true,
  }));
}

// ---------------------------------------------------------------------------
// Arbeitnow - https://www.arbeitnow.com/api/job-board-api
// Free public API, no key. Mostly German companies, ~300 per page, hourly.
// Only the remote ones are useful from Egypt.
// ---------------------------------------------------------------------------
async function arbeitnow(cfg) {
  const pages = cfg.pages || 1;
  const out = [];
  for (let page = 1; page <= pages; page += 1) {
    const data = await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
    for (const j of data.data || []) {
      out.push(makeJob({
        source: 'arbeitnow',
        sourceName: 'Arbeitnow',
        title: j.title,
        company: j.company_name,
        location: j.location,
        url: j.url,
        postedAt: j.created_at,
        tags: j.tags,
        description: j.description,
        remote: j.remote === true,
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Remote OK - https://remoteok.com/api
// Free, no key. Terms: link back to RemoteOK with a followed link and credit it
// as the source. Returns roughly the last 100 postings.
// ---------------------------------------------------------------------------
async function remoteok(cfg) {
  const data = await getJson('https://remoteok.com/api');
  return (Array.isArray(data) ? data : [])
    .filter((j) => j && j.position && j.url)
    .map((j) => makeJob({
      source: 'remoteok',
      sourceName: 'Remote OK',
      title: j.position,
      company: j.company,
      location: j.location,
      url: j.url,
      postedAt: j.date,
      salary: j.salary_min ? `$${Math.round(j.salary_min / 1000)}k - $${Math.round((j.salary_max || j.salary_min) / 1000)}k` : null,
      tags: j.tags,
      description: j.description,
      remote: true,
    }));
}

// ---------------------------------------------------------------------------
// Jobicy - https://jobicy.com/api/jobs
// Free, no key, no account. 100 per page with a cursor, last 7 days only.
// Keep the Jobicy listing URL so the credit stays.
// ---------------------------------------------------------------------------
async function jobicy(cfg) {
  const pages = cfg.pages || 1;
  const out = [];
  let cursor = null;
  for (let page = 0; page < pages; page += 1) {
    const url = `https://jobicy.com/api/jobs?count=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const data = await getJson(url);
    for (const j of data.jobs || []) {
      out.push(makeJob({
        source: 'jobicy',
        sourceName: 'Jobicy',
        title: j.jobTitle,
        company: j.companyName,
        location: j.jobGeo,
        url: j.url,
        postedAt: j.pubDate,
        salary: j.annualSalaryMin ? `${j.annualSalaryMin}-${j.annualSalaryMax || ''} ${j.salaryCurrency || ''}`.trim() : null,
        tags: j.jobIndustry,
        description: j.jobDescription || j.jobExcerpt || '',
        remote: true,
      }));
    }
    cursor = data.nextCursor;
    if (!cursor) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Himalayas - https://himalayas.app/jobs/api
// Free public feed, no key, 20 per page with a cursor.
// ---------------------------------------------------------------------------
async function himalayas(cfg) {
  const pages = cfg.pages || 1;
  const out = [];
  let cursor = null;
  for (let page = 0; page < pages; page += 1) {
    const url = `https://himalayas.app/jobs/api?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const data = await getJson(url);
    for (const j of data.jobs || []) {
      out.push(makeJob({
        source: 'himalayas',
        sourceName: 'Himalayas',
        title: j.title,
        company: j.companyName,
        location: Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : j.locationRestrictions,
        url: j.applicationLink || j.guid,
        postedAt: j.pubDate,
        salary: j.minSalary ? `${j.minSalary}-${j.maxSalary || ''} ${j.currency || ''}`.trim() : null,
        tags: j.categories,
        description: j.description || j.excerpt || '',
        remote: true,
      }));
    }
    cursor = data.nextCursor;
    if (!cursor) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// We Work Remotely - RSS feed
// Free public RSS, no key. Region is stated per posting ("Anywhere in the
// World", "Europe Only", ...).
// ---------------------------------------------------------------------------
function parseRss(xml) {
  const items = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const block of blocks) {
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      if (!m) return '';
      return m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim();
    };
    items.push({
      title: pick('title'),
      link: pick('link'),
      region: pick('region'),
      category: pick('category'),
      pubDate: pick('pubDate'),
      description: pick('description'),
    });
  }
  return items;
}

async function weworkremotely(cfg) {
  const feeds = [
    'https://weworkremotely.com/categories/remote-programming-jobs.rss',
    'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss',
    'https://weworkremotely.com/categories/remote-customer-support-jobs.rss',
  ];
  const out = [];
  for (const feed of feeds) {
    let xml = '';
    try {
      xml = await getText(feed);
    } catch (err) {
      console.error(`  weworkremotely: ${err.message}`);
      continue;
    }
    for (const item of parseRss(xml)) {
      const [maybeCompany, ...rest] = item.title.split(': ');
      const company = rest.length ? maybeCompany : '';
      const title = rest.length ? rest.join(': ') : item.title;
      out.push(makeJob({
        source: 'weworkremotely',
        sourceName: 'We Work Remotely',
        title,
        company,
        location: item.region,
        url: item.link,
        postedAt: item.pubDate,
        tags: item.category ? [item.category] : [],
        description: item.description,
        remote: true,
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hacker News "Who is hiring?" - Algolia API
// Free, no key. One thread a month, one comment per company.
// ---------------------------------------------------------------------------
async function hn(cfg) {
  const search = await getJson('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10');
  const thread = (search.hits || []).find((h) => /who is hiring/i.test(h.title || ''));
  if (!thread) return [];
  const item = await getJson(`https://hn.algolia.com/api/v1/items/${thread.objectID}`);
  const comments = (item.children || []).slice(0, cfg.maxComments || 300);
  const ROLE_RE = /(engineer|developer|scientist|architect|admin|support|analyst|intern|sre|devops|programmer|\bqa\b|data|security)/i;
  return comments
    .filter((c) => c && c.text)
    .map((c) => {
      const text = stripHtml(c.text);
      const [firstLine = ''] = text.split(/\n/);
      const parts = firstLine.split('|').map((p) => p.trim()).filter(Boolean);
      const company = parts[0] || 'HN post';
      const rolePart = parts.slice(1).find((p) => ROLE_RE.test(p) && p.length <= 120);
      const fallback = parts[1] && parts[1].length <= 120 ? parts[1] : firstLine.slice(0, 90);
      const title = rolePart || fallback;
      // Only short, geo-looking segments become the location. A whole sentence
      // here would poison the location filter.
      const geo = parts
        .filter((p) => p !== company && p !== title && p.length <= 45)
        .join(' | ')
        .slice(0, 90);
      const head = text.slice(0, 400);
      return makeJob({
        source: 'hn',
        sourceName: 'HN Who is hiring',
        title,
        company,
        location: geo || (/remote/i.test(head) ? 'Remote' : ''),
        url: `https://news.ycombinator.com/item?id=${c.id}`,
        postedAt: c.created_at,
        description: text,
        remote: /remote/i.test(head),
      });
    });
}

// ---------------------------------------------------------------------------
// Jooble - POST https://{domain}.jooble.org/api/{key}
// Free plan: 100 requests/day per key, and each country domain needs its own
// key (eg.jooble.org/api/about for Egypt). The six non-technical families ride
// on the same keys, two per run in rotation — see categoriesForRun. Docs:
// https://help.jooble.org/en/support/solutions/articles/60001448238-rest-api-documentation
// Needs JOOBLE_API_KEY. Nothing runs without it.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Non-technical sections: six extra families (sales, admin, customer support,
// operations/logistics, marketing/social, teaching). Each country key is capped
// at 100 requests a day, so they cannot all be asked every run. A run takes a
// rotating pair, worked out from the UTC hour, so every family is asked 2-3
// times a day and each country stays around 48 requests a day (4 tech queries +
// 2 rotating families, eight Jooble runs) — half the cap.
// ---------------------------------------------------------------------------
function categorySlot(date = new Date()) {
  // Jooble runs land on UTC hours 0, 3, 6 ... 21, so the slot is 0..7.
  return Math.floor(date.getUTCHours() / 3);
}

function categoriesForRun(cfg, slot = categorySlot()) {
  const block = cfg.nonTech || {};
  const list = block.categories || [];
  if (block.enabled === false || !list.length) return [];
  // JOBHUNTER_CATEGORIES=sales,teaching (or "all") overrides the rotation for a
  // manual run. The hourly workflow sets it on workflow_dispatch only.
  const override = String(process.env.JOBHUNTER_CATEGORIES || '').trim();
  if (override) {
    const wanted = override.split(',').map((w) => w.trim()).filter(Boolean);
    if (wanted.includes('all')) return list;
    return list.filter((c) => wanted.includes(c.id));
  }
  const per = Math.max(1, Math.min(block.perRun || 2, list.length));
  const out = [];
  for (let i = 0; i < per; i += 1) out.push(list[(slot * per + i) % list.length]);
  return out;
}

async function joobleRequest(host, key, query, cfg) {
  const res = await fetch(`https://${host}/api/${key}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA },
    body: JSON.stringify({
      keywords: query.keywords,
      location: query.location,
      page: '1',
      ResultOnPage: String(cfg.resultOnPage || 50),
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j) => makeJob({
    source: 'jooble',
    sourceName: 'Jooble',
    title: j.title,
    company: j.company,
    location: j.location,
    url: j.link,
    postedAt: j.updated,
    salary: j.salary,
    // The family already shows as its own pill on the card, so only Jooble's
    // own type tag is kept here.
    tags: j.type ? [j.type] : [],
    description: j.snippet,
    remote: /remote|anywhere/i.test(j.location || ''),
  }));
}

async function jooble(cfg) {
  const out = [];
  const skipped = [];
  const categories = categoriesForRun(cfg);
  if (categories.length) {
    console.log(`jooble: non-technical this run → ${categories.map((c) => c.id).join(', ')}`);
  }
  for (const country of joobleCountries(cfg)) {
    const key = process.env[country.envKey];
    if (!key) {
      skipped.push(`${country.code}: missing ${country.envKey}`);
      continue;
    }
    const host = country.domain || `${country.code}.jooble.org`;
    const location = country.location
      || (country.queries && country.queries[0] && country.queries[0].location)
      || '';
    const queries = [
      ...(country.queries || []),
      ...categories.map((cat) => ({
        keywords: cat.keywords,
        location,
        category: cat.id,
        categoryLabel: cat.label,
      })),
    ];
    for (const query of queries) {
      try {
        out.push(...await joobleRequest(host, key, query, cfg));
      } catch (err) {
        // One country (or one query) failing must not cost us the others.
        console.error(`  jooble ${country.code} (${query.keywords}/${query.location}): ${err.message}`);
      }
    }
  }
  out.skipped = skipped;
  return out;
}

// Each Jooble country domain needs its own key, so the config can list several.
// A config that still names a single domain keeps working unchanged.
function joobleCountries(cfg) {
  if (Array.isArray(cfg.countries) && cfg.countries.length) return cfg.countries;
  return [{ code: cfg.domain || 'eg', envKey: 'JOOBLE_API_KEY', queries: cfg.queries || [] }];
}

// ---------------------------------------------------------------------------
// Careerjet - GET https://search.api.careerjet.net/v4/query
// Free publisher program, key from a Publisher account, basic auth with the key
// as username and an empty password. Docs: https://www.careerjet.com/partners/api/
// Needs CAREERJET_API_KEY. Nothing runs without it.
// ---------------------------------------------------------------------------
async function careerjet(cfg) {
  const key = process.env.CAREERJET_API_KEY;
  const auth = Buffer.from(`${key}:`).toString('base64');
  const out = [];
  for (const query of cfg.queries || []) {
    const params = new URLSearchParams({
      keywords: query.keywords,
      location: query.location,
      page: '1',
      page_size: String(cfg.pageSize || 50),
      sort: 'date',
      user_ip: process.env.CAREERJET_USER_IP || '0.0.0.0',
      user_agent: UA,
    });
    const res = await fetch(`https://search.api.careerjet.net/v4/query?${params}`, {
      headers: { authorization: `Basic ${auth}`, 'user-agent': UA },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from Careerjet (${query.keywords}/${query.location})`);
    const data = await res.json();
    if (data.type !== 'JOBS') continue;
    for (const j of data.jobs || []) {
      out.push(makeJob({
        source: 'careerjet',
        sourceName: 'Careerjet',
        title: j.title,
        company: j.company,
        location: j.locations,
        url: j.url,
        postedAt: j.date,
        salary: j.salary,
        description: j.description,
        remote: /remote|anywhere/i.test(j.locations || ''),
      }));
    }
  }
  return out;
}

const SOURCES = {
  remotive: { label: 'Remotive', run: remotive },
  arbeitnow: { label: 'Arbeitnow', run: arbeitnow },
  remoteok: { label: 'Remote OK', run: remoteok },
  jobicy: { label: 'Jobicy', run: jobicy },
  himalayas: { label: 'Himalayas', run: himalayas },
  weworkremotely: { label: 'We Work Remotely', run: weworkremotely },
  hn: { label: 'HN Who is hiring', run: hn },
  jooble: { label: 'Jooble', run: jooble },
  careerjet: { label: 'Careerjet', needsEnv: ['CAREERJET_API_KEY'], run: careerjet },
};

async function runSources(cfg) {
  const enabled = Object.entries(cfg.sources || {}).filter(([, v]) => v && v.enabled !== false);
  const results = await Promise.all(enabled.map(async ([name, options]) => {
    const source = SOURCES[name];
    if (!source) return { name, count: 0, error: 'unknown source' };
    const missing = (source.needsEnv || []).filter((key) => !process.env[key]);
    if (missing.length) return { name, label: source.label, count: 0, skipped: `missing ${missing.join(', ')}` };
    const started = Date.now();
    try {
      const jobs = await source.run(options || {});
      const list = Array.isArray(jobs) ? jobs : [];
      const skippedCountries = jobs && jobs.skipped && jobs.skipped.length ? jobs.skipped : null;
      if (skippedCountries && !list.length) {
        return { name, label: source.label, count: 0, skipped: skippedCountries.join('; '), jobs: [] };
      }
      return {
        name,
        label: source.label,
        count: list.length,
        ms: Date.now() - started,
        jobs: list,
        note: skippedCountries ? skippedCountries.join('; ') : null,
      };
    } catch (err) {
      return { name, label: source.label, count: 0, error: err.message };
    }
  }));
  return results;
}

module.exports = {
  runSources, SOURCES, parseRss, joobleCountries,
  categorySlot, categoriesForRun,
};
