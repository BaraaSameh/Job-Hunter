'use strict';

const crypto = require('node:crypto');

// One polite user agent for every source.
const UA = 'JobHunter/1.0 (personal job digest; node-fetch)';

async function getText(url, { timeout = 30000, headers = {} } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: '*/*', ...headers },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} - ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function getJson(url, opts) {
  const body = await getText(url, opts);
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`bad JSON from ${url}`);
  }
}

function hash(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 12);
}

const ENTITIES = {
  '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#x27;': "'", '&#39;': "'",
  '&lt;': '<', '&gt;': '>', '&mdash;': '-', '&ndash;': '-', '&hellip;': '...',
  '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"',
};

function stripHtml(html = '') {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(text = '') {
  return String(text).replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

function parseDate(value) {
  if (!value && value !== 0) return null;
  if (typeof value === 'number') {
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function daysAgo(iso, now = Date.now()) {
  if (!iso) return null;
  return Math.floor((now - new Date(iso).getTime()) / 86400000);
}

module.exports = { getText, getJson, hash, stripHtml, decodeEntities, parseDate, daysAgo, UA };
