'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { runSources } = require('./sources');
const { enrich } = require('./normalise');
const { keep, isFresh } = require('./filter');
const { dedupe, splitNew, updateSeen, loadSeen } = require('./dedupe');
const { buildMarkdown, buildText, buildJson } = require('./digest');
const { sendDigest } = require('./deliver');
const { pushJobs, logRun, conf } = require('./supabase');

const ROOT = path.resolve(__dirname, '..');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function today() {
  // Cairo date, so a 05:30 UTC run still labels the digest with the local day.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dry = args.has('--dry');
  const useState = !args.has('--no-state');
  const cfg = readJson(path.join(ROOT, 'config.json'), null);
  if (!cfg) throw new Error('config.json is missing');

  // The workflow runs hourly for the free boards, but Jooble keys are capped at
  // 100 requests a day, so those runs happen every third hour: JOBHUNTER_JOOBLE=0
  // switches the country feeds off for the runs in between.
  if (process.env.JOBHUNTER_JOOBLE === '0' && cfg.sources && cfg.sources.jooble) {
    cfg.sources.jooble.enabled = false;
    console.log('jooble: off for this run (JOBHUNTER_JOOBLE=0)');
  }

  const outDir = path.join(ROOT, 'out');
  const docsDir = path.join(ROOT, 'docs');
  const stateFile = path.join(ROOT, 'state', 'seen.json');

  console.log('JobHunter: fetching sources...');
  const results = await runSources(cfg);

  const collected = [];
  const stats = { sources: [], collected: 0, sourcesOk: 0 };
  for (const result of results) {
    stats.sources.push({ name: result.name, label: result.label, count: result.count, error: result.error, skipped: result.skipped });
    if (result.skipped) {
      console.log(`  ${result.label || result.name}: skipped (${result.skipped})`);
      continue;
    }
    if (result.note) console.log(`  ${result.label || result.name}: partial (${result.note})`);
    if (result.error) {
      console.error(`  ${result.label || result.name}: ${result.error}`);
      continue;
    }
    stats.sourcesOk += 1;
    console.log(`  ${result.label}: ${result.count} (${result.ms} ms)`);
    collected.push(...result.jobs);
  }
  stats.collected = collected.length;

  const now = Date.now();
  const reasons = new Map();
  const kept = [];
  for (const job of collected.map((j) => enrich(j, cfg))) {
    const verdict = keep(job, cfg);
    if (!verdict.keep) {
      reasons.set(verdict.reason, (reasons.get(verdict.reason) || 0) + 1);
      continue;
    }
    if (!isFresh(job, cfg.maxAgeDays, now)) {
      reasons.set('too-old', (reasons.get('too-old') || 0) + 1);
      continue;
    }
    kept.push(job);
  }

  const unique = dedupe(kept);
  const seen = useState ? loadSeen(readJson(stateFile, {})) : {};
  const { fresh, old } = splitNew(unique, seen);
  const jobs = [...fresh, ...old].sort((a, b) => String(b.postedAt || '').localeCompare(String(a.postedAt || '')));

  const date = today();
  const payload = {
    jobs,
    stats,
    date,
    perSection: cfg.digest.perSection,
    maxTotal: cfg.digest.maxTotal,
  };
  const markdown = buildMarkdown(payload);
  const text = buildText(payload);
  const json = buildJson(payload);

  writeJson(path.join(outDir, `digest-${date}.json`), json);
  fs.writeFileSync(path.join(outDir, `digest-${date}.md`), markdown);
  writeJson(path.join(docsDir, 'jobs.json'), json);

  if (useState) writeJson(stateFile, updateSeen(seen, unique, date));

  const dropped = [...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(', ');
  console.log(`\ncollected=${collected.length} kept=${jobs.length} new=${fresh.length} dropped(${dropped || 'none'})`);
  console.log(`written: out/digest-${date}.md, out/digest-${date}.json, docs/jobs.json`);

  // v2: mirror the same run into Supabase (skipped silently when no keys).
  try {
    const pushed = await pushJobs(jobs);
    if (pushed.skipped) console.log(`supabase skipped: ${pushed.skipped}`);
    else console.log(`supabase: ${pushed.pushed} jobs upserted`);
    await logRun(stats, jobs.length, fresh.length, null);
  } catch (err) {
    console.error(`supabase push failed: ${err.message}`);
    await logRun(stats, jobs.length, fresh.length, err.message);
    // A failed push must not lose the files or the email.
    if (process.env.JOBHUNTER_STRICT === '1') process.exitCode = 1;
  }

  if (!dry && (cfg.email.enabled || args.has('--email'))) {
    const subject = `${cfg.email.subjectPrefix || '[JobHunter]'} ${date} — ${fresh.length} new, ${jobs.length} total`;
    try {
      const sent = await sendDigest({
        subject,
        text,
        markdown,
        to: process.env.MAIL_TO,
      });
      if (sent.sent) console.log(`email sent to ${sent.to} (${sent.messageId})`);
      else console.warn(`email skipped: ${sent.reason}`);
    } catch (err) {
      // A failed email must not lose the digest files or the state update.
      console.error(`email failed: ${err.message}`);
    }
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
