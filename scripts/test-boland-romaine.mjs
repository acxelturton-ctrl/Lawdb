// Boland Romaine LLP's partners and rating (the owner, 14 December 2026: "add Darcy's lawyer page under Boland Romaine", "add Tim Boland as well", then a screenshot of the firm's Google listing):
// the data migrations put the two lawyers' records on the firm and give the firm its Google rating; the pages show what the firm gave and nothing here claims more than that (no "Verified by LawDB",
// no licence number, and no "specialist" or "best lawyers" claim, which LawDB's advertising rules do not allow in owner text).
//   node --no-warnings scripts/test-boland-romaine.mjs
import { readFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { renderFirmPage } from '../src/render/firm-page.js';
import { lawyersOf, lawyerHasPage, cleanLawyers } from '../src/lib/lawyers.js';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const sql = readFileSync('migrations/0063_boland_romaine_lawyers.sql', 'utf8');
const SLUG = 'boland-romaine-llp-toronto';

const firm = { slug: SLUG, handle: 'bolandromainellp', name: 'Boland Romaine LLP', city: 'Toronto', province: 'ON', address: '2300 Yonge St, Toronto, ON M4P 1E4', phone: '(416) 549-1404', website: 'https://bolandromaine.com/', featured: true, caseTypes: ['injury'], tags: ['Personal Injury'], type: 'logo', initials: 'BR' };
const mk = () => { const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, data TEXT, updated_at TEXT)'); return db; };
const put = (db, slug, status, rec) => db.prepare('INSERT INTO firms VALUES (?,?,?,?)').run(slug, status, JSON.stringify(rec), '2026-12-14');
const get = (db, slug) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(slug).data);
const raw = (db) => db.prepare('SELECT data FROM firms WHERE slug = ?').get(SLUG).data;

// ---- the migration, run against a real SQLite table
{
  const db = mk(); put(db, SLUG, 'live', firm); put(db, 'other-firm', 'live', { slug: 'other-firm', name: 'Other' }); put(db, 'pending', 'pending', { slug: 'pending' });
  db.exec(sql);
  const r = get(db, SLUG), [t, d] = r.lawyers || [];
  ok(r.lawyers.length === 2 && t && d && r.name === firm.name && r.phone === firm.phone && r.featured === true, 'the migration lists two lawyers on Boland Romaine and leaves the rest of the record alone');
  ok(t.slug === 'tim-boland' && d.slug === 'darcy-romaine', 'Tim Boland is listed first, then Darcy Romaine');
  ok(t.name === 'Tim Boland' && t.title === 'Founding Partner & Trial Lawyer' && t.featured === true && t.confirmed === true && !('callYear' in t), 'Tim: name, role, the firm\'s own statement flags, and no year called (none was given)');
  ok(d.name === 'Darcy Romaine' && d.title === 'Partner & Courtroom Litigator' && d.callYear === 2003 && d.featured === true && d.confirmed === true, 'Darcy: name, role, year called (2003) and the firm\'s own statement flags');
  ok(t.photo === '/images/lawyers/tim-boland.jpg' && d.photo === '/images/lawyers/darcy-romaine.jpg' && t.photoConfirmed === true && d.photoConfirmed === true, 'each headshot is the picture kept with the site, confirmed');
  ok(!('verified' in t) && !('verified' in d), 'neither record says they have been verified (that is the admin\'s step, after a look at the Law Society directory)');
  ok(['education', 'languages', 'linkedin'].every((k) => !(k in t) && !(k in d)), 'no school, language or LinkedIn page is listed, because none was given');
  ok(get(db, 'other-firm').lawyers === undefined && get(db, 'pending').lawyers === undefined, 'no other firm, and no firm that is not live, is touched');
  const before = raw(db);
  db.exec(sql); ok(raw(db) === before, 'run again it changes nothing');

  const db2 = mk(); put(db2, SLUG, 'live', { ...firm, lawyers: [{ name: 'Someone Else', slug: 'someone-else', title: 'Partner', confirmed: true }] }); db2.exec(sql);
  ok(get(db2, SLUG).lawyers.map((l) => l.slug).join() === 'someone-else,tim-boland,darcy-romaine', 'a firm that already lists lawyers keeps them and gets the two added after them');
  const before2 = raw(db2);
  db2.exec(sql); ok(raw(db2) === before2, 'run again on that firm it does not add either of them twice');

  const db5 = mk(); put(db5, SLUG, 'live', { ...firm, lawyers: [{ name: 'Darcy Romaine', slug: 'darcy-romaine', title: 'Partner', confirmed: true }] }); db5.exec(sql);
  ok(get(db5, SLUG).lawyers.map((l) => l.slug).join() === 'darcy-romaine,tim-boland', 'where Darcy is already listed only Tim is added');

  const db4 = mk(); put(db4, SLUG, 'live', { ...firm, lawyers: [] }); db4.exec(sql);
  ok(get(db4, SLUG).lawyers.length === 2, 'an empty lawyers list is treated as none');
  const db3 = mk(); db3.exec(sql); ok(db3.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there it does nothing');
}

// ---- what the site would load: every part of each record survives the site\'s own rules
const db = mk(); put(db, SLUG, 'live', firm); db.exec(sql);
const rec = get(db, SLUG);
const lw = lawyersOf(rec);
ok(lw.length === 2 && lw.every(lawyerHasPage) && lw[0].photo === '/images/lawyers/tim-boland.jpg' && lw[1].photo === '/images/lawyers/darcy-romaine.jpg', 'the site accepts both as lawyers with a page of their own, with their pictures');
{
  const c = cleanLawyers(rec.lawyers, 2026, null, { stored: true });
  rec.lawyers.forEach((r, i) => {
    ok(c[i] && c[i].title === r.title && c[i].bio === r.bio && JSON.stringify(c[i].achievements) === JSON.stringify(r.achievements) && r.achievements.length === 5, `${r.name}: the site keeps the role and description as written, and all five lines of cases and awards pass its rules`);
    ok(r.bio.length <= 900, `${r.name}: the description is within the 900-character limit`);
  });
}
const allText = JSON.stringify(rec.lawyers) + sql.replace(/^--.*$/gm, '');
ok(!/specialist/i.test(allText) && !/best\s+lawyers/i.test(allText), 'nothing in either record uses "specialist" or "Best Lawyers" (LawDB\'s advertising rules do not allow them in owner text)');

// ---- the pages
const addr = { 'darcy-romaine': 'darcyromaine', 'tim-boland': 'timboland' };
const pageFor = (slug) => renderFirmPage({ firm: rec, view: { tab: 'lawyer', lawyer: slug, lawyerAddr: addr } });
{
  const page = pageFor('darcy-romaine');
  ok(!!page, 'Darcy\'s page renders');
  if (page) {
    ok(/<h1[^>]*class="pf-h1"[^>]*>Darcy Romaine<\/h1>/.test(page) && /rel="canonical" href="https:\/\/lawdb\.ca\/darcyromaine"/.test(page), 'it is titled with his name and lives at lawdb.ca/darcyromaine');
    ok(/Partner &amp; Courtroom Litigator/.test(page) && /Boland Romaine LLP/.test(page) && /src="\/images\/lawyers\/darcy-romaine\.jpg"/.test(page), 'it says what he does and where, and shows his headshot');
    ok(/catastrophic injury cases/.test(page) && /Ontario Public Guardian and Trustee/.test(page), 'it shows his description');
    ok(/Pelletier v\. Her Majesty the Queen/.test(page) && /Youssef v\. Redi-Mix Ltd\./.test(page) && /Civil Rules Committee/.test(page) && /Oatley-McLeish/.test(page), 'it lists his cases, committee work and writing');
    ok(/2003/.test(page), 'it shows the year he was called');
    ok(!/Verified by LawDB/.test(page) && !/specialist/i.test(page), 'it does not say he is verified, and makes no specialist claim');
    ok(/"@type":\s*"Person"/.test(page) && /"name":\s*"Darcy Romaine"/.test(page), 'search engines get a Person for him');
  }
}
{
  const page = pageFor('tim-boland');
  ok(!!page, 'Tim\'s page renders');
  if (page) {
    ok(/<h1[^>]*class="pf-h1"[^>]*>Tim Boland<\/h1>/.test(page) && /rel="canonical" href="https:\/\/lawdb\.ca\/timboland"/.test(page), 'it is titled with his name and lives at lawdb.ca/timboland');
    ok(/Founding Partner &amp; Trial Lawyer/.test(page) && /Boland Romaine LLP/.test(page) && /src="\/images\/lawyers\/tim-boland\.jpg"/.test(page), 'it says what he does and where, and shows his headshot');
    ok(/more than four decades/.test(page) && /precedent-setting verdicts/.test(page), 'it shows his description');
    ok(/H\. Bruce T\. Hillyer Award, 2008/.test(page) && /Tim Boland Award/.test(page) && /Access to Justice committee/.test(page) && /Oatley McLeish Guide/.test(page) && /Lexpert/.test(page), 'it lists his awards, committee work and writing');
    ok(!/years in practice/.test(page), 'it does not state a number of years in practice (no year called was given)');
    ok(!/Verified by LawDB/.test(page) && !/specialist/i.test(page) && !/Best Lawyers/.test(page), 'it does not say he is verified, and makes no specialist or Best Lawyers claim');
    ok(/"@type":\s*"Person"/.test(page) && /"name":\s*"Tim Boland"/.test(page), 'search engines get a Person for him');
  }
}
const lawyers = renderFirmPage({ firm: rec, view: { tab: 'lawyers', lawyerAddr: addr } });
ok(!!lawyers && /Tim Boland/.test(lawyers) && /Darcy Romaine/.test(lawyers) && /href="\/timboland"/.test(lawyers) && /href="\/darcyromaine"/.test(lawyers) && lawyers.indexOf('Tim Boland') < lawyers.indexOf('Darcy Romaine'), 'the firm\'s Lawyers page lists both, Tim first, and links their pages');
const overview = renderFirmPage({ firm: rec, view: null });
ok(/class="pf-tabs"/.test(overview) && /Lawyers/.test(overview), 'the firm\'s page has a Lawyers tab now');

// ---- the headshots
for (const f of ['tim-boland', 'darcy-romaine']) {
  const st = statSync(`images/lawyers/${f}.jpg`), buf = readFileSync(`images/lawyers/${f}.jpg`);
  ok(buf[0] === 0xff && buf[1] === 0xd8 && st.size < 60000 && st.size > 5000, `${f}: the headshot is a small JPEG (${st.size} bytes)`);
}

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

// ---- the tags in the firm's description (migration 0065), run against a real SQLite table
{
  const tsql = readFileSync('migrations/0065_boland_romaine_tags.sql', 'utf8');
  const about = "Boland Romaine LLP is an Ontario personal injury law firm representing injured individuals and their families across Toronto.\n\nThe firm's lawyers, including Tim Boland, Darcy Romaine and Michael Connolly, have experience representing individuals in complex personal injury litigation before Ontario courts.\n\nThe firm serves individuals seeking personal injury lawyers in Toronto, Aurora and other Ontario communities.";
  const mkA = () => { const d = new DatabaseSync(':memory:'); d.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, about TEXT, data TEXT, updated_at TEXT)'); return d; };
  const putA = (d, slug, status, a) => d.prepare('INSERT INTO firms VALUES (?,?,?,?,?)').run(slug, status, a, '{}', '2026-12-14');
  const aboutOf = (d, slug = SLUG) => d.prepare('SELECT about FROM firms WHERE slug = ?').get(slug).about;
  const d1 = mkA(); putA(d1, SLUG, 'live', about); putA(d1, 'other-firm', 'live', about); putA(d1, 'pending', 'pending', about);
  d1.exec(tsql);
  const a1 = aboutOf(d1);
  ok(a1 === about.replace('Tim Boland, Darcy Romaine', '@tim-boland, @darcy-romaine'), 'the migration turns the two names into tags and changes nothing else in the description');
  ok(/Michael Connolly/.test(a1) && !/@michael/.test(a1), 'Michael Connolly, who has no page, stays as the firm wrote him');
  ok(aboutOf(d1, 'other-firm') === about && aboutOf(d1, 'pending') === about, 'no other firm, and no firm that is not live, is touched');
  d1.exec(tsql); ok(aboutOf(d1) === a1, 'run again it changes nothing');
  const d2 = mkA(); putA(d2, SLUG, 'live', 'A different description the firm wrote itself.'); d2.exec(tsql);
  ok(aboutOf(d2) === "A different description the firm wrote itself.\n\nMeet the firm's partners: @tim-boland and @darcy-romaine.", 'where the firm\'s text no longer names them, one plain line with both tags is added at the end');
  d2.exec(tsql); ok((aboutOf(d2).match(/@tim-boland/g) || []).length === 1, 'run again it does not add the line twice');
  const d3 = mkA(); putA(d3, SLUG, 'live', ''); d3.exec(tsql); ok(aboutOf(d3) === '', 'a firm with no description is left without one');
  const d4 = mkA(); d4.exec(tsql); ok(d4.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there it does nothing');
  // what the profile shows: both names are links to their pages, Michael Connolly is plain text, and the stored text keeps the tags
  const dbT = mk(); put(dbT, SLUG, 'live', firm); dbT.exec(sql);
  const recT = get(dbT, SLUG);
  const html = renderFirmPage({ firm: { ...recT, about: a1 }, view: { lawyerAddr: addr } });
  ok(!!html && /<a href="\/timboland">Tim Boland<\/a>/.test(html) && /<a href="\/darcyromaine">Darcy Romaine<\/a>/.test(html), 'the profile shows Tim Boland and Darcy Romaine as links to their own pages');
  ok(/including <a href="\/timboland">Tim Boland<\/a>, <a href="\/darcyromaine">Darcy Romaine<\/a> and Michael Connolly,/.test(html || ''), 'the sentence reads as the firm wrote it, with Michael Connolly as plain text');
  ok(!/@tim-boland|@darcy-romaine/.test(html || ''), 'no stray tag text shows on the page');
}

if (bad) { console.error(`${bad} Boland Romaine check(s) failed`); process.exit(1); }
console.log('Boland Romaine checks passed');
