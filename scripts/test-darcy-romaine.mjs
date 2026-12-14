// Darcy Romaine's lawyer page at Boland Romaine LLP (the owner, 14 December 2026: "add Darcy's lawyer page under Boland Romaine"): the data migration puts his record on the firm, the page
// shows what the firm gave (role, year called, description, cases and committee work, headshot), and nothing here claims more than that (no "Verified by LawDB", no licence number, and no
// "specialist" claim, which LawDB's advertising rules do not allow in owner text).
//   node --no-warnings scripts/test-darcy-romaine.mjs
import { readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { renderFirmPage } from '../src/render/firm-page.js';
import { lawyersOf, lawyerHasPage, cleanLawyers } from '../src/lib/lawyers.js';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const sql = readFileSync('migrations/0063_darcy_romaine.sql', 'utf8');
const SLUG = 'boland-romaine-llp-toronto';

const firm = { slug: SLUG, handle: 'bolandromainellp', name: 'Boland Romaine LLP', city: 'Toronto', province: 'ON', address: '2300 Yonge St, Toronto, ON M4P 1E4', phone: '(416) 549-1404', website: 'https://bolandromaine.com/', featured: true, caseTypes: ['injury'], tags: ['Personal Injury'], type: 'logo', initials: 'BR' };
const mk = () => { const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, data TEXT, updated_at TEXT)'); return db; };
const put = (db, slug, status, rec) => db.prepare('INSERT INTO firms VALUES (?,?,?,?)').run(slug, status, JSON.stringify(rec), '2026-12-14');
const get = (db, slug) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);

// ---- the migration, run against a real SQLite table
{
  const db = mk(); put(db, SLUG, 'live', firm); put(db, 'other-firm', 'live', { slug: 'other-firm', name: 'Other' }); put(db, 'pending', 'pending', { slug: 'pending' });
  db.exec(sql);
  const r = get(db, SLUG), d = (r.lawyers || [])[0] || {};
  ok(r.lawyersSolo === true && r.lawyers.length === 1 && r.name === firm.name && r.phone === firm.phone && r.featured === true, 'the migration lists one lawyer on Boland Romaine, marks the firm as having just the one, and leaves the rest of the record alone');
  ok(d.name === 'Darcy Romaine' && d.slug === 'darcy-romaine' && d.title === 'Partner & Courtroom Litigator' && d.callYear === 2003 && d.featured === true && d.confirmed === true, 'his name, role, year called (2003), and the firm\'s own statement flags');
  ok(d.photo === '/images/lawyers/darcy-romaine.jpg' && d.photoConfirmed === true, 'his headshot is the picture kept with the site, confirmed');
  ok(!('verified' in d), 'the record does not say he has been verified (that is the admin\'s step, after a look at the Law Society directory)');
  ok(!('education' in d) && !('languages' in d) && !('linkedin' in d), 'no school, language or LinkedIn page is listed, because none was given');
  ok(get(db, 'other-firm').lawyers === undefined && get(db, 'pending').lawyers === undefined, 'no other firm, and no firm that is not live, is touched');
  const before = db.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data;
  db.exec(sql); ok(db.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data === before, 'run again it changes nothing');

  const db2 = mk(); put(db2, SLUG, 'live', { ...firm, lawyers: [{ name: 'Someone Else', slug: 'someone-else', title: 'Partner', confirmed: true }] }); db2.exec(sql);
  const l2 = get(db2, SLUG).lawyers;
  ok(l2.length === 2 && l2[0].slug === 'someone-else' && l2[1].slug === 'darcy-romaine', 'a firm that already lists lawyers keeps them and gets him added after them');
  ok(get(db2, SLUG).lawyersSolo === undefined, 'the one-lawyer flag is not set where there are two');
  const before2 = db2.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data;
  db2.exec(sql); ok(db2.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data === before2, 'run again on that firm it does not add him twice');

  const db4 = mk(); put(db4, SLUG, 'live', { ...firm, lawyers: [] }); db4.exec(sql);
  ok(get(db4, SLUG).lawyers.length === 1 && get(db4, SLUG).lawyersSolo === true, 'an empty lawyers list is treated as none');
  const db3 = mk(); db3.exec(sql); ok(db3.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there it does nothing');
}

// ---- what the site would load: every part of the record survives the site's own rules
const db = mk(); put(db, SLUG, 'live', firm); db.exec(sql);
const rec = get(db, SLUG);
const raw = rec.lawyers[0];
const lw = lawyersOf(rec);
ok(lw.length === 1 && lawyerHasPage(lw[0]) && lw[0].photo === '/images/lawyers/darcy-romaine.jpg', 'the site accepts him as a lawyer with a page of his own, with his picture');
{
  const c = cleanLawyers(rec.lawyers, 2026, null, { stored: true })[0] || {};
  ok(c.title === raw.title && c.callYear === 2003 && c.bio === raw.bio, 'the site keeps his role, year called and description as written');
  ok((c.achievements || []).length === 5 && JSON.stringify(c.achievements) === JSON.stringify(raw.achievements), 'all five lines of cases and committee work pass the site\'s rules');
}
ok(raw.bio.length <= 900 && !/specialist/i.test(JSON.stringify(raw)) && !/specialist/i.test(sql.replace(/^--.*$/gm, '')), 'nothing in his record uses the word "specialist" (LawDB\'s advertising rules do not allow it in owner text)');

// ---- the page
const addr = { 'darcy-romaine': 'darcyromaine' };
const page = renderFirmPage({ firm: rec, view: { tab: 'lawyer', lawyer: 'darcy-romaine', lawyerAddr: addr } });
ok(!!page, 'his page renders');
if (page) {
  ok(/<h1[^>]*class="pf-h1"[^>]*>Darcy Romaine<\/h1>/.test(page) && /rel="canonical" href="https:\/\/lawdb\.ca\/darcyromaine"/.test(page), 'it is titled with his name and lives at lawdb.ca/darcyromaine');
  ok(/Partner &amp; Courtroom Litigator/.test(page) && /Boland Romaine LLP/.test(page), 'it says what he does and where');
  ok(/src="\/images\/lawyers\/darcy-romaine\.jpg"/.test(page), 'it shows his headshot');
  ok(/catastrophic injury cases/.test(page) && /Ontario Public Guardian and Trustee/.test(page), 'it shows his description');
  ok(/Pelletier v\. Her Majesty the Queen/.test(page) && /Youssef v\. Redi-Mix Ltd\./.test(page) && /Civil Rules Committee/.test(page) && /Oatley-McLeish/.test(page), 'it lists his cases, committee work and writing');
  ok(/2003/.test(page), 'it shows the year he was called');
  ok(!/Verified by LawDB/.test(page) && !/specialist/i.test(page), 'it does not say he is verified, and makes no specialist claim');
  ok(/"@type":\s*"Person"/.test(page) && /"name":\s*"Darcy Romaine"/.test(page), 'search engines get a Person for him');
}
const lawyers = renderFirmPage({ firm: rec, view: { tab: 'lawyers', lawyerAddr: addr } });
ok(!!lawyers && /Darcy Romaine/.test(lawyers) && /href="\/darcyromaine"/.test(lawyers), 'the firm\'s Lawyers page lists him and links his page');
const overview = renderFirmPage({ firm: rec, view: null });
ok(/class="pf-tabs"/.test(overview) && /Lawyers/.test(overview), 'the firm\'s page has a Lawyers tab now');

// ---- the headshot
const st = statSync('images/lawyers/darcy-romaine.jpg');
const buf = readFileSync('images/lawyers/darcy-romaine.jpg');
ok(buf[0] === 0xff && buf[1] === 0xd8 && st.size < 60000 && st.size > 5000, `the headshot is a small JPEG (${st.size} bytes)`);

// ---- the firm's Google numbers (migration 0064: the Aurora listing's 4.9 from 40, the owner's choice), run against a real SQLite table
{
  const rsql = readFileSync('migrations/0064_boland_romaine_google.sql', 'utf8');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, rating REAL, review_count INTEGER, data TEXT, updated_at TEXT)');
  const put = (slug, status, rating, count) => db.prepare('INSERT INTO firms VALUES (?,?,?,?,?,?)').run(slug, status, rating, count, JSON.stringify({ name: slug, address: '2300 Yonge St, Toronto, ON M4P 1E4', phone: '(416) 549-1404', rating, count, mapsUrl: 'old', blurb: 'keep me' }), '2026-12-14');
  put(SLUG, 'live', 0, 0); put('other-firm', 'live', 0, 0);
  db.exec(rsql);
  const row = (s) => db.prepare('SELECT rating, review_count, data FROM firms WHERE slug = ?').get(s);
  const r = row(SLUG), d = JSON.parse(r.data);
  ok(r.rating === 4.9 && r.review_count === 40 && d.rating === 4.9 && d.count === 40 && /query_place_id=ChIJqbu31_7TKogRQjKZ4IK4hZA$/.test(d.mapsUrl), 'the migration sets 4.9 from 40 reviews and the Google listing link');
  ok(d.address === '2300 Yonge St, Toronto, ON M4P 1E4' && d.phone === '(416) 549-1404' && d.blurb === 'keep me', 'the profile keeps its Toronto address and phone, and nothing else on the record changes');
  ok(row('other-firm').rating === 0 && JSON.parse(row('other-firm').data).mapsUrl === 'old', 'no other firm is touched');
  db.prepare('UPDATE firms SET rating = 4.7, review_count = 55 WHERE slug = ?').run(SLUG);
  db.exec(rsql);
  ok(row(SLUG).rating === 4.7 && row(SLUG).review_count === 55, 'run again, or after the weekly refresh has set a rating, it changes nothing');
  const empty = new DatabaseSync(':memory:'); empty.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, rating REAL, review_count INTEGER, data TEXT, updated_at TEXT)'); empty.exec(rsql);
  ok(empty.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there, it does nothing');
  ok(!/review text|"text"|testimonial/i.test(rsql.replace(/^--.*$/gm, '')), 'no review text is saved');
  // what the profile then shows
  const rated = renderFirmPage({ firm: { ...rec, rating: 4.9, count: 40, mapsUrl: d.mapsUrl }, view: null });
  ok(!!rated && /4\.9/.test(rated) && /40/.test(rated) && !/No reviews yet/.test(rated), 'the profile shows 4.9 from 40 Google reviews and no longer says "No reviews yet"');
}

if (bad) { console.error(`${bad} Darcy Romaine check(s) failed`); process.exit(1); }
console.log('Darcy Romaine checks passed');
