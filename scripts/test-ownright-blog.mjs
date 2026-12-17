// Ownright's blog (the owner, 17 December 2026: "pull blogs for Ownright"): the site publishes no RSS feed or WordPress post list, so the six newest articles are put where the feed reader would have
// put them (migration 0069). Run against a real SQLite table, and the posts are read back the way the profile page reads them.
//   node --no-warnings scripts/test-ownright-blog.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { shownArticles, articlesTabOn } from '../src/lib/articles.js';
import { cleanImageUrl, plain } from '../src/lib/feeds.js';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
const sql = read('migrations/0069_ownright_blog.sql');
const SLUG = 'ownright-toronto';

const mk = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, status TEXT, featured INTEGER DEFAULT 0)');
  for (const f of ['0008_blog_feeds.sql', '0011_post_images.sql', '0024_feed_page_only.sql']) db.exec(read(`migrations/${f}`).replace(/--.*$/gm, ''));
  return db;
};
const firm = (db, slug, status = 'live') => db.prepare('INSERT INTO firms (slug, status, featured) VALUES (?,?,1)').run(slug, status);
const posts = (db, slug = SLUG) => db.prepare('SELECT * FROM firm_posts WHERE firm_slug = ? ORDER BY published_at DESC, id DESC').all(slug).map((r) => ({ ...r }));

{
  const db = mk(); firm(db, SLUG); firm(db, 'other-firm'); firm(db, 'pending-firm', 'pending');
  db.exec(sql);
  const p = posts(db);
  ok(p.length === 6, 'six articles are added');
  ok(p.every((r) => /^https:\/\/ownright\.com\/blog\/[a-z0-9-]+\/[a-z0-9-]+$/.test(r.url) && r.guid === 'ownright:' + r.url.split('/').pop()), 'each links to its article on ownright.com, and has a stable id of its own');
  ok(p.every((r) => /^\d{4}-\d{2}-\d{2} 00:00:00$/.test(r.published_at) && r.published_at >= '2026-12-01' && r.published_at <= '2026-12-17 23:59:59'), 'each has the date it was published (all in December 2026, none in the future)');
  ok(p.every((r) => r.title && r.title.length <= 200 && r.excerpt && r.excerpt.length <= 600 && plain(r.excerpt) === r.excerpt && plain(r.title) === r.title), 'each has a headline and the firm\'s own summary, plain text of at most 600 characters');
  ok(p.every((r) => cleanImageUrl(r.image_url, 'https://ownright.com/') === r.image_url) && new Set(p.map((r) => r.image_url)).size === 6, 'each has its own picture, an address the feed reader would accept, and no picture repeats');
  ok(db.prepare('SELECT COUNT(*) AS n FROM firm_feeds WHERE firm_slug = ?').get(SLUG).n === 1 && db.prepare('SELECT enabled, status, source, page_only FROM firm_feeds WHERE firm_slug = ?').get(SLUG).enabled === 1, 'the firm has a blog row that is switched on, so the posts can show');
  ok(posts(db, 'other-firm').length === 0 && posts(db, 'pending-firm').length === 0, 'no other firm, and no firm that is not live, gets any');
  const before = JSON.stringify(posts(db));
  db.exec(sql); ok(JSON.stringify(posts(db)) === before, 'run again it adds nothing twice');
  // what the profile page does with them: the Articles tab and the cards
  const shown = shownArticles(p.map((r) => ({ id: r.id, title: r.title, url: r.url, publishedAt: r.published_at, excerpt: r.excerpt, image: r.image_url })), SLUG);
  ok(shown.length === 6 && articlesTabOn(shown) && shown[0].title.startsWith('Can you be on title but not on the mortgage'), 'the page counts all six as articles, so the firm gets its Articles tab, newest first');
}
{
  const db = mk(); firm(db, SLUG);
  db.prepare("INSERT INTO firm_feeds (firm_slug, source, enabled, status) VALUES (?, 'auto', 0, 'none')").run(SLUG);
  db.exec(sql);
  const f = db.prepare('SELECT enabled, status FROM firm_feeds WHERE firm_slug = ?').get(SLUG);
  ok(f.enabled === 0 && f.status === 'none', 'a blog an admin has switched off stays switched off');
}
{
  const db = mk(); firm(db, SLUG);
  db.prepare("INSERT INTO firm_feeds (firm_slug, source, enabled, status, feed_url) VALUES (?, 'manual', 1, 'ok', 'https://ownright.com/blog/rss.xml')").run(SLUG);
  db.exec(sql);
  const f = db.prepare('SELECT source, status, feed_url FROM firm_feeds WHERE firm_slug = ?').get(SLUG);
  ok(f.source === 'manual' && f.feed_url === 'https://ownright.com/blog/rss.xml', 'a feed address set by hand is left as it is');
}
{
  const db = mk(); db.exec(sql);
  ok(db.prepare('SELECT COUNT(*) AS n FROM firm_posts').get().n === 0 && db.prepare('SELECT COUNT(*) AS n FROM firm_feeds').get().n === 0, 'where the firm is not there it does nothing');
}
ok(!/<[a-z!]/i.test(sql.replace(/^--.*$/gm, '').replace(/INSERT|SELECT|FROM|WHERE|ON CONFLICT[^\n]*/g, '')), 'no markup is stored');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nOwnright blog checks passed');
