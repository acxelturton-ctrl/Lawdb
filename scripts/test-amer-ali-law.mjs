// Amer Ali Law (the owner's request, 7 December 2026): migrations/0056_amer_ali_law.sql renames the page address (amer-ali-law-ottawa -> amer-ali-law), sets the website
// (https://ameralilaw.com) and the Google rating (5.0 from 413 reviews), the way PUT /api/admin/firms/:slug/slug does, and is safe where the firm is not there.
//   node --no-warnings scripts/test-amer-ali-law.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { SLUG_TABLES } from '../src/lib/firm-slug.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const OLD = 'amer-ali-law-ottawa', NEW = 'amer-ali-law';
const files = readdirSync('migrations').filter((x) => x.endsWith('.sql')).sort();
const mig = read('migrations/0056_amer_ali_law.sql');
const build = (upTo) => { const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = on'); for (const f of files.filter((x) => x < upTo)) db.exec(read(`migrations/${f}`)); return db; };

// ---- where the firm is not there (a fresh database): nothing happens, and nothing breaks
const fresh = build('0056'); fresh.exec(mig);
ok(fresh.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0 && fresh.prepare('SELECT COUNT(*) AS n FROM firm_redirects').get().n === 0, 'in a database without the firm the migration changes nothing, and runs without an error');

// ---- the live case, run statement by statement (no transaction at all: every foreign key has to hold after every statement)
{
  const solo = build('0056');
  solo.prepare("INSERT INTO firms (slug, name, city, province, data, status, handle) VALUES (?, 'Amer Ali Law', 'Ottawa', 'ON', ?, 'live', 'ameralilaw')").run(OLD, JSON.stringify({ slug: OLD, handle: 'ameralilaw' }));
  solo.prepare("INSERT INTO leads (form, payload, firm_slug) VALUES ('firm-profile', '{}', ?)").run(OLD);
  solo.prepare("INSERT INTO firm_stats_daily (firm_slug, day, metric, k, n) VALUES (?, '2026-12-06', 'pv', '', 4)").run(OLD);
  let failed = '';
  try { solo.exec(mig); } catch (e) { failed = String(e.message); }
  ok(!failed && solo.prepare('SELECT COUNT(*) AS n FROM firms WHERE slug = ?').get(NEW).n === 1 && solo.prepare('SELECT COUNT(*) AS n FROM pragma_foreign_key_check').get().n === 0, `it also works statement by statement, without a transaction${failed ? ': ' + failed : ''}`);
}

// ---- the live case
const db = build('0056');
const data = { slug: OLD, name: 'Amer Ali Law', handle: 'ameralilaw', website: 'https://www.ameralilaw.com', rating: 5, count: 388, city: 'Ottawa' };
db.prepare("INSERT INTO firms (slug, name, city, province, region, featured, rating, review_count, data, handle, status) VALUES (?, 'Amer Ali Law', 'Ottawa', 'ON', 'eastern', 1, 5, 388, ?, 'ameralilaw', 'live')").run(OLD, JSON.stringify(data));
db.prepare("INSERT INTO firms (slug, name, city, province, data, status) VALUES ('another-firm', 'Another', 'Ottawa', 'ON', '{}', 'live')").run();
db.prepare("INSERT INTO leads (form, payload, firm_slug) VALUES ('firm-profile', '{}', ?)").run(OLD);
db.prepare("INSERT INTO firm_stats_daily (firm_slug, day, metric, k, n) VALUES (?, '2026-12-06', 'pv', '', 4)").run(OLD);
db.prepare("INSERT INTO firm_locations (location_slug, main_slug) VALUES ('another-firm', ?)").run(OLD);
db.prepare("INSERT INTO firm_redirects (old_slug, new_slug) VALUES ('amer-ali-law-ontario', ?)").run(OLD);   // an earlier address of the firm follows it
db.prepare("INSERT INTO marketplace_leads (source, source_firm, practice_area, province, city, summary_public, details, consent, status) VALUES ('firm-page', ?, 'realestate', 'ON', 'Ottawa', 's', NULL, '{}', 'held')").run(OLD);
db.exec('BEGIN'); db.exec(mig); db.exec('COMMIT');   // as one transaction; the first test above ran it statement by statement
const firm = db.prepare('SELECT * FROM firms WHERE slug = ?').get(NEW), d = JSON.parse(firm.data);
ok(firm && !db.prepare('SELECT 1 FROM firms WHERE slug = ?').get(OLD) && d.slug === NEW && firm.handle === 'ameralilaw' && d.handle === 'ameralilaw', 'the firm\'s slug is amer-ali-law (no Ottawa), and its public address, lawdb.ca/ameralilaw, is the same');
ok(firm.rating === 5 && firm.review_count === 413 && d.rating === 5 && d.count === 413 && d.website === 'https://ameralilaw.com' && firm.name === 'Amer Ali Law' && d.city === 'Ottawa', 'the rating is 5.0 from 413 reviews, the website is https://ameralilaw.com (no "www"), and the name and city are as they were');
ok(db.prepare('SELECT COUNT(*) AS n FROM leads WHERE firm_slug = ?').get(NEW).n === 1 && db.prepare('SELECT COUNT(*) AS n FROM leads WHERE firm_slug = ?').get(OLD).n === 0 && db.prepare('SELECT n FROM firm_stats_daily WHERE firm_slug = ?').get(NEW).n === 4, 'what belongs to the firm (its enquiries, its page counts) moved with it');
ok(db.prepare('SELECT main_slug FROM firm_locations').get().main_slug === NEW && db.prepare('SELECT source_firm FROM marketplace_leads').get().source_firm === NEW, 'an office page linked to it and an inquiry sent through it follow it');
ok(db.prepare('SELECT new_slug FROM firm_redirects WHERE old_slug = ?').get(OLD).new_slug === NEW && db.prepare("SELECT new_slug FROM firm_redirects WHERE old_slug = 'amer-ali-law-ontario'").get().new_slug === NEW, 'the old address is a permanent redirect to the new one, and an earlier address follows too');
ok(db.prepare('SELECT COUNT(*) AS n FROM pragma_foreign_key_check').get().n === 0 && db.prepare("SELECT slug FROM firms WHERE slug = 'another-firm'").get() && !('_renamedFrom' in d), 'no table is left pointing at the old address, no other firm is touched, and the marker the migration uses is gone');
db.exec(mig);
ok(db.prepare('SELECT COUNT(*) AS n FROM firms WHERE slug IN (?, ?)').get(OLD, NEW).n === 1 && db.prepare('SELECT COUNT(*) AS n FROM firm_redirects WHERE new_slug = ?').get(NEW).n === 2, 'running it again changes nothing');

// ---- where the new address is already a firm: it is left alone
const clash = build('0056');
clash.prepare("INSERT INTO firms (slug, name, city, province, data, status) VALUES (?, 'Amer Ali Law', 'Ottawa', 'ON', '{}', 'live')").run(OLD);
clash.prepare("INSERT INTO firms (slug, name, city, province, data, status) VALUES (?, 'Someone else', 'Toronto', 'ON', '{}', 'live')").run(NEW);
clash.exec(mig);
ok(clash.prepare('SELECT name FROM firms WHERE slug = ?').get(NEW).name === 'Someone else' && clash.prepare('SELECT COUNT(*) AS n FROM firms WHERE slug = ?').get(OLD).n === 1 && clash.prepare('SELECT COUNT(*) AS n FROM firm_redirects').get().n === 0, 'where another firm already has the new address, nothing is moved or overwritten');

// ---- the migration names every table that keeps a firm's slug
// (a table created by a later migration, such as firm_jobs in 0057, had no rows when this one ran, so it is not named here)
const before = files.filter((x) => x < '0056').map((f) => read(`migrations/${f}`)).join('\n');
const existed = SLUG_TABLES.filter((t) => new RegExp(`CREATE TABLE (IF NOT EXISTS )?${t}\\b`).test(before));
ok(existed.length >= 23 && existed.every((t) => mig.includes(`UPDATE ${t} SET firm_slug = '${NEW}'`)), `it moves all ${existed.length} tables that kept a firm's slug when it ran (the same list as the admin's "change the page address")`);

// ---- the repository agrees
const renames = JSON.parse(read('data/firm-renames.json')), handles = JSON.parse(read('data/firm-handles.json'));
const rec = JSON.parse(read('data/firms-batch-2.json')).find((f) => f.slug === OLD);
ok(renames[OLD] === NEW && handles[NEW] === 'ameralilaw' && handles[OLD] === 'ameralilaw', 'data/firm-renames.json says the old slug is now the new one, and both have the one handle');
ok(rec && rec.website === 'https://ameralilaw.com' && rec.rating === 5 && rec.count >= 413 && new RegExp(`Rated 5\\.0 from ${rec.count} Google reviews`).test(rec.blurb), 'the repository\'s record of the firm has the new website and the 413 reviews, so the pages built from it match the database');
ok(/test-amer-ali-law\.mjs/.test(read('package.json')), 'this test is part of npm run check');

console.log(bad ? `\n${bad} check(s) failed` : '\nall checks passed');
process.exit(bad ? 1 : 0);
