// Turns the result of scripts/find-jobs.mjs into SQL that puts the postings on the Jobs board, the way the Worker's finder would (src/lib/jobs-found.js), for a first fill of the board.
//   node scripts/found-jobs-sql.mjs --in DIR/jobs-found.json --out DIR/found-jobs.sql [--images DIR/images.json]
//   images.json (optional): { "<posting address>": "<https picture address>" }, the pictures someone has looked at and chosen; without it, a posting has the picture the finder picked, if any.
// One statement per posting; each adds the job only if the same posting (address and title) is not on the board yet, so it is safe to run twice. A scan record is written for each firm,
// so the Worker's finder looks at those firms again after a week, not at once. Nothing here reads a website: it only reads the finder's result file.
import { readFileSync, writeFileSync } from 'node:fs';
import { foundRow, FOUND_DAYS } from '../src/lib/jobs-found.js';
import { looksLikeJob } from '../src/lib/jobs-finder.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const IN = arg('--in'), OUT = arg('--out'), IMAGES = arg('--images');
const chosen = IMAGES ? JSON.parse(readFileSync(IMAGES, 'utf8')) : null; // with a list, only the pictures on it are used
const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const found = JSON.parse(readFileSync(IN, 'utf8'));
const lines = [];
let postings = 0, skipped = 0, firms = 0;
for (const f of found) {
  const good = [];
  for (const p of f.postings) {
    if (p.source === 'page' && !looksLikeJob(p.title, p.url)) { skipped++; continue; } // a service page, not a job
    const row = foundRow(chosen ? { ...p, image: chosen[p.url] || '' } : p, { name: f.name });
    if (!row) { skipped++; continue; }
    good.push(row);
  }
  if (!good.length) continue;
  firms++;
  for (const r of good) {
    postings++;
    lines.push(`INSERT INTO firm_jobs (firm_slug, title, role, employment, workplace, practice, description, salary_min, salary_max, salary_unit, apply_url, apply_email, image_url, status, source, created_by, posted_at, expires_at) SELECT ${[f.slug, r.title, r.role, r.employment, r.workplace, r.practice, r.description, r.salaryMin, r.salaryMax, r.salaryUnit, r.applyUrl].map(q).join(', ')}, NULL, ${q(r.imageUrl)}, 'live', 'found', NULL, COALESCE(${q(r.postedAt)}, datetime('now')), datetime('now', '+${FOUND_DAYS} days') WHERE EXISTS (SELECT 1 FROM firms WHERE slug = ${q(f.slug)} AND status = 'live') AND NOT EXISTS (SELECT 1 FROM firm_jobs WHERE apply_url = ${q(r.applyUrl)} AND lower(title) = lower(${q(r.title)}));`);
  }
  lines.push(`INSERT INTO job_scans (firm_slug, checked_at, status, careers_url, found) SELECT ${q(f.slug)}, datetime('now'), 'ok', ${q(f.careersUrl)}, ${good.length} WHERE EXISTS (SELECT 1 FROM firms WHERE slug = ${q(f.slug)}) ON CONFLICT (firm_slug) DO UPDATE SET checked_at = datetime('now'), status = 'ok', careers_url = excluded.careers_url, found = excluded.found;`);
}
writeFileSync(OUT, lines.join('\n') + '\n');
console.log(`${postings} postings at ${firms} firms (${skipped} left out as not jobs or too thin)`);
