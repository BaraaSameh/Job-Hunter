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

// Non-technical families. Each one is a section on the page, and the family id
// is what goes into the `role` column, so the database needs no new column.
// Order matters: "Sales Engineer" is a sales job; "Technical Support Engineer"
// is caught by TECH_SUPPORT_RE first and stays technical.
const FAMILY_RULES = [
  ['sales', /(\bsales\b|telesales|tele-?sales|account executive|account manager|business development|inside sales|retail associate|retail sales|showroom|key account)/i],
  ['admin', /(administrative|admin assistant|office admin|office manager|executive assistant|personal assistant|secretary|receptionist|front desk|data entry|back office|document control|office coordinator)/i],
  ['customer-support', /(customer (service|support|care|success|experience|relations)|call cent(er|re)|contact cent(er|re)|support agent|customer agent|client support|customer advisor|help ?desk agent)/i],
  ['operations', /(operations|logistics|supply chain|procurement|purchasing|inventory|storekeeper|warehouse (supervisor|manager|keeper)|dispatch|shipping|freight|customs|fleet|distribution)/i],
  ['marketing', /(marketing|social media|content (creator|writer|specialist|manager)|copywriter|\bseo\b|\bsem\b|digital marketing|\bbrand\b|community manager|media buyer|public relations|growth)/i],
  ['teaching', /(teacher|tutor|instructor|lecturer|teaching|trainer|education|academic|curriculum)/i],
];

// IT support says "support" but is a technical job: it must not land in the
// customer-support section.
const TECH_SUPPORT_RE = /(technical support|it support|it help|help ?desk|service desk|desktop support|application support|sysadmin|system admin)/i;

const FAMILY_LABELS = {
  sales: 'مبيعات',
  admin: 'أدمن ومكتب',
  'customer-support': 'دعم عملاء',
  operations: 'عمليات ولوجستيك',
  marketing: 'تسويق وسوشيال',
  teaching: 'تدريس',
};

const TECH_ROLE_LABELS = {
  backend: 'Backend',
  frontend: 'Frontend',
  fullstack: 'Full stack',
  support: 'دعم فني / IT',
  qa: 'QA',
  data: 'Data / AI',
  devops: 'DevOps / Cloud',
  mobile: 'Mobile',
  'other-tech': 'تقني (عام)',
  other: 'غير مصنف',
};

// The family a title names, or null when it names none of them.
function familyOf(title = '') {
  if (TECH_SUPPORT_RE.test(title)) return null;
  for (const [id, re] of FAMILY_RULES) if (re.test(title)) return id;
  return null;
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
  const family = familyOf(job.title);
  const role = family || roleType(job.title);
  return {
    ...job,
    role,
    roleLabel: (family ? FAMILY_LABELS : TECH_ROLE_LABELS)[role] || null,
    // 'tech' or one of the six non-technical families. The filter and the page
    // both read this instead of testing the title again.
    category: family || 'tech',
    junior: isJunior(job.title),
    bucket: locationBucket(job, cfg),
  };
}

module.exports = {
  makeJob, enrich, roleType, isJunior, locationBucket,
  familyOf, FAMILY_RULES, FAMILY_LABELS, TECH_ROLE_LABELS,
};
