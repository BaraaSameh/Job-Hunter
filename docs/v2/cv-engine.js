/* JobHunter v2 — CV engine.
   Pure functions: parse a CV, score it, match it against stored jobs, and build
   a job-tailored draft. No network, no DOM, so it runs the same in the page and
   under `node --test`.

   Everything here works from the CV text the person pasted or uploaded. Nothing
   is uploaded anywhere: matching and scoring happen in the browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CVEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── skill vocabulary ─────────────────────────────────────
  // w = how much a skill counts. 3 = the core of a .NET backend profile,
  // 2 = used regularly, 1 = nice to have or another stack.
  const SKILLS = [
    { id: 'csharp', label: 'C#', w: 3, re: /(^|[^a-z0-9])c#|csharp|c sharp/i },
    { id: 'dotnet', label: '.NET', w: 3, re: /(^|[^a-z0-9])\.net\b|dotnet/i },
    { id: 'aspnet', label: 'ASP.NET Core', w: 3, re: /asp\.?\s?net(\s*core)?/i },
    { id: 'efcore', label: 'EF Core', w: 3, re: /ef\s*core|entity\s*framework/i },
    { id: 'sqlserver', label: 'SQL Server', w: 3, re: /sql\s*server|mssql|t-?sql/i },
    { id: 'sql', label: 'SQL', w: 2, re: /\bsql\b/i },
    { id: 'rest', label: 'REST API', w: 3, re: /\brest(ful)?\b|web\s*api|\bapis?\b/i },
    { id: 'git', label: 'Git', w: 3, re: /\bgit\b/i },
    { id: 'github', label: 'GitHub', w: 2, re: /github/i },
    { id: 'oop', label: 'OOP', w: 2, re: /\boop\b|object[-\s]*oriented/i },
    { id: 'linq', label: 'LINQ', w: 2, re: /\blinq\b/i },
    { id: 'jwt', label: 'JWT', w: 2, re: /\bjwt\b/i },
    { id: 'oauth', label: 'OAuth', w: 2, re: /\boauth2?\b/i },
    { id: 'paypal', label: 'PayPal', w: 2, re: /paypal/i },
    { id: 'stripe', label: 'Stripe', w: 1, re: /stripe/i },
    { id: 'azure', label: 'Azure', w: 2, re: /\bazure\b/i },
    { id: 'aws', label: 'AWS', w: 1, re: /\baws\b|amazon\s*web\s*services/i },
    { id: 'docker', label: 'Docker', w: 2, re: /\bdocker\b/i },
    { id: 'k8s', label: 'Kubernetes', w: 1, re: /kubernetes|\bk8s\b/i },
    { id: 'cicd', label: 'CI/CD', w: 2, re: /\bci\s*\/?\s*cd\b|continuous\s+(integration|delivery|deployment)/i },
    { id: 'js', label: 'JavaScript', w: 2, re: /\bjavascript\b|\bjs\b/i },
    { id: 'ts', label: 'TypeScript', w: 2, re: /typescript/i },
    { id: 'react', label: 'React', w: 1, re: /\breact(\.js)?\b/i },
    { id: 'node', label: 'Node.js', w: 2, re: /\bnode(\.js)?\b/i },
    { id: 'express', label: 'Express', w: 1, re: /\bexpress(\.js)?\b/i },
    { id: 'html', label: 'HTML', w: 2, re: /\bhtml5?\b/i },
    { id: 'css', label: 'CSS', w: 2, re: /\bcss3?\b|\bsass\b|\bscss\b/i },
    { id: 'bootstrap', label: 'Bootstrap', w: 1, re: /bootstrap/i },
    { id: 'tailwind', label: 'Tailwind', w: 1, re: /tailwind/i },
    { id: 'python', label: 'Python', w: 1, re: /\bpython\b/i },
    { id: 'java', label: 'Java', w: 1, re: /\bjava\b(?!script)/i },
    { id: 'php', label: 'PHP', w: 1, re: /\bphp\b/i },
    { id: 'laravel', label: 'Laravel', w: 1, re: /laravel/i },
    { id: 'ruby', label: 'Ruby', w: 1, re: /\bruby\b/i },
    { id: 'go', label: 'Go', w: 1, re: /\bgolang\b|\bgo\s*(lang)?\b(?=\s*(developer|engineer))/i },
    { id: 'rust', label: 'Rust', w: 1, re: /\brust\b/i },
    { id: 'kotlin', label: 'Kotlin', w: 1, re: /\bkotlin\b/i },
    { id: 'swift', label: 'Swift', w: 1, re: /\bswift\b/i },
    { id: 'cpp', label: 'C++', w: 1, re: /(^|[^a-z0-9])c\+\+/i },
    { id: 'mongodb', label: 'MongoDB', w: 2, re: /mongo(db)?/i },
    { id: 'postgres', label: 'PostgreSQL', w: 2, re: /postgres(ql)?/i },
    { id: 'mysql', label: 'MySQL', w: 2, re: /\bmysql\b/i },
    { id: 'redis', label: 'Redis', w: 1, re: /\bredis\b/i },
    { id: 'rabbitmq', label: 'RabbitMQ', w: 1, re: /rabbit\s*mq|message\s*broker|\bkafka\b/i },
    { id: 'microservices', label: 'Microservices', w: 2, re: /micro\s*services?/i },
    { id: 'cleanarch', label: 'Clean Architecture', w: 2, re: /clean\s*architecture|layered\s*architecture|onion\s*architecture/i },
    { id: 'patterns', label: 'Design Patterns', w: 2, re: /design\s*patterns?/i },
    { id: 'solid', label: 'SOLID', w: 2, re: /\bsolid\b/i },
    { id: 'unittest', label: 'Unit Testing', w: 2, re: /unit\s*test|xunit|nunit|mstest|jest|pytest/i },
    { id: 'agile', label: 'Agile / Scrum', w: 2, re: /\bagile\b|\bscrum\b|\bkanban\b/i },
    { id: 'jira', label: 'Jira', w: 1, re: /\bjira\b/i },
    { id: 'linux', label: 'Linux', w: 2, re: /\blinux\b|\bubuntu\b|\bcentos\b/i },
    { id: 'winserver', label: 'Windows Server', w: 2, re: /windows\s*server|active\s*directory/i },
    { id: 'networking', label: 'Networking', w: 2, re: /\bnetwork(ing)?\b|\btcp\/?ip\b|\bdns\b|\bvpn\b|\blan\b|\bwan\b|\brouter/i },
    { id: 'itil', label: 'ITIL', w: 1, re: /\bitil\b|\bsla\b/i },
    { id: 'swagger', label: 'Swagger / OpenAPI', w: 2, re: /swagger|openapi/i },
    { id: 'postman', label: 'Postman', w: 1, re: /postman/i },
    { id: 'supabase', label: 'Supabase', w: 1, re: /supabase/i },
    { id: 'vercel', label: 'Vercel', w: 1, re: /vercel|netlify/i },
    { id: 'wpf', label: 'WPF', w: 1, re: /\bwpf\b/i },
    { id: 'winforms', label: 'WinForms', w: 1, re: /win\s*forms?/i },
    { id: 'blazor', label: 'Blazor', w: 1, re: /blazor/i },
    { id: 'signalr', label: 'SignalR', w: 1, re: /signalr/i },
    { id: 'grpc', label: 'gRPC', w: 1, re: /\bgrpc\b/i },
    { id: 'graphql', label: 'GraphQL', w: 1, re: /graphql/i },
    { id: 'ml', label: 'Machine Learning', w: 1, re: /machine\s*learning|deep\s*learning|\btensorflow\b|\bpytorch\b/i },
    { id: 'powerbi', label: 'Power BI', w: 1, re: /power\s*bi/i },
    { id: 'excel', label: 'Excel', w: 1, re: /\bexcel\b/i },
    { id: 'powershell', label: 'PowerShell', w: 1, re: /powershell/i },
    { id: 'bash', label: 'Bash', w: 1, re: /\bbash\b|shell\s*script/i },
    { id: 'nginx', label: 'Nginx', w: 1, re: /nginx/i },
    { id: 'wordpress', label: 'WordPress', w: 1, re: /wordpress/i },
    { id: 'flutter', label: 'Flutter', w: 1, re: /flutter/i },
    { id: 'android', label: 'Android', w: 1, re: /\bandroid\b/i },
    { id: 'ios', label: 'iOS', w: 1, re: /\bios\b/i },
    { id: 'mulesoft', label: 'MuleSoft', w: 1, re: /mulesoft/i },
    { id: 'salesforce', label: 'Salesforce', w: 1, re: /salesforce/i },
    { id: 'sap', label: 'SAP', w: 1, re: /\bsap\b/i },
    { id: 'oracle', label: 'Oracle', w: 1, re: /\boracle\b/i },
  ];

  const SKILL_BY_ID = SKILLS.reduce((m, s) => { m[s.id] = s; return m; }, {});

  function detectSkills(text) {
    const t = String(text || '');
    const out = [];
    for (const s of SKILLS) {
      if (s.re.test(t)) out.push(s);
    }
    return out;
  }

  function detectSkillIds(text) {
    return detectSkills(text).map((s) => s.id);
  }

  // ── CV parsing ───────────────────────────────────────────
  const SECTION_ALIASES = [
    ['summary', /^(professional\s+)?(summary|profile|about(\s+me)?|objective|career\s+objective)\b/i],
    ['skills', /^(technical\s+)?(skills?|technologies|tech\s+stack|competenc(y|ies)|tools)\b/i],
    ['experience', /^((work|professional|employment)\s+)?(experience|history)\b/i],
    ['projects', /^(personal\s+|key\s+)?projects?\b/i],
    ['education', /^(education|academic)\b/i],
    ['certificates', /^(certificates?|certifications?|courses?|training)\b/i],
    ['languages', /^languages?\b/i],
    ['leadership', /^(leadership|activities|volunteering|extracurricular)\b/i],
    ['achievements', /^(achievements?|awards?|honors?)\b/i],
  ];

  const ACTION_VERBS = [
    'built', 'build', 'developed', 'develop', 'designed', 'implemented', 'implement', 'led', 'lead',
    'architected', 'created', 'created', 'migrated', 'integrated', 'optimized', 'optimised', 'automated',
    'reduced', 'improved', 'increased', 'delivered', 'refactored', 'mentored', 'taught', 'trained',
    'deployed', 'maintained', 'supported', 'managed', 'launched', 'shipped', 'resolved', 'fixed',
    'analyzed', 'analysed', 'documented', 'configured', 'installed', 'tested', 'reviewed', 'owned',
    'coordinated', 'collaborated', 'initiated', 'streamlined', 'scaled', 'secured', 'diagnosed',
  ];

  const WEAK_PHRASES = [
    'responsible for', 'duties included', 'worked on', 'helped with', 'assisted with',
    'was tasked', 'in charge of', 'team player', 'hard worker', 'hard-working', 'detail-oriented',
    'detail oriented', 'passionate about', 'familiar with', 'exposure to', 'knowledge of',
    'good communication skills', 'ability to work under pressure',
  ];

  function splitSections(text) {
    const lines = String(text || '').split('\n');
    const marks = [];
    lines.forEach((line, i) => {
      const bare = line.replace(/[:•\-–—\s]+$/g, '').replace(/^[^\p{L}]+/u, '').trim();
      if (!bare || bare.length > 46) return;
      if (bare.split(/\s+/).length > 4) return;
      for (const [key, re] of SECTION_ALIASES) {
        if (re.test(bare)) { marks.push({ key, i }); break; }
      }
    });
    const sections = {};
    marks.forEach((m, idx) => {
      const end = idx + 1 < marks.length ? marks[idx + 1].i : lines.length;
      const body = lines.slice(m.i + 1, end).join('\n').trim();
      if (!sections[m.key]) sections[m.key] = body;
    });
    return { sections, marks, lines };
  }

  function bulletsOf(text, sections) {
    const lines = String(text || '').split('\n');
    const out = [];
    for (const line of lines) {
      const m = line.match(/^\s*(?:[•▪◦‣·*\-–—]|\d+[.)])\s+(.+)$/);
      if (m && m[1].trim().length > 3) out.push(m[1].trim());
    }
    if (out.length >= 3) return out;
    // No bullet glyphs survived the PDF copy: fall back to sentence-ish lines.
    const pool = Object.keys(sections).length
      ? Object.values(sections).join('\n')
      : text;
    return String(pool || '').split('\n')
      .map((l) => l.trim())
      .filter((l) => l.split(/\s+/).length >= 6 && l.length < 400);
  }

  function contactOf(text) {
    const t = String(text || '');
    const email = (t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0] || '';
    const phoneMatch = t.match(/(?:\+|00)?\d[\d\s().-]{8,17}\d/);
    const phone = phoneMatch ? phoneMatch[0].trim() : '';
    const linkedin = (t.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/[^\s)|,]+/i) || [])[0] || '';
    const github = (t.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[^\s)|,]+/i) || [])[0] || '';
    const urls = t.match(/https?:\/\/[^\s)|,]+/gi) || [];
    const portfolio = urls.find((u) => !/linkedin\.com|github\.com/i.test(u)) || '';
    const name = (String(text || '').split('\n').map((l) => l.trim()).find((l) => l && l.length < 42 && /^[A-Za-z\u0600-\u06FF][A-Za-z\u0600-\u06FF\s.'-]+$/.test(l))) || '';
    return { email, phone, linkedin, github, portfolio, name };
  }

  // ── text hygiene ─────────────────────────────────────────
  // PDF text arrives with invisible junk: zero-width spaces inside words,
  // non-breaking spaces, soft hyphens left at wrapped line ends. Any of them
  // makes "C#" stop looking like "C#", so the text is cleaned once, before
  // anything reads it.
  const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g;

  function sanitizeText(input) {
    let t = String(input == null ? '' : input);
    t = t.replace(/\r\n?/g, '\n').replace(ZERO_WIDTH, '');
    t = t.replace(/[\u00A0\u2007\u202F]/g, ' ');
    // A word broken across lines: "maintain-\nability" is one word.
    t = t.replace(/([A-Za-z])-\n\s*([a-z])/g, '$1$2');
    t = t.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
    return t.replace(/\n{3,}/g, '\n\n').trim();
  }

  // Some PDFs give every glyph its own word: "T E C H N I C A L  S K I L L S".
  // Only used as a retry after a normal read found no skills at all.
  function repairLetterSpacing(text) {
    const lines = String(text || '').split('\n').map((line) => {
      const parts = line.trim().split(/\s+/).filter(Boolean);
      if (parts.length < 6) return line;
      const singles = parts.filter((p) => p.length <= 2).length;
      return singles / parts.length >= 0.6 ? parts.join('') : line;
    });
    return lines.join('\n');
  }

  // ── did the file actually come through? ──────────────────
  // A CV that scores 0 on every skill is a reading failure, not a CV with no
  // skills. This says so, and the page shows it instead of a score.
  const MIN_CV_WORDS = 120;

  function extractionCheck(cv) {
    const words = cv && cv.words ? cv.words : 0;
    const skills = cv && cv.skillIds ? cv.skillIds.length : 0;
    const chars = cv && cv.raw ? cv.raw.replace(/\s/g, '').length : 0;
    if (!chars) return { ok: false, reason: 'empty', words, skills };
    if (words < MIN_CV_WORDS) return { ok: false, reason: 'short', words, skills };
    if (!skills) return { ok: false, reason: 'noskills', words, skills };
    return { ok: true, reason: '', words, skills };
  }

  function parseCV(text) {
    const raw = String(text || '').replace(/\r/g, '');
    const words = raw.trim() ? raw.trim().split(/\s+/).length : 0;
    const { sections, marks } = splitSections(raw);
    const bullets = bulletsOf(raw, sections);
    const contact = contactOf(raw);
    const skills = detectSkills(raw);
    const lower = raw.toLowerCase();

    const metrics = bullets.filter((b) => /\d/.test(b)).length;
    const weak = WEAK_PHRASES.filter((p) => lower.includes(p));
    const firstPerson = (raw.match(/\b(I|my|me)\b/g) || []).length;
    const actionStart = bullets.filter((b) => ACTION_VERBS.includes(String(b).split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, ''))).length;
    const avgWords = bullets.length ? Math.round(bullets.reduce((n, b) => n + b.split(/\s+/).length, 0) / bullets.length) : 0;
    const years = (raw.match(/\b(19|20)\d{2}\b/g) || []).length;
    const titles = titlesOf(raw, sections);

    return {
      raw, words, bullets, sections: Object.keys(sections), sectionText: sections,
      contact, skills, skillIds: skills.map((s) => s.id),
      metrics, weak, firstPerson, actionStart, avgWords, years,
      titles, roles: rolesOf(sections, titles), yearsExperience: yearsInExperience(sections),
      has: (key) => Boolean(sections[key]),
    };
  }

  // Parse, and if the first read found no tech vocabulary at all, try the text
  // with letter-spaced runs closed up before deciding the file was unreadable.
  function parseCVSafe(text) {
    const clean = sanitizeText(text);
    let cv = parseCV(clean);
    let check = extractionCheck(cv);
    let repaired = false;
    if (!check.ok && check.reason === 'noskills') {
      const alt = repairLetterSpacing(clean);
      if (alt !== clean) {
        const retry = parseCV(alt);
        const altCheck = extractionCheck(retry);
        if (altCheck.ok) { cv = retry; check = altCheck; repaired = true; }
      }
    }
    return { cv, check, repaired };
  }

  // Role phrases the CV itself uses, so job ranking runs on this CV and not on
  // an assumed profile. Headline first, then each experience heading.
  const ROLE_PHRASE = /((?:[A-Z.][A-Za-z.&#/+\-]*\s+){0,3}(?:Engineer|Developer|Programmer|Instructor|Trainer|Specialist|Analyst|Architect|Consultant|Lead))\b/;

  function titlesOf(text, sections) {
    const out = [];
    const add = (t) => {
      const s = String(t || '').replace(/\s+/g, ' ').replace(/[|,\s]+$/, '').trim();
      if (s && s.length >= 4 && s.length <= 54 && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
    };
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines.slice(0, 8)) {
      if (/^(summary|profile|about)/i.test(line)) break;
      if (ROLE_PHRASE.test(line) && !/\d{4}\s*[-–]/.test(line)) { add((line.match(ROLE_PHRASE) || [])[0]); break; }
    }
    const exp = sections && sections.experience ? sections.experience : '';
    for (const line of exp.split('\n')) {
      const t = line.trim();
      if (!t || t.length > 110 || /^[•▪◦‣·*]/.test(t)) continue;
      const m = t.match(ROLE_PHRASE);
      if (m) add(m[0]);
    }
    return out.slice(0, 8);
  }

  const ROLE_MAP = [
    ['backend', /back[-\s]?end/i],
    ['fullstack', /full[-\s]?stack/i],
    ['frontend', /front[-\s]?end/i],
    ['support', /(it|technical|desktop)\s+support|help\s*desk/i],
    ['qa', /quality\s+assurance|\bqa\b|tester|testing/i],
    ['devops', /devops|\bsre\b/i],
    ['data', /data\s+(engineer|analyst|scientist)|machine\s+learning/i],
    ['mobile', /(mobile|android|ios)\s+(developer|engineer)/i],
  ];

  // Only the CV's own role phrases and its summary, so a stray "frontend
  // integration" inside one bullet cannot reclassify the whole CV.
  function rolesOf(sections, titles) {
    const summary = sections && sections.summary ? sections.summary : '';
    const hay = [summary, (titles || []).join('\n')].join('\n');
    const out = [];
    for (const [role, re] of ROLE_MAP) if (re.test(hay)) out.push(role);
    return out;
  }

  // Years of work shown in the CV: earliest year inside Experience to now.
  // 0 means the CV does not say, and nothing is assumed in its place.
  function yearsInExperience(sections) {
    const exp = sections && sections.experience ? sections.experience : '';
    if (!exp) return 0;
    const nowYear = new Date().getFullYear();
    const found = (exp.match(/\b(19|20)\d{2}\b/g) || []).map(Number).filter((y) => y >= 1985 && y <= nowYear + 1);
    if (!found.length) return 0;
    return Math.max(0, Math.min(45, nowYear - Math.min(...found)));
  }

  // ── evaluation ───────────────────────────────────────────
  // Target profile: junior .NET backend, with IT-support experience on the CV.
  const TARGET_SKILLS = [
    'csharp', 'dotnet', 'aspnet', 'efcore', 'sqlserver', 'rest', 'git', 'oop',
    'docker', 'cicd', 'unittest', 'networking', 'winserver', 'linux', 'itil',
    'js', 'html', 'css',
  ];

  function evaluate(cv) {
    const parts = [];
    const has = (k) => cv.sections.includes(k);

    // 1. Contact (15)
    let c = 0;
    const contactFind = [];
    if (cv.contact.email) c += 5; else contactFind.push({ level: 'bad', text: 'مفيش إيميل واضح في أول الصفحة.' });
    if (cv.contact.phone) c += 4; else contactFind.push({ level: 'bad', text: 'مفيش رقم تليفون.' });
    if (cv.contact.linkedin) c += 3; else contactFind.push({ level: 'warn', text: 'مفيش لينك LinkedIn.' });
    if (cv.contact.github || cv.contact.portfolio) c += 3;
    else contactFind.push({ level: 'warn', text: 'مفيش GitHub ولا بورتفوليو. لأدوار الـ backend دول بيزنوا كتير.' });
    if (!contactFind.length) contactFind.push({ level: 'good', text: 'بيانات التواصل واللينكات كاملة.' });
    parts.push({ key: 'contact', label: 'بيانات التواصل', score: c, max: 15, findings: contactFind });

    // 2. Structure (15)
    let s = 0;
    const structFind = [];
    if (has('summary')) s += 4; else structFind.push({ level: 'warn', text: 'مفيش Summary في الأول. 3 سطور بيقولوا انت مين وبتشتغل بإيه.' });
    if (has('skills')) s += 4; else structFind.push({ level: 'bad', text: 'مفيش قسم Skills. أغلب الفلاتر بتدور عليه الأول.' });
    if (has('experience')) s += 4; else structFind.push({ level: 'bad', text: 'مفيش قسم Experience واضح.' });
    if (has('education')) s += 3; else structFind.push({ level: 'warn', text: 'مفيش قسم Education.' });
    if (!structFind.length) structFind.push({ level: 'good', text: 'الأقسام الأساسية موجودة وواضحة.' });
    parts.push({ key: 'structure', label: 'تركيب السي في', score: s, max: 15, findings: structFind });

    // 3. Skills coverage (20)
    const have = new Set(cv.skillIds);
    const covered = TARGET_SKILLS.filter((k) => have.has(k));
    const missing = TARGET_SKILLS.filter((k) => !have.has(k));
    const kScore = Math.min(20, Math.round((covered.length / TARGET_SKILLS.length) * 24));
    const skillFind = [];
    if (missing.length) {
      skillFind.push({ level: missing.length > 6 ? 'bad' : 'warn', text: 'مش مذكور: ' + missing.map((k) => SKILL_BY_ID[k].label).join('، ') + '.' });
    }
    if (covered.length) skillFind.push({ level: 'good', text: 'متغطي: ' + covered.slice(0, 10).map((k) => SKILL_BY_ID[k].label).join('، ') + '.' });
    parts.push({ key: 'skills', label: 'المهارات المطلوبة', score: kScore, max: 20, findings: skillFind });

    // 4. Impact / metrics (20)
    const ratio = cv.bullets.length ? cv.metrics / cv.bullets.length : 0;
    const mScore = Math.min(20, Math.round(ratio * 46));
    const metricFind = [];
    if (cv.bullets.length && ratio < 0.3) {
      metricFind.push({ level: 'bad', text: `نقطة من كل ${cv.bullets.length} فيها رقم. حط رقم في أغلب النقط (وقت، نسبة، عدد مستخدمين، عدد طلاب).` });
    } else if (cv.bullets.length) {
      metricFind.push({ level: 'good', text: 'فيه أرقام في النقط، وده اللي بيفرّق.' });
    } else {
      metricFind.push({ level: 'warn', text: 'مش لاقي نقط (bullets) في السي في. النقط بتتقري أسرع من الفقرات.' });
    }
    parts.push({ key: 'impact', label: 'أرقام ونتايج', score: mScore, max: 20, findings: metricFind });

    // 5. Bullet quality (15)
    const verbRatio = cv.bullets.length ? cv.actionStart / cv.bullets.length : 0;
    let b = Math.round(verbRatio * 10);
    const bulletFind = [];
    if (cv.bullets.length && verbRatio < 0.6) {
      bulletFind.push({ level: 'warn', text: 'ابدأ النقط بفعل قوي: Built, Led, Reduced, Automated. مش "Worked on".' });
    }
    if (cv.weak.length) {
      bulletFind.push({ level: 'bad', text: 'كلمات ضعيفة موجودة: ' + cv.weak.slice(0, 5).join('، ') + '. شيلها.' });
    } else {
      b += 3;
    }
    if (cv.avgWords >= 8 && cv.avgWords <= 34) b += 2;
    else if (cv.bullets.length) bulletFind.push({ level: 'warn', text: `متوسط طول النقطة ${cv.avgWords} كلمة. خلّيها بين 10 و 25.` });
    parts.push({ key: 'bullets', label: 'صياغة النقط', score: Math.min(15, b), max: 15, findings: bulletFind });

    // 6. Length (10)
    let l = 4;
    if (cv.words >= 280 && cv.words <= 900) l = 10;
    else if (cv.words > 900 && cv.words <= 1200) l = 7;
    else if (cv.words >= 180) l = 6;
    const lenFind = [];
    if (cv.words > 900) lenFind.push({ level: 'warn', text: `${cv.words} كلمة. لسنتين خبرة، صفحة واحدة أقوى.` });
    else if (cv.words && cv.words < 250) lenFind.push({ level: 'warn', text: `${cv.words} كلمة بس. فقير في التفاصيل.` });
    else if (cv.words) lenFind.push({ level: 'good', text: `الطول مناسب (${cv.words} كلمة).` });
    parts.push({ key: 'length', label: 'الطول', score: l, max: 10, findings: lenFind });

    // 7. ATS hygiene (5)
    let a = 0;
    const atsFind = [];
    if (cv.years >= 4) a += 2; else atsFind.push({ level: 'warn', text: 'التواريخ مش واضحة. لازم سنة بداية ونهاية لكل دور.' });
    if (cv.firstPerson === 0) a += 2; else atsFind.push({ level: 'warn', text: 'فيه كلام بصيغة "I / my". السي في بيتكتب من غير ضمير.' });
    if (!/[\u2700-\u27bf\u{1f300}-\u{1faff}]/u.test(cv.raw)) a += 1;
    else atsFind.push({ level: 'warn', text: 'فيه إيموجي أو رموز غريبة. أنظمة الـ ATS بتتلخبط فيها.' });
    if (!atsFind.length) atsFind.push({ level: 'good', text: 'نضيف من ناحية الـ ATS.' });
    parts.push({ key: 'ats', label: 'توافق ATS', score: a, max: 5, findings: atsFind });

    const total = parts.reduce((n, p) => n + p.score, 0);
    return { total, parts, covered, missing, grade: gradeOf(total) };
  }

  function gradeOf(total) {
    if (total >= 85) return { label: 'قوي', color: 'var(--mint)' };
    if (total >= 70) return { label: 'كويس', color: 'var(--tertiary)' };
    if (total >= 55) return { label: 'متوسط', color: 'var(--gold)' };
    return { label: 'محتاج شغل', color: 'var(--error)' };
  }

  // ── job matching ─────────────────────────────────────────
  const ROLE_FIT = {
    backend: 1, fullstack: 0.92, support: 0.86, qa: 0.62, data: 0.55,
    devops: 0.5, 'other-tech': 0.52, mobile: 0.4, frontend: 0.4, other: 0.2,
  };

  // Family ids that live in the same `role` column as the technical roles.
  const NON_TECH_ROLES = ['sales', 'admin', 'customer-support', 'operations', 'marketing', 'teaching'];

  const SENIOR_RE = /\b(senior|sr\.?|lead|head|principal|staff|manager|director|architect|vp|chief|expert)\b/i;
  const JUNIOR_RE = /\b(junior|jr\.?|intern|internship|graduate|trainee|entry[-\s]?level|fresh)\b/i;

  // Mirrors config.json → noise.excludeTitle (the lists the ingest filter uses,
  // see src/filter.js), plus the non-software engineering titles that slip
  // through on the word "engineer". The test file checks this against
  // config.json so the two cannot drift apart silently.
  const NOISE_TITLE = /\b(sales(person)?|pre-?sales|account (executive|manager)|business development|marketing|growth|recruit(er|ing|ment)?|talent acquisition|customer (success|service|support)|call cent(er|re)|support agent|nurse|doctor|driver|warehouse|accountant|bookkeep(er|ing)?|finance|payroll|lawyer|legal|paralegal|compliance|auditor|copywriter|content writer|social media|graphic design(er)?|video edit(or|ing)|product manager|project manager|project (support|planning|control|engineer)|scrum master|office manager|executive assistant|teacher|tutor|translator|photograph(er|y)|chef|barista|cleaner|security guard|trustee|board member|board of|planning engineer|site engineer|qs engineer|estimation engineer|technical office|hse|safety officer|procurement|logistics|supply chain|bim|drafts?man|structural|mechanical( design)?|electrical engineer|civil engineer|process engineer|production engineer|quality engineer|maintenance engineer|instrumentation|fabrication)\b/i;

  // Regions the ingest filter treats as blocked (config.json → locations.blocked).
  // A posting can carry one of these in its title or company even when the
  // location field looked fine, which is how "United States Department of
  // Defense" reached the top of a match list.
  const BLOCKED_REGION = /\b(us[- ]only|usa[- ]only|u\.?s\.?a?[- ]only|us[- ]based|usa[- ]based|united states|u\.?s\.? citizen(ship)?|green card|canada only|uk only|eu only|europe only|eea only|india only|philippines only|australia only|new zealand only|latam|south america|apac|brazil only|mexico only|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/i;

  const RECRUITER_RE = /\b(talent|recruit(ing|ment|er)?|staffing|manpower|placement|headhunt(er|ing)?|human resources|consultancy|consultants?)\b/i;

  // "Software Engineering· Full-time" and the Tether ad that carries its whole
  // description in the company field are field parse errors, not employers.
  function companyQuality(job) {
    const c = String((job && job.company) || '').trim();
    if (!c) return { kind: 'unknown', penalty: 10, label: 'الشركة مش مذكورة' };
    if (c.length > 60 || /[.!?]\s/.test(c) || /(·|\|)/.test(c)
      || /\b(full[- ]?time|part[- ]?time|contract|permanent|remote|on[- ]?site|hybrid)\b/i.test(c)) {
      return { kind: 'unknown', penalty: 10, label: 'اسم الشركة مش واضح' };
    }
    if (RECRUITER_RE.test(c)) return { kind: 'recruiter', penalty: 6, label: 'وكالة توظيف — الشركة نفسها مش مذكورة' };
    return { kind: 'ok', penalty: 0, label: '' };
  }

  // Would he actually be able to take this job? The match list must not rank
  // something the apply queue would throw out.
  function eligibility(job) {
    const title = String((job && job.title) || '');
    const where = [job && job.location, job && job.company].filter(Boolean).join(' ');
    const reasons = [];
    if (SENIOR_RE.test(title)) reasons.push('المسمى senior / lead / manager');
    // The page has non-technical sections, but the CV ranking stays technical:
    // a sales or teaching posting is never a match for a developer's CV.
    if ((job && NON_TECH_ROLES.indexOf(job.role) !== -1) || NOISE_TITLE.test(title)) reasons.push('مش وظيفة تقنية');
    else if (job && job.role === 'other') reasons.push('مش وظيفة تقنية');
    if (BLOCKED_REGION.test(title + ' ' + where)) reasons.push('مش مفتوحة لمصر');
    if (job && (job.bucket === 'blocked' || job.bucket === 'other')) reasons.push('موقع مش متاح');
    return { ok: reasons.length === 0, reasons };
  }

  function jobSkillSet(job) {
    const text = [job.title, job.roleLabel, (job.tags || []).join(' ')].filter(Boolean).join(' ');
    return { text, skills: detectSkills(text) };
  }

  function matchJob(cv, job) {
    const have = new Set(cv.skillIds);
    const { text, skills: jobSkills } = jobSkillSet(job);
    const matched = jobSkills.filter((s) => have.has(s.id));
    const missing = jobSkills.filter((s) => !have.has(s.id));

    let skillScore = 0.3;
    const reasons = [];
    if (jobSkills.length) {
      const totalW = jobSkills.reduce((n, s) => n + s.w, 0);
      const hitW = matched.reduce((n, s) => n + s.w, 0);
      // A title naming one technology is thin evidence. Demand is measured
      // against at least 5 weight points so a bare "Node.js Engineer" cannot
      // score like a posting that lists the whole stack.
      skillScore = hitW / Math.max(totalW, 5);
      if (matched.length) reasons.push('متطابق: ' + matched.slice(0, 4).map((s) => s.label).join('، '));
      if (missing.length) reasons.push('ناقص: ' + missing.slice(0, 4).map((s) => s.label).join('، '));
    } else {
      reasons.push('الإعلان مش مكتوب فيه تقنيات، فالمطابقة على المسمى بس');
    }

    const roleBase = ROLE_FIT[job.role] != null ? ROLE_FIT[job.role] : 0.4;
    // A track the CV itself shows ranks above the same posting for a CV that
    // never mentions that track. Read from the CV, never from a stored profile.
    const cvRoles = cv.roles || [];
    const roleScore = cvRoles.includes(job.role) ? Math.min(1, roleBase + 0.08) : roleBase;
    const cvYears = cv.yearsExperience || 0;
    let senScore = 0.85;
    if (SENIOR_RE.test(job.title || '')) {
      senScore = cvYears >= 5 ? 0.7 : 0.25;
      reasons.push(cvYears && cvYears < 5 ? `المسمى senior/lead وسي فيك بيقول ${cvYears} سنة خبرة` : 'المسمى senior/lead');
    } else if (JUNIOR_RE.test(job.title || '')) { senScore = 1; reasons.push('junior / تدريب'); }

    const locScore = { egypt: 1, gulf: 0.9, worldwide: 0.8, 'remote-unknown': 0.7 }[job.bucket] || 0.5;

    let freshScore = 0.7;
    const t = job.postedAt ? new Date(job.postedAt).getTime() : 0;
    if (t) {
      const days = (Date.now() - t) / 86400000;
      freshScore = days <= 2 ? 1 : days <= 7 ? 0.95 : days <= 14 ? 0.85 : 0.7;
    }

    const raw = 0.45 * skillScore + 0.25 * roleScore + 0.15 * senScore + 0.10 * locScore + 0.05 * freshScore;
    // Thin postings (one or two named technologies) get less confidence.
    const infoFactor = 0.85 + 0.05 * Math.min(jobSkills.length, 3);
    let score = Math.max(0, Math.min(100, Math.round(raw * 100 * infoFactor)));
    // A posting that names no stack and is not a technical role should never
    // float into the top of the ranking on location and freshness alone.
    if (!matched.length && roleScore <= 0.3) score = Math.min(score, 30);

    const elig = eligibility(job);
    const co = companyQuality(job);
    if (co.penalty) score = Math.max(0, score - co.penalty);
    if (!elig.ok) reasons.unshift('مش مناسبة: ' + elig.reasons.join(' · '));
    if (co.label) reasons.push(co.label);

    return {
      score, label: matchLabel(score),
      eligible: elig.ok, blockReasons: elig.reasons, company: co,
      matched: matched.map((s) => s.label),
      missing: missing.map((s) => s.label),
      reasons,
      parts: { skills: skillScore, role: roleScore, seniority: senScore, location: locScore, fresh: freshScore },
    };
  }

  function matchLabel(score) {
    if (score >= 80) return 'مطابقة قوية';
    if (score >= 65) return 'مطابقة كويسة';
    if (score >= 50) return 'مطابقة متوسطة';
    return 'مطابقة ضعيفة';
  }

  function rankJobs(cv, jobs, opts) {
    const o = opts || {};
    const min = o.min != null ? o.min : 0;
    const rows = [];
    for (const job of jobs || []) {
      const m = matchJob(cv, job);
      if (!o.includeIneligible && !m.eligible) continue;
      if (m.score >= min) rows.push({ job, match: m });
    }
    rows.sort((a, b) => b.match.score - a.match.score
      || String(b.job.postedAt || '').localeCompare(String(a.job.postedAt || '')));
    return o.limit ? rows.slice(0, o.limit) : rows;
  }

  // ── tailored draft without AI ────────────────────────────
  // Reorders and selects what is already on the CV. Invents nothing, so it is
  // safe to show as the default when no AI key is set.
  function tailorLite(cv, job) {
    const { skills: jobSkills } = jobSkillSet(job);
    const jobIds = new Set(jobSkills.map((s) => s.id));
    const have = new Set(cv.skillIds);

    const orderedSkills = cv.skills.slice().sort((a, b) => {
      const ja = jobIds.has(a.id) ? 1 : 0;
      const jb = jobIds.has(b.id) ? 1 : 0;
      return jb - ja || b.w - a.w;
    });

    const tokens = new Set(String(jobSkillSet(job).text).toLowerCase().match(/[a-z#.+/]{3,}/g) || []);
    const scored = cv.bullets.map((b, i) => {
      const words = new Set(String(b).toLowerCase().match(/[a-z#.+/]{3,}/g) || []);
      let hit = 0;
      words.forEach((w) => { if (tokens.has(w)) hit += 1; });
      return { b, i, hit };
    });
    scored.sort((a, b) => b.hit - a.hit || a.i - b.i);
    const top = scored.slice(0, 6).map((x) => x.b);

    const gaps = jobSkills.filter((s) => !have.has(s.id)).map((s) => s.label);

    const lines = [];
    lines.push('# ' + (cv.contact.name || 'CV'));
    lines.push('');
    lines.push('## Target role');
    lines.push(`${job.title || 'Role'}${job.company ? ' — ' + job.company : ''}`);
    lines.push('');
    lines.push('## Core skills (reordered for this job)');
    lines.push(orderedSkills.slice(0, 18).map((s) => s.label).join(' · '));
    lines.push('');
    lines.push('## Experience highlights (from your CV, reordered)');
    top.forEach((b) => lines.push('- ' + b));
    lines.push('');
    if (gaps.length) {
      lines.push('## Gaps to address before you send');
      lines.push(gaps.join(' · '));
      lines.push('');
      lines.push('_Only claim these if you can actually back them up._');
      lines.push('');
    }
    lines.push('---');
    lines.push('_Reordered from your own CV, not rewritten. Nothing here is new text._');

    return {
      text: lines.join('\n'),
      gaps,
      matched: jobSkills.filter((s) => have.has(s.id)).map((s) => s.label),
      usedBullets: top.length,
    };
  }

  // ── prompts for the optional AI layer ────────────────────
  const CV_RULES = [
    'Use ONLY facts that appear in the CV text. Never invent employers, dates, degrees, metrics, tools or numbers.',
    'You may reorder, cut, merge and rephrase. You may not add experience.',
    'Keep it one page, plain text, ATS-friendly: no tables, no columns, no emoji, no graphics.',
    'Dates stay as years only (e.g. "2026"), matching the CV.',
    'Write in English, first-person-free bullet style with strong action verbs.',
  ].join('\n');

  function buildEvaluatePrompt(cv, job) {
    const jobPart = job ? `\nThe person is aiming at this job:\n${job.title || ''} — ${job.company || ''}\n` : '';
    return [
      'You are a hiring reviewer for junior .NET backend and IT support roles in Egypt and the Gulf.',
      'Review the CV below and answer with STRICT JSON only, no markdown fence, no prose outside the JSON.',
      'Shape: {"score":0-100,"verdict":"one line","strengths":["..."],"fixes":[{"issue":"...","fix":"...","severity":"high|medium|low"}],"ats":["..."],"missing_keywords":["..."]}',
      'Be concrete: every fix names the exact line or section and the exact replacement wording.',
      'Be honest about junior-level expectations. Do not pad with praise.',
      jobPart,
      'CV:',
      '"""',
      cv.raw.slice(0, 14000),
      '"""',
    ].join('\n');
  }

  function buildRewritePrompt(cv, job) {
    return [
      'You are rewriting a CV for one specific job application. Rules:',
      CV_RULES,
      '',
      'Job:',
      `Title: ${job.title || ''}`,
      `Company: ${job.company || ''}`,
      `Location: ${job.location || ''}`,
      `Tags: ${(job.tags || []).join(', ')}`,
      '',
      'Produce, in this order:',
      '1. A tailored CV in Markdown: Summary (3 lines), Technical Skills (grouped, job-relevant first), Experience (bullets rewritten to surface what this job cares about), Projects, Education, Certificates, Languages.',
      '2. A section "## Gaps" listing what the job asks for that the CV does not show, one line each, and how to address it honestly.',
      '3. A section "## What I changed" with 3-6 bullets explaining the edits.',
      '',
      'CV:',
      '"""',
      cv.raw.slice(0, 14000),
      '"""',
    ].join('\n');
  }

  // Loose JSON extraction: models like to wrap JSON in fences or add a line.
  function extractJson(text) {
    const s = String(text || '');
    const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fenced ? fenced[1] : s;
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
  }

  return {
    SKILLS, SKILL_BY_ID, detectSkills, detectSkillIds,
    sanitizeText, repairLetterSpacing, extractionCheck, parseCVSafe, MIN_CV_WORDS,
    parseCV, evaluate, matchJob, rankJobs, matchLabel, gradeOf,
    eligibility, companyQuality, SENIOR_RE, NOISE_TITLE, BLOCKED_REGION,
    tailorLite, buildEvaluatePrompt, buildRewritePrompt, extractJson,
    jobSkillSet, TARGET_SKILLS,
  };
});
