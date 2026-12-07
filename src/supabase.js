'use strict';

// Push the current run into Supabase over its REST API.
// No SDK: plain fetch, so the only dependency stays nodemailer.
// Needs two env vars: SUPABASE_URL and a secret key — SUPABASE_SECRET_KEY
// (new format, sb_secret_...) or SUPABASE_SERVICE_ROLE_KEY (legacy).
// The service-role key bypasses row-level security, so it lives only in
// GitHub Secrets and never in the repo or the page.

const CHUNK = 250;

function conf() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  return { url, key, on: Boolean(url && key) };
}

async function call(c, path, init) {
  const res = await fetch(`${c.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: c.key,
      Authorization: `Bearer ${c.key}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${init.method || 'GET'} ${path} → ${res.status} ${body.slice(0, 300)}`);
  }
  return res;
}

function row(job) {
  return {
    id: job.id,
    title: job.title,
    company: job.company || null,
    role: job.role || null,
    role_label: job.roleLabel || null,
    junior: Boolean(job.junior),
    bucket: job.bucket || 'worldwide',
    location: job.location || null,
    remote: Boolean(job.remote),
    source: job.source || null,
    source_name: job.sourceName || null,
    url: job.url,
    posted_at: job.postedAt || null,
    salary: job.salary || null,
    tags: job.tags || [],
    // One plain-text blob for the full-text index (the schema builds the
    // tsvector in the index, not in a generated column).
    search_text: [job.title, job.company, job.location, job.roleLabel, (job.tags || []).join(' ')]
      .filter(Boolean).join(' '),
    last_seen_at: new Date().toISOString(),
    is_active: true,
  };
}

async function pushJobs(jobs) {
  const c = conf();
  if (!c.on) return { pushed: 0, skipped: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set' };

  let pushed = 0;
  for (let i = 0; i < jobs.length; i += CHUNK) {
    const batch = jobs.slice(i, i + CHUNK).map(row);
    await call(c, 'jobs?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(batch),
    });
    pushed += batch.length;
  }

  // Postings nobody has seen for 10 days stop showing up on the page.
  const cutoff = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString();
  await call(c, `jobs?last_seen_at=lt.${cutoff}&is_active=eq.true`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ is_active: false }),
  });

  return { pushed };
}

async function logRun(stats, kept, newCount, error) {
  const c = conf();
  if (!c.on) return;
  await call(c, 'ingest_runs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([{
      finished_at: new Date().toISOString(),
      collected: stats.collected,
      kept,
      new_count: newCount,
      sources: stats.sources,
      error: error || null,
    }]),
  }).catch((err) => console.error(`ingest_runs log failed: ${err.message}`));
}

module.exports = { pushJobs, logRun, conf, row };
