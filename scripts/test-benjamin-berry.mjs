// Benjamin Berry's lawyer page at Ownright (the owner, 17 December 2026: "make a page for Benjamin Berry and look him up"): the data migration puts his record on the firm, the page shows what the
// firm's own website and press coverage say (role, that he has closed thousands of Ontario real estate transactions, how the business started), plus the picture and LinkedIn page the owner sent: no year called
// or school (none was found), no "Verified by LawDB", no licence number.
//   node --no-warnings scripts/test-benjamin-berry.mjs
import { readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { renderFirmPage } from '../src/render/firm-page.js';
import { lawyersOf, lawyerHasPage, cleanLawyers } from '../src/lib/lawyers.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const sql = readFileSync('migrations/0067_benjamin_berry.sql', 'utf8');
const SLUG = 'ownright-toronto';
const firm = { slug: SLUG, handle: 'ownright', name: 'Ownright', city: 'Toronto', province: 'ON', address: '545 King Street West, Toronto, ON M5V 1M1', phone: '647-492-9515', website: 'https://ownright.com', featured: true, caseTypes: ['realestate'], type: 'mono', initials: 'OW' };
const mk = () => { const d = new DatabaseSync(':memory:'); d.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, data TEXT, updated_at TEXT)'); return d; };
const put = (d, slug, status, rec) => d.prepare('INSERT INTO firms VALUES (?,?,?,?)').run(slug, status, JSON.stringify(rec), '2026-12-17');
const get = (d, slug = SLUG) => JSON.parse(d.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);
const raw = (d) => d.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data;

{
  const db = mk(); put(db, SLUG, 'live', firm); put(db, 'other-firm', 'live', { slug: 'other-firm', name: 'Other' }); put(db, 'pending', 'pending', { slug: 'pending' });
  db.exec(sql);
  const r = get(db), b = (r.lawyers || [])[0] || {};
  ok(r.lawyers.length === 1 && r.lawyersSolo === true && r.name === 'Ownright' && r.phone === firm.phone && r.featured === true, 'the migration lists one lawyer on Ownright, marks the firm as having just the one, and leaves the rest of the record alone');
  ok(b.name === 'Benjamin Berry' && b.slug === 'benjamin-berry' && b.title === 'Co-founder & Principal Lawyer' && b.featured === true && b.confirmed === true, 'his name, role and the firm\'s own statement flags');
  ok(['callYear', 'education', 'languages', 'verified'].every((k) => !(k in b)), 'no year called, school or language is listed (none was found), and he is not marked verified');
  ok(b.linkedin === 'https://www.linkedin.com/in/benjamin-berry-b2b49280' && b.photo === '/images/lawyers/benjamin-berry.jpg' && b.photoConfirmed === true, 'his LinkedIn page (without the share-link tracking) and the picture the owner sent are on the record, the picture confirmed');
  ok(get(db, 'other-firm').lawyers === undefined && get(db, 'pending').lawyers === undefined, 'no other firm, and no firm that is not live, is touched');
  const before = raw(db);
  db.exec(sql); ok(raw(db) === before, 'run again it changes nothing');
  const db2 = mk(); put(db2, SLUG, 'live', { ...firm, lawyers: [{ name: 'Someone Else', slug: 'someone-else', title: 'Associate Lawyer', confirmed: true }] }); db2.exec(sql);
  ok(get(db2).lawyers.map((l) => l.slug).join() === 'someone-else,benjamin-berry' && get(db2).lawyersSolo === undefined, 'a firm that already lists lawyers keeps them and gets him added after them, with no one-lawyer flag');
  const b2 = raw(db2); db2.exec(sql); ok(raw(db2) === b2, 'run again on that firm it does not add him twice');
  const db3 = mk(); put(db3, SLUG, 'live', { ...firm, lawyers: [] }); db3.exec(sql);
  ok(get(db3).lawyers.length === 1 && get(db3).lawyersSolo === true, 'an empty lawyers list is treated as none');
  const db4 = mk(); db4.exec(sql); ok(db4.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there it does nothing');
}

const db = mk(); put(db, SLUG, 'live', firm); db.exec(sql);
const rec = get(db);
const lw = lawyersOf(rec);
ok(lw.length === 1 && lawyerHasPage(lw[0]) && lw[0].photo === '/images/lawyers/benjamin-berry.jpg' && lw[0].linkedin === 'https://www.linkedin.com/in/benjamin-berry-b2b49280', 'the site accepts him as a lawyer with a page of his own, with his picture and LinkedIn page');
{
  const c = cleanLawyers(rec.lawyers, 2026, null, { stored: true })[0] || {}, r = rec.lawyers[0];
  ok(c.title === r.title && c.bio === r.bio && JSON.stringify(c.achievements) === JSON.stringify(r.achievements) && r.achievements.length === 2, 'the site keeps his role and description as written, and both lines pass its rules');
  ok(r.bio.length <= 900, 'the description is within the 900-character limit');
}
ok(!/specialist/i.test(JSON.stringify(rec.lawyers)) && !/best\s+lawyers/i.test(JSON.stringify(rec.lawyers)) && !/72474/.test(JSON.stringify(rec.lawyers) + sql.replace(/^--.*$/gm, '')), 'no "specialist" or "best lawyers" claim, and his licence number is stored nowhere');

const addr = { 'benjamin-berry': 'benjaminberry' };
const page = renderFirmPage({ firm: rec, view: { tab: 'lawyer', lawyer: 'benjamin-berry', lawyerAddr: addr } });
ok(!!page, 'his page renders');
if (page) {
  ok(/<h1[^>]*class="pf-h1"[^>]*>Benjamin Berry<\/h1>/.test(page) && /rel="canonical" href="https:\/\/lawdb\.ca\/benjaminberry"/.test(page), 'it is titled with his name and lives at lawdb.ca/benjaminberry');
  ok(/Co-founder &amp; Principal Lawyer/.test(page) && /Ownright/.test(page), 'it says what he does and where');
  ok(/closed thousands of real estate transactions/.test(page) && /Robert Saunders and Joel Fox/.test(page), 'it shows his description');
  ok(/renamed Ownright in 2025/.test(page) && /Co-founded Ownright in 2022/.test(page), 'it lists the two lines about the business');
  ok(!/years in practice/.test(page), 'it states no number of years in practice (no year called was found)');
  ok(/src="\/images\/lawyers\/benjamin-berry\.jpg"/.test(page) && /href="https:\/\/www\.linkedin\.com\/in\/benjamin-berry-b2b49280"/.test(page), 'it shows his picture and links his LinkedIn page');
  ok(!/Verified by LawDB/.test(page) && !/specialist/i.test(page), 'it does not say he is verified, and makes no specialist claim');
  ok(/"@type":\s*"Person"/.test(page) && /"name":\s*"Benjamin Berry"/.test(page), 'search engines get a Person for him');
}
{
  const buf = readFileSync('images/lawyers/benjamin-berry.jpg'), st = statSync('images/lawyers/benjamin-berry.jpg');
  ok(buf[0] === 0xff && buf[1] === 0xd8 && st.size < 60000 && st.size > 5000, `the headshot is a small JPEG (${st.size} bytes)`);
}
const lawyers = renderFirmPage({ firm: rec, view: { tab: 'lawyers', lawyerAddr: addr } });
ok(!!lawyers && /Benjamin Berry/.test(lawyers) && /href="\/benjaminberry"/.test(lawyers), 'the firm\'s Lawyers page lists him and links his page');
const overview = renderFirmPage({ firm: rec, view: null });
ok(/class="pf-tabs"/.test(overview) && /Lawyers/.test(overview), 'the firm\'s page has a Lawyers tab now');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nBenjamin Berry checks passed');
