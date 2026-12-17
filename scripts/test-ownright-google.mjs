// Ownright's Google numbers (the owner, 17 December 2026: "add Google review for Ownright"): the data migration is run against a real SQLite table.
//   node --no-warnings scripts/test-ownright-google.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { renderFirmPage } from '../src/render/firm-page.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const sql = readFileSync('migrations/0066_ownright_google.sql', 'utf8');
const SLUG = 'ownright-toronto';
const mk = () => { const d = new DatabaseSync(':memory:'); d.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, rating REAL, review_count INTEGER, data TEXT, updated_at TEXT)'); return d; };
const put = (d, slug, status, rating, count) => d.prepare('INSERT INTO firms VALUES (?,?,?,?,?,?)').run(slug, status, rating, count, JSON.stringify({ name: slug, address: '545 King Street West, Toronto, ON M5V 1M1', phone: '647-492-9515', rating, count, mapsUrl: 'old', blurb: 'keep me' }), '2026-12-17');
const row = (d, s) => d.prepare('SELECT rating, review_count, data FROM firms WHERE slug = ?').get(s);

const db = mk(); put(db, SLUG, 'live', 0, 0); put(db, 'other-firm', 'live', 0, 0); put(db, 'pending-firm', 'pending', 0, 0);
db.exec(sql);
const r = row(db, SLUG), d = JSON.parse(r.data);
ok(r.rating === 4.9 && r.review_count === 1798 && d.rating === 4.9 && d.count === 1798 && /query_place_id=ChIJP8Sn_GDEva4Rqx4cJlPjNl8$/.test(d.mapsUrl), 'the migration sets 4.9 from 1,798 reviews and the Google listing link');
ok(d.address === '545 King Street West, Toronto, ON M5V 1M1' && d.phone === '647-492-9515' && d.blurb === 'keep me', 'the profile keeps its address and phone, and nothing else on the record changes');
ok(row(db, 'other-firm').rating === 0 && JSON.parse(row(db, 'other-firm').data).mapsUrl === 'old' && row(db, 'pending-firm').rating === 0, 'no other firm, and no firm that is not live, is touched');
db.prepare('UPDATE firms SET rating = 4.8, review_count = 1810 WHERE slug = ?').run(SLUG);
db.exec(sql);
ok(row(db, SLUG).rating === 4.8 && row(db, SLUG).review_count === 1810, 'run again, or after the weekly refresh has set a rating, it changes nothing');
const empty = mk(); empty.exec(sql);
ok(empty.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there, it does nothing');
ok(!/review text|"text"|testimonial/i.test(sql.replace(/^--.*$/gm, '')), 'no review text is saved');
const page = renderFirmPage({ firm: { name: 'Ownright', handle: 'ownright', city: 'Toronto', province: 'ON', address: '545 King Street West, Toronto, ON M5V 1M1', phone: '647-492-9515', website: 'https://ownright.com', featured: true, caseTypes: ['realestate'], rating: 4.9, count: 1798, mapsUrl: d.mapsUrl }, view: null });
ok(!!page && /4\.9/.test(page) && /1,?798/.test(page) && !/No reviews yet/.test(page), 'the profile then shows 4.9 from 1,798 Google reviews and no longer says "No reviews yet"');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nOwnright Google checks passed');
