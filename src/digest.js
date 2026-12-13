'use strict';

const { daysAgo } = require('./util');

const BUCKETS = [
  { key: 'egypt', label: 'مصر' },
  { key: 'gulf', label: 'الخليج' },
  { key: 'worldwide', label: 'ريموت - العالم كله' },
  { key: 'remote-unknown', label: 'ريموت - المكان مش مذكور' },
];

const ROLE_LABELS = {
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
  sales: 'مبيعات',
  admin: 'أدمن ومكتب',
  'customer-support': 'دعم عملاء',
  operations: 'عمليات ولوجستيك',
  marketing: 'تسويق وسوشيال',
  teaching: 'تدريس',
};

function escapeCell(value = '') {
  return String(value).replace(/\|/g, '/').replace(/\n/g, ' ').trim();
}

function ageLabel(job) {
  const days = daysAgo(job.postedAt);
  if (days === null) return '؟';
  if (days <= 0) return 'النهاردة';
  if (days === 1) return 'امبارح';
  return `${days} يوم`;
}

function bySection(jobs) {
  const sections = new Map(BUCKETS.map((b) => [b.key, []]));
  for (const job of jobs) {
    if (!sections.has(job.bucket)) sections.set(job.bucket, []);
    sections.get(job.bucket).push(job);
  }
  return sections;
}

function sortJobs(jobs) {
  return [...jobs].sort((a, b) => {
    if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
    return String(b.postedAt || '').localeCompare(String(a.postedAt || ''));
  });
}

function buildMarkdown({ jobs, stats, date, perSection, maxTotal }) {
  const newCount = jobs.filter((j) => j.isNew).length;
  const sections = bySection(sortJobs(jobs));
  const lines = [];
  lines.push(`# JobHunter — ${date}`);
  lines.push('');
  lines.push(`اتجمع ${stats.collected} إعلان من ${stats.sourcesOk} مصدر، بعد الفلترة والتكرار فاضل **${jobs.length}**، فيهم **${newCount}** جديد.`);
  lines.push('');
  lines.push('> الإعلانات دي من APIs رسمية ومجانية. اللينك بيوديك للإعلان الأصلي، والمصدر مكتوب جنبه.');
  lines.push('');

  let written = 0;
  for (const bucket of BUCKETS) {
    const list = sections.get(bucket.key) || [];
    if (!list.length) continue;
    lines.push(`## ${bucket.label} (${list.length})`);
    lines.push('');
    const room = Math.max(0, Math.min(perSection, maxTotal - written));
    if (!room) {
      lines.push(`_${list.length} إعلان في القسم ده — شوفهم في صفحة الويب._`);
      lines.push('');
      continue;
    }
    lines.push('| | الوظيفة | الشركة | النوع | المكان | المصدر | نُشر |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const job of list.slice(0, room)) {
      const flag = job.isNew ? '🆕' : '';
      lines.push(`| ${flag} | [${escapeCell(job.title)}](${job.url}) | ${escapeCell(job.company || '-')} | ${ROLE_LABELS[job.role] || job.role}${job.junior ? ' / junior' : ''} | ${escapeCell(job.location || '-')} | ${job.sourceName} | ${ageLabel(job)} |`);
      written += 1;
    }
    const rest = list.length - room;
    if (rest > 0) {
      lines.push('');
      lines.push(`_+${rest} إعلان تانيين في نفس القسم موجودين في صفحة الويب._`);
    }
    lines.push('');
  }

  if (!jobs.length) {
    lines.push('مفيش نتايج النهاردة بعد الفلترة. لو ده اتكرر، وسّع الكلمات في `config.json` أو زوّد `maxAgeDays`.');
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push('### حالة المصادر');
  lines.push('');
  for (const source of stats.sources) {
    const state = source.error ? `فشل: ${source.error}` : source.skipped ? `متخطى (${source.skipped})` : `${source.count} إعلان`;
    lines.push(`- ${source.label || source.name}: ${state}`);
  }
  lines.push('');
  return lines.join('\n');
}

function buildText({ jobs, stats, date }) {
  const newCount = jobs.filter((j) => j.isNew).length;
  const sections = bySection(sortJobs(jobs));
  const lines = [`JobHunter — ${date}`, `${jobs.length} إعلان (${newCount} جديد) من ${stats.sourcesOk} مصدر`, ''];
  for (const bucket of BUCKETS) {
    const list = sections.get(bucket.key) || [];
    if (!list.length) continue;
    lines.push(`== ${bucket.label} (${list.length}) ==`);
    for (const job of list) {
      lines.push(`${job.isNew ? '[جديد] ' : ''}${job.title} — ${job.company || '-'} — ${job.location || '-'} — ${job.sourceName}`);
      lines.push(`  ${job.url}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function buildJson({ jobs, stats, date }) {
  return {
    generatedAt: new Date().toISOString(),
    date,
    stats: {
      collected: stats.collected,
      sourcesOk: stats.sourcesOk,
      sources: stats.sources.map((s) => ({ name: s.name, label: s.label, count: s.count, error: s.error || null })),
    },
    count: jobs.length,
    newCount: jobs.filter((j) => j.isNew).length,
    jobs: jobs.map((j) => ({
      id: j.id,
      title: j.title,
      company: j.company,
      role: j.role,
      roleLabel: ROLE_LABELS[j.role] || j.role,
      junior: j.junior,
      bucket: j.bucket,
      location: j.location,
      remote: j.remote,
      source: j.source,
      sourceName: j.sourceName,
      url: j.url,
      postedAt: j.postedAt,
      salary: j.salary,
      tags: j.tags,
      isNew: Boolean(j.isNew),
    })),
  };
}

module.exports = { buildMarkdown, buildText, buildJson, ROLE_LABELS, BUCKETS };
