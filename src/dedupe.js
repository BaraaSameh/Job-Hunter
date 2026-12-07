'use strict';

function normaliseKey(text = '') {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(inc|llc|ltd|limited|gmbh|ag|sa|bv|plc|corp|corporation|company|technologies|technology|solutions|software|systems|group|labs|studio|studios)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// The same job often lands on several boards. Keep the newest copy of each
// company+title pair, and never keep the same URL twice.
function dedupe(jobs) {
  const sorted = [...jobs].sort((a, b) => String(b.postedAt || '').localeCompare(String(a.postedAt || '')));
  const byKey = new Map();
  const urls = new Set();
  for (const job of sorted) {
    const key = `${normaliseKey(job.company)}|${normaliseKey(job.title)}`;
    if (byKey.has(key) || urls.has(job.url)) continue;
    byKey.set(key, job);
    urls.add(job.url);
  }
  return [...byKey.values()];
}

function loadSeen(seen) {
  return seen && typeof seen === 'object' ? seen : {};
}

function splitNew(jobs, seen) {
  const fresh = [];
  const old = [];
  for (const job of jobs) {
    const key = `${normaliseKey(job.company)}|${normaliseKey(job.title)}`;
    if (seen[key]) old.push(job);
    else fresh.push({ ...job, isNew: true });
  }
  return { fresh, old };
}

function updateSeen(seen, jobs, today, keepDays = 90) {
  const next = { ...seen };
  for (const job of jobs) {
    const key = `${normaliseKey(job.company)}|${normaliseKey(job.title)}`;
    if (!next[key]) next[key] = today;
  }
  const cutoff = Date.now() - keepDays * 86400000;
  for (const [key, date] of Object.entries(next)) {
    if (new Date(date).getTime() < cutoff) delete next[key];
  }
  return next;
}

module.exports = { dedupe, splitNew, updateSeen, loadSeen, normaliseKey };
