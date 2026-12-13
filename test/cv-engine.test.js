const test = require('node:test');
const assert = require('node:assert');
const E = require('../docs/v2/cv-engine.js');

const CV = `Baraa Sameh Allam
Backend .NET Developer
Cairo, Egypt · +20 100 719 8527 · baraa.sameh.a@gmail.com
linkedin.com/in/baraa-sameh-dotnet · github.com/BaraaSameh · baraasamehswe.vercel.app

Summary
Backend-focused software engineer working with C# and ASP.NET Core. Built and shipped REST APIs,
payment integrations and SQL Server data layers for production clients.

Technical Skills
C#, ASP.NET Core, .NET 9, Entity Framework Core, SQL Server, LINQ, REST APIs, JWT, OAuth2, PayPal,
Swagger, Git, GitHub, Docker, HTML, CSS, JavaScript, Node.js, OOP, SOLID, Design Patterns, xUnit, Jira

Experience
Pulvent — Freelance Software Engineer (2026)
- Reviewed and refactored a legacy C# codebase, cutting API response time by 40% on the heaviest endpoint.
- Optimized SQL Server queries with indexes and EF Core projections, reducing page load from 3.2s to 0.9s.
- Deployed 5 client releases to production and fixed 60+ reported bugs.
Next Academy — Full-Stack .NET Instructor (2026)
- Taught ASP.NET Core and SQL Server to 50+ students across 4 cohorts.
- Built 12 guided projects covering REST APIs, authentication and Entity Framework Core.
Smart Co — IT & Technical Support Specialist (2025)
- Resolved 95% of hardware and network tickets within SLA; configured Windows Server and VPN access.
GDG Banha — Backend Team Lead (2025)
- Led a team of 6 building a Node.js and PostgreSQL service used by 300+ attendees.

Projects
Zenon — E-Commerce Backend (ASP.NET Core Web API, EF Core, SQL Server, JWT, PayPal)
- Architected a modular backend with hybrid authentication and integrated PayPal checkout.

Education
B.Sc. Computer Science & Information Technology, El Shorouk Academy (2025) — 70%
`;

test('parses sections, contact and skills', () => {
  const cv = E.parseCV(CV);
  assert.ok(cv.sections.includes('summary'));
  assert.ok(cv.sections.includes('skills'));
  assert.ok(cv.sections.includes('experience'));
  assert.ok(cv.sections.includes('education'));
  assert.equal(cv.contact.email, 'baraa.sameh.a@gmail.com');
  assert.match(cv.contact.phone, /100/);
  assert.match(cv.contact.linkedin, /linkedin\.com/);
  assert.match(cv.contact.github, /github\.com/);
  assert.ok(cv.skillIds.includes('csharp'));
  assert.ok(cv.skillIds.includes('aspnet'));
  assert.ok(cv.skillIds.includes('efcore'));
  assert.ok(cv.skillIds.includes('sqlserver'));
  assert.ok(cv.bullets.length >= 6, 'bullets: ' + cv.bullets.length);
  assert.ok(cv.metrics >= 3, 'metrics: ' + cv.metrics);
  assert.ok(cv.words > 100);
});

test('evaluation lands in a believable band and has all parts', () => {
  const cv = E.parseCV(CV);
  const ev = E.evaluate(cv);
  assert.equal(ev.parts.length, 7);
  assert.equal(ev.parts.reduce((n, p) => n + p.max, 0), 100);
  assert.ok(ev.total >= 60 && ev.total <= 100, 'total ' + ev.total);
  assert.ok(ev.grade.label);
});

test('a thin CV scores lower than the real one', () => {
  const thin = E.evaluate(E.parseCV('Ahmed Ali\nI am a hard working developer.\nI worked on some projects.'));
  const good = E.evaluate(E.parseCV(CV));
  assert.ok(thin.total < good.total, thin.total + ' < ' + good.total);
  assert.ok(thin.total < 55);
});

test('a .NET job outranks a sales job', () => {
  const cv = E.parseCV(CV);
  const net = { id: 'a', title: 'Junior .NET Backend Developer', role: 'backend', roleLabel: 'باك إند', bucket: 'egypt', tags: ['C#', 'ASP.NET Core', 'SQL Server'], postedAt: new Date().toISOString() };
  const sales = { id: 'b', title: 'Senior Sales Manager', role: 'other', roleLabel: 'أخرى', bucket: 'gulf', tags: ['Sales'], postedAt: new Date().toISOString() };
  const mNet = E.matchJob(cv, net);
  const mSales = E.matchJob(cv, sales);
  assert.ok(mNet.score >= 80, 'net ' + mNet.score);
  assert.ok(mSales.score <= 40, 'sales ' + mSales.score);
  assert.ok(mNet.matched.includes('C#'));
});

test('a senior Java job is penalised on both seniority and stack', () => {
  const cv = E.parseCV(CV);
  const java = { id: 'c', title: 'Senior Java Developer', role: 'backend', roleLabel: 'باك إند', bucket: 'worldwide', tags: ['Java', 'Spring'], postedAt: new Date().toISOString() };
  const m = E.matchJob(cv, java);
  assert.ok(m.score < 60, 'java ' + m.score);
  assert.ok(m.missing.includes('Java'));
});

test('rankJobs sorts by score and honours the limit', () => {
  const cv = E.parseCV(CV);
  const jobs = [
    { id: '1', title: 'Content Writer', role: 'other', bucket: 'worldwide', tags: [] },
    { id: '2', title: 'Junior .NET Developer', role: 'backend', bucket: 'egypt', tags: ['C#'] },
    { id: '3', title: 'Backend Engineer', role: 'backend', bucket: 'gulf', tags: ['ASP.NET Core', 'SQL Server'] },
  ];
  const ranked = E.rankJobs(cv, jobs, { limit: 2 });
  assert.equal(ranked.length, 2);
  assert.ok(['2', '3'].includes(ranked[0].job.id), 'a .NET/backend job leads: ' + ranked[0].job.id);
  assert.ok(ranked[0].match.score >= ranked[1].match.score);
  assert.ok(ranked[0].match.score > 70 && ranked[1].match.score > 70);
  // The content writer posting is not technical, so it never ranks at all.
  assert.ok(!ranked.some((r) => r.job.id === '1'));
  const all = E.rankJobs(cv, jobs, { includeIneligible: true });
  assert.equal(all[all.length - 1].job.id, '1');
});

test('tailorLite reuses real bullets and lists gaps', () => {
  const cv = E.parseCV(CV);
  const job = { id: 'x', title: 'Junior .NET Developer', company: 'Acme', tags: ['C#', 'Kubernetes'], role: 'backend' };
  const out = E.tailorLite(cv, job);
  assert.match(out.text, /Target role/);
  assert.match(out.text, /Kubernetes/);
  assert.ok(out.usedBullets > 0);
  assert.ok(cv.bullets.some((b) => out.text.includes(b)), 'draft must quote real bullets verbatim');
});

test('extractJson survives fences and chatter', () => {
  assert.deepEqual(E.extractJson('```json\n{"score": 71}\n```'), { score: 71 });
  assert.deepEqual(E.extractJson('Sure! {"score": 12, "x": "y"} hope that helps'), { score: 12, 'x': 'y' });
  assert.equal(E.extractJson('no json here'), null);
});

test('prompts carry the no-invention rule and the CV', () => {
  const cv = E.parseCV(CV);
  const job = { title: 'Junior .NET Developer', company: 'Acme', tags: ['C#'] };
  const rw = E.buildRewritePrompt(cv, job);
  assert.match(rw, /Never invent/);
  assert.match(rw, /Baraa Sameh Allam/);
  const ev = E.buildEvaluatePrompt(cv, job);
  assert.match(ev, /STRICT JSON/);
});

test('ineligible postings never enter the ranking', () => {
  const cv = E.parseCV(CV);
  const now = new Date().toISOString();
  const jobs = [
    { id: 'senior', title: 'Senior Node.js Software Engineer', role: 'backend', bucket: 'worldwide', tags: ['Node.js'], company: 'Tether', postedAt: now },
    { id: 'trustees', title: 'Join IHRB Board of Trustees', role: 'backend', bucket: 'remote-unknown', tags: [], company: 'Institute', postedAt: now },
    { id: 'usonly', title: '.NET Developer', role: 'backend', bucket: 'worldwide', tags: ['C#', 'SQL Server'], company: 'United States Department of Defense', postedAt: now },
    { id: 'manager', title: 'System Engineering Manager, Commercial', role: 'backend', bucket: 'worldwide', tags: ['C#'], company: 'purestorage', postedAt: now },
    { id: 'good', title: 'Junior .NET Developer', role: 'backend', bucket: 'egypt', tags: ['C#', 'SQL Server'], company: 'Acme Software', postedAt: now },
  ];
  const ranked = E.rankJobs(cv, jobs);
  assert.deepEqual(ranked.map((r) => r.job.id), ['good'], 'only the eligible job ranks');
  assert.equal(E.rankJobs(cv, jobs, { includeIneligible: true }).length, 5);

  assert.equal(E.matchJob(cv, jobs[0]).eligible, false);
  assert.ok(E.matchJob(cv, jobs[0]).blockReasons.some((r) => /senior/.test(r)));
  assert.ok(E.matchJob(cv, jobs[1]).blockReasons.some((r) => /تقنية/.test(r)));
  assert.ok(E.matchJob(cv, jobs[2]).blockReasons.some((r) => /مصر/.test(r)));
  assert.ok(E.matchJob(cv, jobs[3]).blockReasons.some((r) => /senior/.test(r)));
  assert.equal(E.matchJob(cv, jobs[4]).eligible, true);
});

test('a broken or recruiter company field costs points but keeps the job', () => {
  const cv = E.parseCV(CV);
  const base = { title: 'Junior .NET Developer', role: 'backend', bucket: 'egypt', tags: ['C#', 'SQL Server'], postedAt: new Date().toISOString() };
  const ok = E.matchJob(cv, Object.assign({}, base, { company: 'Acme Software' }));
  const junk = E.matchJob(cv, Object.assign({}, base, { company: 'Software Engineering· Full-time' }));
  const long = E.matchJob(cv, Object.assign({}, base, { company: 'Tether Holepunch – Senior Node.js Engineer – 100% Remote. What you will do: build things' }));
  const rec = E.matchJob(cv, Object.assign({}, base, { company: 'Horizon Talent UAE' }));
  assert.equal(junk.company.kind, 'unknown');
  assert.equal(long.company.kind, 'unknown');
  assert.equal(rec.company.kind, 'recruiter');
  assert.ok(junk.score < ok.score, 'junk ' + junk.score + ' < ok ' + ok.score);
  assert.ok(rec.score < ok.score, 'recruiter ' + rec.score + ' < ok ' + ok.score);
  assert.equal(junk.eligible, true, 'a bad company field is a penalty, not a block');
});

test('the noise list covers every excludeTitle entry in config.json', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.json'), 'utf8'));
  const missing = cfg.noise.excludeTitle.filter((w) => !E.NOISE_TITLE.test(w));
  assert.deepEqual(missing, [], 'not covered by NOISE_TITLE: ' + missing.join(', '));
});

test('matching is fast enough for a few thousand jobs', () => {
  const cv = E.parseCV(CV);
  const jobs = Array.from({ length: 3000 }, (_, i) => ({
    id: String(i), title: i % 3 ? 'Senior .NET Developer' : 'Junior Backend Engineer',
    role: 'backend', bucket: 'egypt', tags: ['C#', 'SQL'], postedAt: new Date().toISOString(),
  }));
  const t0 = Date.now();
  E.rankJobs(cv, jobs);
  const ms = Date.now() - t0;
  assert.ok(ms < 1500, 'took ' + ms + 'ms');
  console.log('rank 3000 jobs in', ms, 'ms');
});

// ── a CV that did not come through ──────────────────────────
// The page used to score these as "every skill missing". They must be reported
// as a reading failure instead, and nothing may be assumed in their place.

test('a thin extraction is reported as a reading failure, not scored', () => {
  const thin = `Baraa Sameh Allam
Cairo, Egypt | +201036854836 | Baraa.Sameh.a@gmail.com
SUMMARY
Lines about work that was done over the years and what came of it in the end for a client.
TECHNICAL SKILLS
A list of things that are known and used in the work that was described above here and there.
WORK EXPERIENCE
- Did the thing that was needed for the client and shipped it on time for them to use.
- Worked with the team on the project and delivered the parts that were assigned to me then.
EDUCATION
Some school somewhere in a city.`;
  const { cv, check } = E.parseCVSafe(thin);
  assert.equal(check.ok, false);
  assert.ok(['short', 'noskills'].includes(check.reason), check.reason);
  assert.equal(check.skills, 0);
  assert.ok(cv); // still parseable, so the page can show what it got
});

test('a full CV passes the extraction check', () => {
  const { cv, check } = E.parseCVSafe(CV);
  assert.equal(check.ok, true, JSON.stringify(check));
  assert.ok(check.words > 120);
  assert.ok(check.skills >= 10);
});

test('nothing extracted at all is its own reason', () => {
  const { check } = E.parseCVSafe('   \n\n  ');
  assert.equal(check.ok, false);
  assert.equal(check.reason, 'empty');
});

test('invisible junk does not hide the skills', () => {
  const dirty = CV.replace(/C#/g, 'C\u200b#').replace(/SQL Server/g, 'SQL\u00a0Server');
  const { cv, check } = E.parseCVSafe(dirty);
  assert.equal(check.ok, true);
  assert.ok(cv.skillIds.includes('csharp'), 'csharp survives zero-width');
  assert.ok(cv.skillIds.includes('sqlserver'), 'sqlserver survives nbsp');
  assert.equal(E.sanitizeText('C\u200b#').includes('\u200b'), false);
});

test('letter-spaced text is repaired before the read is called a failure', () => {
  const spaced = 'TECHNICAL SKILLS\nC # , A S P . N E T C O R E , S Q L S E R V E R , G I T';
  assert.equal(E.detectSkillIds(spaced).length, 0, 'plain read finds nothing');
  const ids = E.detectSkillIds(E.repairLetterSpacing(spaced));
  assert.ok(ids.includes('csharp'), ids.join(','));
  assert.ok(ids.includes('sqlserver'), ids.join(','));
  assert.ok(ids.includes('git'), ids.join(','));
});

// ── the CV is the only profile the ranking uses ─────────────

test('titles, roles and years come from the CV text', () => {
  const cv = E.parseCV(CV);
  assert.ok(cv.titles.some((t) => /Engineer/i.test(t)), cv.titles.join('|'));
  assert.ok(cv.titles.some((t) => /Instructor/i.test(t)), cv.titles.join('|'));
  assert.ok(cv.roles.includes('backend'), cv.roles.join(','));
  assert.ok(cv.yearsExperience >= 1 && cv.yearsExperience < 10, String(cv.yearsExperience));
});

test('a CV with no experience dates assumes nothing', () => {
  const cv = E.parseCV('Ahmed Ali\nSkills\nC#, SQL Server, Git\n');
  assert.equal(cv.yearsExperience, 0);
});

test('a job in a track the CV shows outranks the same job without it', () => {
  const cv = E.parseCV(CV);
  const noRoles = Object.assign({}, cv, { roles: [], yearsExperience: 0 });
  const job = { id: 'x', title: 'Backend Developer', role: 'backend', roleLabel: 'باك إند', bucket: 'egypt', tags: ['C#', 'SQL Server'], postedAt: new Date().toISOString() };
  assert.ok(E.matchJob(cv, job).score >= E.matchJob(noRoles, job).score);
});

test('seniority is judged against the CV years, not an assumption', () => {
  const junior = E.parseCV(CV);
  const senior = Object.assign({}, junior, { yearsExperience: 8 });
  const job = { id: 's', title: 'Senior .NET Developer', role: 'backend', roleLabel: 'باك إند', bucket: 'egypt', tags: ['C#'], postedAt: new Date().toISOString() };
  assert.ok(E.matchJob(senior, job).parts.seniority > E.matchJob(junior, job).parts.seniority);
});
