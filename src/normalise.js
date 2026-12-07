'use strict';

const { hash, stripHtml, decodeEntities, parseDate } = require('./util');

// Every source is mapped onto this shape.
function makeJob(raw) {
  const title = decodeEntities(String(raw.title || '')).replace(/\s+/g, ' ').trim().slice(0, 160);
  const company = decodeEntities(String(raw.company || '')).replace(/\s+/g, ' ').trim();
  const url = decodeEntities(String(raw.url || '')).trim();
  return {
    id: hash(`${raw.source}|${url}|${title}|${company}`),
    source: raw.source,
    sourceName: raw.sourceName || raw.source,
    title,
    company,
    location: decodeEntities(String(raw.location || '')).replace(/\s+/g, ' ').trim(),
    remote: raw.remote !== false,
    url,
    postedAt: parseDate(raw.postedAt),
    salary: raw.salary || null,
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 8).map(String) : [],
    description: raw.description ? stripHtml(raw.description).slice(0, 6000) : '',
  };
}

const ROLE_RULES = [
  ['support', /(support|help ?desk|service desk|desktop support|it specialist|it administrator|sysadmin|system admin|network admin|application support)/i],
  ['qa', /(\bqa\b|quality assurance|tester|testing|test automation|\bsdet\b)/i],
  ['data', /(data engineer|data analyst|data scientist|analytics|business intelligence|machine learning|\bml\b|\bai\b|artificial intelligence)/i],
  ['devops', /(devops|\bsre\b|site reliability|platform engineer|cloud|infrastructure|kubernetes)/i],
  ['mobile', /(android|\bios\b|mobile)/i],
  ['fullstack', /(full ?stack|full-stack)/i],
  ['backend', /(back ?end|back-end|\.net|dotnet|c#|csharp|asp\.net|java\b|python|node|php|laravel|golang|ruby|rust|\bapi\b|microservice)/i],
  ['frontend', /(front ?end|front-end|react|angular|vue)/i],
  ['other-tech', /(engineer|developer|software|technical|programmer|automation|\berp\b|odoo|salesforce|servicenow|integration|security|network)/i],
];

function roleType(title = '') {
  for (const [role, re] of ROLE_RULES) if (re.test(title)) return role;
  return 'other';
}

function isJunior(title = '') {
  return /(intern|internship|graduate|trainee|junior|entry[- ]level|fresh)/i.test(title);
}

function locationBucket(job, cfg) {
  const loc = String(job.location || '').toLowerCase();
  const L = cfg.locations;
  // Word boundaries matter here: "Romania" contains "oman" and "UAE" is short.
  const hit = (list) => list.some((k) => new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(loc));

  if (hit(L.blocked)) return 'blocked';
  if (hit(L.egypt)) return 'egypt';
  if (hit(L.gulf)) return 'gulf';
  if (hit(L.worldwide)) return 'worldwide';
  if (!loc) return job.remote ? 'remote-unknown' : 'other';
  return 'other';
}

function enrich(job, cfg) {
  return {
    ...job,
    role: roleType(job.title),
    junior: isJunior(job.title),
    bucket: locationBucket(job, cfg),
  };
}

module.exports = { makeJob, enrich, roleType, isJunior, locationBucket };
