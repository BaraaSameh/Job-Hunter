'use strict';

function isNoise(job, cfg) {
  const title = job.title.toLowerCase();
  return cfg.noise.excludeTitle.some((word) => title.includes(word));
}

// A plain substring test is wrong here: "rust" sits inside "trustees", "ai"
// inside "said", "api" inside "capital". Every tech signal is matched on word
// boundaries instead, so a board-of-trustees ad stops passing as a Rust job.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const signalRes = new WeakMap();
function signalPatterns(cfg) {
  let list = signalRes.get(cfg);
  if (!list) {
    list = cfg.noise.techSignals.map((w) => new RegExp(`(^|[^a-z0-9])${escapeRe(w)}([^a-z0-9]|$)`));
    signalRes.set(cfg, list);
  }
  return list;
}

function techScore(job, cfg) {
  const title = job.title.toLowerCase();
  const body = job.description.toLowerCase();
  let score = 0;
  for (const re of signalPatterns(cfg)) {
    if (re.test(title)) score += 3;
    else if (re.test(body)) score += 1;
  }
  return score;
}

function titleHasTech(job, cfg) {
  const title = job.title.toLowerCase();
  return signalPatterns(cfg).some((re) => re.test(title));
}

// Wide on purpose: one tech word in the title keeps the job. Egypt/Gulf ads are
// also kept when the body carries the tech words, because local ads often title
// the post with the department instead of the stack.
function keep(job, cfg) {
  if (!job.title || !job.url) return { keep: false, reason: 'incomplete' };
  if (isNoise(job, cfg)) return { keep: false, reason: 'noise' };
  if (job.bucket === 'blocked') return { keep: false, reason: 'blocked-location' };
  if (job.bucket === 'other') return { keep: false, reason: 'other-location' };
  // A title that names one of the non-technical families is what those sections
  // exist for, so the tech-word test below does not apply to it.
  if (job.category && job.category !== 'tech') return { keep: true, reason: 'ok' };
  const local = job.bucket === 'egypt' || job.bucket === 'gulf';
  if (!titleHasTech(job, cfg)) {
    const bodyHits = techScore(job, cfg);
    if (!(local && bodyHits >= 5)) return { keep: false, reason: 'not-technical' };
  }
  return { keep: true, reason: 'ok' };
}

function isFresh(job, maxAgeDays, now = Date.now()) {
  if (!job.postedAt) return true;
  return now - new Date(job.postedAt).getTime() <= maxAgeDays * 86400000;
}

module.exports = { keep, isNoise, techScore, isFresh };
