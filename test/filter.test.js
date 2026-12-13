'use strict';

const test = require('node:test');
const assert = require('node:assert');

const cfg = require('../config.json');
const { enrich, roleType, isJunior, locationBucket } = require('../src/normalise');
const { keep, isFresh } = require('../src/filter');
const { dedupe } = require('../src/dedupe');

function job(overrides = {}) {
  return enrich({
    id: 'x',
    source: 'test',
    sourceName: 'test',
    title: 'Junior .NET Developer',
    company: 'Acme',
    location: 'Cairo, Egypt',
    remote: false,
    url: 'https://example.com/1',
    postedAt: new Date().toISOString(),
    salary: null,
    tags: [],
    description: '',
    ...overrides,
  }, cfg);
}

test('role types come from the title', () => {
  assert.equal(roleType('Junior .NET Developer'), 'backend');
  assert.equal(roleType('Technical Support Engineer L1'), 'support');
  assert.equal(roleType('QA Automation Engineer'), 'qa');
  assert.equal(roleType('Data Analyst'), 'data');
  assert.equal(roleType('Senior Full Stack Engineer'), 'fullstack');
});

test('junior and intern titles are flagged', () => {
  assert.equal(isJunior('Software Engineering Intern'), true);
  assert.equal(isJunior('Junior Backend Developer'), true);
  assert.equal(isJunior('Senior Backend Developer'), false);
});

test('locations land in the right bucket', () => {
  assert.equal(locationBucket(job({ location: 'Cairo, Egypt' }), cfg), 'egypt');
  assert.equal(locationBucket(job({ location: 'Dubai, UAE' }), cfg), 'gulf');
  assert.equal(locationBucket(job({ location: 'Worldwide' }), cfg), 'worldwide');
  assert.equal(locationBucket(job({ location: 'USA Only' }), cfg), 'blocked');
  assert.equal(locationBucket(job({ location: 'Berlin' }), cfg), 'other');
  assert.equal(locationBucket(job({ location: '', remote: true }), cfg), 'remote-unknown');
});

test('filter keeps a wide technical range and drops noise', () => {
  assert.equal(keep(job(), cfg).keep, true);
  assert.equal(keep(job({ title: 'Nurse' }), cfg).keep, false);
  assert.equal(keep(job({ title: 'Backend Engineer', location: 'USA Only' }), cfg).keep, false);
  assert.equal(keep(job({ title: 'Warehouse Operator', location: 'Cairo, Egypt' }), cfg).keep, false);
  // Non-technical titles now have sections of their own: kept, not noise.
  assert.equal(keep(job({ title: 'Account Executive' }), cfg).keep, true);
});

test('duplicates from two boards collapse to one', () => {
  const a = job({ source: 'remoteok', title: 'Senior Backend Engineer', company: 'Acme Inc' });
  const b = job({ source: 'jobicy', title: 'Senior Backend Engineer', company: 'Acme', url: 'https://example.com/2' });
  const out = dedupe([a, b]);
  assert.equal(out.length, 1);
});

test('old postings are dropped by maxAgeDays', () => {
  const old = job({ postedAt: new Date(Date.now() - 40 * 86400000).toISOString() });
  assert.equal(isFresh(old, 21), false);
});
