'use strict';

function isNoise(job, cfg) {
  const title = job.title.toLowerCase();
  return cfg.noise.excludeTitle.some((word) => title.includes(word));
}

function techScore(job, cfg) {
  const title = job.title.toLowerCase();
  const body = job.description.toLowerCase();
  let score = 0;
  for (const word of cfg.noise.techSignals) {
    if (title.includes(word)) score += 3;
    else if (body.includes(word)) score += 1;
  }
  return score;
}

function titleHasTech(job, cfg) {
  const title = job.title.toLowerCase();
  return cfg.noise.techSignals.some((word) => title.includes(word));
}

// Wide on purpose: one tech word in the title keeps the job. Egypt/Gulf ads are
// also kept when the body carries the tech words, because local ads often title
// the post with the department instead of the stack.
function keep(job, cfg) {
  if (!job.title || !job.url) return { keep: false, reason: 'incomplete' };
  if (isNoise(job, cfg)) return { keep: false, reason: 'noise' };
  if (job.bucket === 'blocked') return { keep: false, reason: 'blocked-location' };
  if (job.bucket === 'other') return { keep: false, reason: 'other-location' };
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
