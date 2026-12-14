// The Reviews tab of the map's firm sheet (the owner, 14 December 2026, looking at a firm that had just been approved: "0.0 (0)", no reviews): a firm with no Google reviews yet says
// "No reviews yet" instead of 0.0 and empty stars, and the client comments a firm publishes on its own website (the same ones as "What clients say" on its profile) are shown under the
// rating. Rindi Law's Google numbers ship as a data migration (0061).
//   node --no-warnings scripts/test-map-reviews.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.error('FAIL  ' + m); } };
const js = readFileSync('lawdb-map.js', 'utf8'), css = readFileSync('lawdb-map.css', 'utf8');
const slice = (a, b) => js.slice(js.indexOf(a), js.indexOf(b));

// ---- the pieces, run for real
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IC = {};
const code = slice('function rated(f)', 'function fmtKm(d)') + slice('function quotesOf(f)', 'function detailHtml(f)');
const { rated, quotesOf, quotesHtml, reviewsPane } = new Function('esc', 'IC', code + '; return { rated, quotesOf, quotesHtml, reviewsPane };')(esc, IC);

ok(rated({ rating: 4.8, count: 12 }) && !rated({ rating: 0, count: 0 }) && !rated({ rating: 5, count: 0 }) && !rated({ rating: 0, count: 3 }) && !rated(null), 'a firm is rated only with a rating and at least one review');

const good = { text: 'Rindi made our closing painless. He answered every question quickly and explained each step in plain words.', author: 'Priya S.', url: 'https://rindilaw.ca/testimonials/' };
const firm = { name: 'Rindi Law', rating: 0, count: 0, mapsUrl: 'https://www.google.com/maps/search/?api=1&query=x', comments: [good] };
const none = reviewsPane({ ...firm, comments: undefined });
ok(/No reviews yet/.test(none) && !/0\.0/.test(none) && !/gm-stars/.test(none) && /Look for reviews on Google/.test(none) && !/What clients say/.test(none), 'an unrated firm with no comments says "No reviews yet" (no 0.0, no empty stars) and links Google');
const withQuotes = reviewsPane(firm);
ok(/No reviews yet/.test(withQuotes) && /What clients say/.test(withQuotes) && /<blockquote>Rindi made our closing painless/.test(withQuotes) && /<figcaption>Priya S\.<\/figcaption>/.test(withQuotes), 'an unrated firm that publishes comments shows them under "What clients say"');
ok(/Shown as the firm published them on its own website\. LawDB has not verified these comments\./.test(withQuotes) && /href="https:\/\/rindilaw\.ca\/testimonials\/" target="_blank" rel="noopener nofollow">Read more on the firm/.test(withQuotes), 'the comments say whose they are, that LawDB has not verified them, and link the firm\'s own page (nofollow)');
const rated5 = reviewsPane({ ...firm, rating: 5, count: 21, comments: [] });
ok(/<b>5\.0<\/b>/.test(rated5) && /21 Google reviews/.test(rated5) && /Read the reviews on Google/.test(rated5) && /are from Google/.test(rated5) && !/No reviews yet/.test(rated5), 'a rated firm shows its Google rating, the count and the link');
ok(/21 Google reviews/.test(rated5) && /1 Google review</.test(reviewsPane({ ...firm, rating: 5, count: 1, comments: [] })), 'one review is "1 Google review"');

// ---- what is shown as a comment
ok(quotesOf({ comments: [good, good, good, good, good] }).length === 3, 'at most three comments');
ok(quotesOf({ commentsOff: true, comments: [good] }).length === 0, 'a firm that turned its comments off shows none');
ok(quotesOf({ comments: [{ text: 'Too short', url: 'https://x.example/' }, { text: 'x'.repeat(900), url: 'https://x.example/' }, null, 'text', { text: 5 }] }).length === 0, 'a very short or very long comment, or anything that is not a comment, is left out');
ok(quotesOf({ comments: [{ ...good, url: 'javascript:alert(1)' }] })[0].url === '' && !/href=/.test(quotesHtml({ comments: [{ ...good, url: 'javascript:alert(1)' }] })), 'a source that is not https is never linked');
const hostile = quotesHtml({ comments: [{ text: 'Great work <script>alert(1)</script> and "very" helpful service all around.', author: '<b>Eve</b>', url: 'https://x.example/?a=1&b=2' }] });
ok(!/<script>|<b>Eve/.test(hostile) && /&lt;script&gt;/.test(hostile) && /&lt;b&gt;Eve/.test(hostile), 'comment text and the name are written as text, never as markup');
ok(quotesHtml({ comments: [] }) === '' && quotesHtml({}) === '', 'no comments, no section');

// ---- no "0.0 (0)" anywhere else on the map
const item = slice('function itemHtml(f, detail)', '/* the firm\'s Featured lawyers');
ok(/rated\(f\) \? '<div class="gm-i-rate">/.test(item) && /gm-i-norate">No reviews yet</.test(item), 'the card shows "No reviews yet" for a firm with no reviews');
ok(/rated\(g\) \? '<i class="gm-nb-r">/.test(js) && /'No reviews yet · '/.test(js), 'a nearby firm with no reviews says so');
ok(/sub: \(rated\(f\) \? '★ ' \+ f\.rating\.toFixed\(1\) \+ ' \(' \+ f\.count \+ '\) · ' : ''\) \+ firmArea\(f\)/.test(js), 'the name on the map has no "★ 0.0 (0)" for a firm with no reviews');
ok(/\.gm-cmt\{[^}]*border-left:3px solid #c9a050/.test(css) && /\.gm-cmt blockquote::before\{ content:"\\201C"; \}/.test(css) && /\.gm-rv-none b\{/.test(css) && !/\.gm-q\{ margin:0 0 10px/.test(css), 'the comments and the no-reviews message are styled (and not with .gm-q, which the search box already uses)');

// ---- Rindi Law's Google numbers (migration 0061), run against a real SQLite table
{
  const sql = readFileSync('migrations/0061_rindi_law_google.sql', 'utf8');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, rating REAL, review_count INTEGER, data TEXT, updated_at TEXT)');
  const put = (slug, status, rating, count) => db.prepare('INSERT INTO firms VALUES (?,?,?,?,?,?)').run(slug, status, rating, count, JSON.stringify({ name: slug, rating, count, mapsUrl: 'old', blurb: 'keep me' }), '2026-12-14');
  put('rindi-law-professional-corporation-vaughan', 'live', 0, 0);
  put('other-firm', 'live', 0, 0);
  db.exec(sql);
  const row = (s) => db.prepare('SELECT rating, review_count, data FROM firms WHERE slug = ?').get(s);
  const r = row('rindi-law-professional-corporation-vaughan'), d = JSON.parse(r.data);
  ok(r.rating === 5 && r.review_count === 21 && d.rating === 5 && d.count === 21 && /query_place_id=ChIJdWuqa38vK4gR6m5sBjo34g0$/.test(d.mapsUrl) && d.blurb === 'keep me', 'the migration sets 5.0 from 21 reviews and the Google listing link, and changes nothing else in the record');
  ok(row('other-firm').rating === 0 && JSON.parse(row('other-firm').data).mapsUrl === 'old', 'no other firm is touched');
  db.prepare("UPDATE firms SET rating = 4.4, review_count = 30 WHERE slug = 'rindi-law-professional-corporation-vaughan'").run();
  db.exec(sql);
  ok(row('rindi-law-professional-corporation-vaughan').rating === 4.4 && row('rindi-law-professional-corporation-vaughan').review_count === 30, 'run again, or after the weekly refresh has set a rating, it changes nothing');
  const empty = new DatabaseSync(':memory:'); empty.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, rating REAL, review_count INTEGER, data TEXT, updated_at TEXT)'); empty.exec(sql);
  ok(empty.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there, it does nothing');
  ok(!/review text|"text"|testimonial/i.test(sql.replace(/^--.*$/gm, '')), 'no review text is saved');
}

if (bad) { console.error(`${bad} map reviews check(s) failed`); process.exit(1); }
console.log('map reviews checks passed');
