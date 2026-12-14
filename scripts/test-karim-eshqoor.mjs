// Karim Eshqoor's lawyer page at Barbarian Law (the owner, 14 December 2026: "use this info to create Karim's lawyer page"): the data migration puts his record on the firm, the page shows
// what the firm gave (role, year called, schooling, languages, LinkedIn, description, headshot), and nothing here claims more than that (no "Verified by LawDB", no licence number).
//   node --no-warnings scripts/test-karim-eshqoor.mjs
import { readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { renderFirmPage } from '../src/render/firm-page.js';
import { lawyersOf, lawyerHasPage } from '../src/lib/lawyers.js';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const sql = readFileSync('migrations/0062_karim_eshqoor.sql', 'utf8');

// ---- the migration, run against a real SQLite table
const firm = { slug: 'barbarian-law', handle: 'barbarianlaw', name: 'Barbarian Law', city: 'Aurora', province: 'ON', phone: '+16472903565', website: 'https://barbarianlaw.ca', featured: true, about: 'Real estate, wills and corporate work in Aurora. '.repeat(8) };
const mk = () => { const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, data TEXT, updated_at TEXT)'); return db; };
const put = (db, slug, status, rec) => db.prepare('INSERT INTO firms VALUES (?,?,?,?)').run(slug, status, JSON.stringify(rec), '2026-12-14');
const get = (db, slug) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);
{
  const db = mk(); put(db, 'barbarian-law', 'live', firm); put(db, 'other-firm', 'live', { slug: 'other-firm', name: 'Other' }); put(db, 'pending', 'pending', { slug: 'pending' });
  db.exec(sql);
  const r = get(db, 'barbarian-law'), k = (r.lawyers || [])[0] || {};
  ok(r.lawyersSolo === true && r.lawyers.length === 1 && r.name === 'Barbarian Law' && r.phone === firm.phone && r.featured === true, 'the migration lists one lawyer on Barbarian Law, marks the firm as having just the one (so the Lawyers page is allowed), and changes nothing else');
  ok(k.name === 'Karim Eshqoor' && k.slug === 'karim-eshqoor' && k.title === 'Founder & Principal Lawyer' && k.callYear === 2021 && k.featured === true && k.confirmed === true, 'his name, role, year called (2021), and that the firm confirmed him and his page is included');
  ok(JSON.stringify(k.languages) === '["English","Persian"]' && k.linkedin === 'https://www.linkedin.com/in/karimeshqoor/' && k.education.length === 3, 'languages (English, Persian), his LinkedIn page and three schools');
  ok(/Osgoode Hall Law School/.test(k.education[0]) && /University of Sussex/.test(k.education[1]) && /Schulich School of Business/.test(k.education[2]), 'Osgoode (LLM), Sussex (LLB) and Schulich (BBA)');
  ok(k.photo === '/images/lawyers/karim-eshqoor.jpg' && k.photoConfirmed === true, 'his headshot is the picture kept with the site, confirmed');
  ok(!('verified' in k), 'the record does not say he has been verified (that is the admin\'s step, after a look at the Law Society directory)');
  ok(get(db, 'other-firm').lawyers === undefined && get(db, 'pending').lawyers === undefined, 'no other firm, and no firm that is not live, is touched');
  const before = db.prepare('SELECT data FROM firms WHERE slug = ?').get('barbarian-law').data;
  db.exec(sql); ok(db.prepare('SELECT data FROM firms WHERE slug = ?').get('barbarian-law').data === before, 'run again it changes nothing');
  const db2 = mk(); put(db2, 'barbarian-law', 'live', { ...firm, lawyers: [{ name: 'Someone Else', slug: 'someone-else' }] }); db2.exec(sql);
  ok(get(db2, 'barbarian-law').lawyers.length === 1 && get(db2, 'barbarian-law').lawyers[0].slug === 'someone-else', 'a firm that already has lawyers listed is left alone');
  const db3 = mk(); db3.exec(sql); ok(db3.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there it does nothing');
  // what the site would load
  const rec = get(db, 'barbarian-law');
  const lw = lawyersOf(rec);
  ok(lw.length === 1 && lawyerHasPage(lw[0]) && lw[0].photo === '/images/lawyers/karim-eshqoor.jpg', 'the site accepts him as a lawyer with a page of his own, with his picture');
}

// ---- the page
const rec = (() => { const db = mk(); put(db, 'barbarian-law', 'live', firm); db.exec(sql); return get(db, 'barbarian-law'); })();
const page = renderFirmPage({ firm: rec, view: { tab: 'lawyer', lawyer: 'karim-eshqoor', lawyerAddr: { 'karim-eshqoor': 'karimeshqoor' } } });
ok(!!page, 'his page renders');
if (page) {
  ok(/<h1[^>]*class="pf-h1"[^>]*>Karim Eshqoor<\/h1>/.test(page) && /rel="canonical" href="https:\/\/lawdb\.ca\/karimeshqoor"/.test(page), 'it is titled with his name and lives at lawdb.ca/karimeshqoor');
  ok(/Founder &amp; Principal Lawyer/.test(page) && /Barbarian Law/.test(page), 'it says what he does and where');
  ok(/src="\/images\/lawyers\/karim-eshqoor\.jpg"/.test(page), 'it shows his headshot');
  ok(/He handles each client file himself, from the first phone call to the final signature/.test(page) && /CBC Radio&#39;s Here and Now|CBC Radio's Here and Now/.test(page), 'it shows his description');
  ok(/Osgoode Hall Law School/.test(page) && /University of Sussex/.test(page) && /Schulich School of Business/.test(page), 'it lists his schooling');
  ok(/Persian/.test(page) && /English/.test(page) && /2021/.test(page), 'it shows his languages and the year he was called');
  ok(/href="https:\/\/www\.linkedin\.com\/in\/karimeshqoor\/"/.test(page), 'it links his LinkedIn page');
  ok(!/Verified by LawDB/.test(page) && !/83032/.test(page), 'it does not say he is verified, and no licence number is printed');
  ok(/"@type":\s*"Person"/.test(page) && /"name":\s*"Karim Eshqoor"/.test(page), 'search engines get a Person for him');
}
const lawyers = renderFirmPage({ firm: rec, view: { tab: 'lawyers', lawyerAddr: { 'karim-eshqoor': 'karimeshqoor' } } });
ok(!!lawyers && /Karim Eshqoor/.test(lawyers) && /href="\/karimeshqoor"/.test(lawyers), 'the firm\'s Lawyers page lists him and links his page');
const overview = renderFirmPage({ firm: rec, view: null });
ok(/class="pf-tabs"/.test(overview) && /Lawyers/.test(overview), 'the firm\'s page has a Lawyers tab now');
ok(!/83032/.test(sql) && !/83032/.test(overview), 'the licence number is in no file or page');

// ---- the headshot
const st = statSync('images/lawyers/karim-eshqoor.jpg');
const buf = readFileSync('images/lawyers/karim-eshqoor.jpg');
ok(buf[0] === 0xff && buf[1] === 0xd8 && st.size < 60000 && st.size > 5000, `the headshot is a small JPEG (${st.size} bytes)`);

if (bad) { console.error(`${bad} Karim Eshqoor check(s) failed`); process.exit(1); }
console.log('Karim Eshqoor checks passed');
