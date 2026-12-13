'use strict';

// The six non-technical sections: how a title is sorted into one, that the
// filter keeps it, and that the Jooble rotation stays inside the daily cap.

const test = require('node:test');
const assert = require('node:assert');

const cfg = require('../config.json');
const { enrich, familyOf, FAMILY_RULES } = require('../src/normalise');
const { keep } = require('../src/filter');
const { categoriesForRun, categorySlot, joobleCountries } = require('../src/sources/index');

function job(overrides = {}) {
  return enrich({
    id: 'x', source: 'jooble', sourceName: 'Jooble',
    title: 'Sales Executive', company: 'Acme', location: 'Cairo, Egypt',
    remote: false, url: 'https://example.com/1',
    postedAt: new Date().toISOString(), salary: null, tags: [], description: '',
    ...overrides,
  }, cfg);
}

test('every family in config.json has a rule', () => {
  const ids = cfg.nonTech.categories.map((c) => c.id);
  assert.deepEqual(ids, FAMILY_RULES.map(([id]) => id));
});

test('titles land in the right family', () => {
  assert.equal(familyOf('Sales Executive'), 'sales');
  assert.equal(familyOf('Business Development Representative'), 'sales');
  assert.equal(familyOf('Administrative Assistant'), 'admin');
  assert.equal(familyOf('Executive Assistant to the CEO'), 'admin');
  assert.equal(familyOf('Customer Service Representative'), 'customer-support');
  assert.equal(familyOf('Call Center Agent'), 'customer-support');
  assert.equal(familyOf('Logistics Coordinator'), 'operations');
  assert.equal(familyOf('Supply Chain Specialist'), 'operations');
  assert.equal(familyOf('Social Media Specialist'), 'marketing');
  assert.equal(familyOf('Digital Marketing Executive'), 'marketing');
  assert.equal(familyOf('English Teacher'), 'teaching');
  assert.equal(familyOf('Math Tutor'), 'teaching');
});

test('technical jobs stay technical', () => {
  assert.equal(familyOf('Technical Support Engineer'), null);
  assert.equal(familyOf('IT Help Desk Specialist'), null);
  assert.equal(familyOf('Backend Developer'), null);
  assert.equal(familyOf('.NET Developer'), null);
  assert.equal(familyOf('Salesforce Administrator'), null);
  // "sales" inside another word is not the sales family.
  assert.equal(familyOf('Salesforce Consultant'), null);
});

test('enrich carries the family in role and category', () => {
  const sales = job({ title: 'Sales Executive' });
  assert.equal(sales.role, 'sales');
  assert.equal(sales.category, 'sales');
  assert.equal(sales.roleLabel, 'مبيعات');

  const dev = job({ title: 'Junior .NET Developer' });
  assert.equal(dev.role, 'backend');
  assert.equal(dev.category, 'tech');
  assert.equal(dev.roleLabel, 'Backend');
});

test('filter keeps family jobs and still drops everything else', () => {
  assert.equal(keep(job({ title: 'Sales Executive' }), cfg).keep, true);
  assert.equal(keep(job({ title: 'Math Teacher' }), cfg).keep, true);
  assert.equal(keep(job({ title: 'Marketing Specialist', location: 'Dubai, UAE' }), cfg).keep, true);
  // A family job outside Egypt/Gulf/remote is still out of scope.
  assert.equal(keep(job({ title: 'Sales Executive', location: 'Berlin' }), cfg).keep, false);
  assert.equal(keep(job({ title: 'Sales Executive', location: 'USA Only' }), cfg).keep, false);
  // Not a family, not technical.
  assert.equal(keep(job({ title: 'Restaurant Supervisor', description: '' }), cfg).keep, false);
});

test('the rotation reaches every family and never repeats a pair', () => {
  const seen = new Map();
  for (let slot = 0; slot < 8; slot += 1) {
    const ids = categoriesForRun(cfg, slot).map((c) => c.id);
    assert.equal(ids.length, cfg.nonTech.perRun);
    assert.equal(new Set(ids).size, ids.length, 'a pair must not repeat a family');
    ids.forEach((id) => seen.set(id, (seen.get(id) || 0) + 1));
  }
  const all = cfg.nonTech.categories.map((c) => c.id);
  assert.deepEqual([...seen.keys()].sort(), [...all].sort());
  seen.forEach((n, id) => assert.ok(n >= 2 && n <= 3, `${id} ran ${n} times in 8 slots`));
});

test('the slot follows the 3-hourly Jooble runs', () => {
  assert.equal(categorySlot(new Date(Date.UTC(2026, 11, 13, 0))), 0);
  assert.equal(categorySlot(new Date(Date.UTC(2026, 11, 13, 3))), 1);
  assert.equal(categorySlot(new Date(Date.UTC(2026, 11, 13, 21))), 7);
});

test('a day of Jooble stays under the 100 requests per key cap', () => {
  const runsPerDay = 8; // the workflow turns Jooble on every third hour
  const cats = cfg.nonTech.perRun;
  for (const country of joobleCountries(cfg.sources.jooble)) {
    const perRun = (country.queries || []).length + cats;
    const perDay = perRun * runsPerDay;
    assert.ok(perDay <= 100, `${country.code}: ${perDay} requests/day`);
  }
});

test('the manual override can ask for one family or all of them', () => {
  const all = categoriesForRun(cfg, 0);
  assert.ok(all.length > 0);
  process.env.JOBHUNTER_CATEGORIES = 'teaching';
  try {
    assert.deepEqual(categoriesForRun(cfg, 0).map((c) => c.id), ['teaching']);
    process.env.JOBHUNTER_CATEGORIES = 'all';
    assert.equal(categoriesForRun(cfg, 0).length, cfg.nonTech.categories.length);
  } finally {
    delete process.env.JOBHUNTER_CATEGORIES;
  }
});

test('the CV ranking never recommends a non-technical family', () => {
  const E = require('../docs/v2/cv-engine.js');
  for (const role of ['sales', 'admin', 'customer-support', 'operations', 'marketing', 'teaching']) {
    const job = { title: 'Storekeeper', role, location: 'Cairo, Egypt', company: 'Acme', bucket: 'egypt', tags: [], roleLabel: '' };
    assert.equal(E.eligibility(job).ok, false, `${role} must not be eligible`);
  }
  const dev = { title: 'Junior .NET Developer', role: 'backend', location: 'Cairo, Egypt', company: 'Acme', bucket: 'egypt', tags: [], roleLabel: 'Backend' };
  assert.equal(E.eligibility(dev).ok, true);
});
