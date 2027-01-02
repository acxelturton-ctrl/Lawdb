// Case topic pages: one page for one kind of case inside a practice area (/truck-accident-lawyers, under Personal Injury). The words and facts of a page are data/topics/<id>.json; the
// firms, ratings and articles on it are read live, so a firm that becomes Featured, changes its rating or writes a new article is right on the page without anyone editing it.
// A firm is listed only on evidence: it has its own page about the topic (`practice`, found with scripts/study-topic.mjs and read by hand), or an article about it that LawDB reads from its blog.
// A new topic: study it, write data/topics/<id>.json, add it to TOPICS here, its address to RESERVED (firm-handle.js), to run_worker_first (wrangler.jsonc) and to sitemap.xml.
import TRUCK from '../../data/topics/truck-accidents.json' with { type: 'json' };
import CAR from '../../data/topics/car-accidents.json' with { type: 'json' };
import SLIP from '../../data/topics/slip-and-fall.json' with { type: 'json' };
import IMPAIRED from '../../data/topics/impaired-driving.json' with { type: 'json' };
import DIVORCE from '../../data/topics/divorce.json' with { type: 'json' };
import DISMISSAL from '../../data/topics/wrongful-dismissal.json' with { type: 'json' };
import REFUSALS from '../../data/topics/immigration-refusals.json' with { type: 'json' };
import { isPlaceholderTitle } from './stories.js';
import { isFirst } from './partners.js';

export const TOPICS = [CAR, TRUCK, SLIP, IMPAIRED, DIVORCE, DISMISSAL, REFUSALS];
const BY_PATH = new Map(TOPICS.map((t) => [t.path, t]));
export const topicAt = (path) => BY_PATH.get(path) || null;

// is this article about the topic? (its title says so, and it is not one of the kinds the topic leaves out: news items, adverts)
export function aboutTopic(topic, title) {
  const t = String(title || '');
  const { match, skip, skipPosts } = topic.study;
  return !isPlaceholderTitle(t) && new RegExp(match, 'i').test(t) && !(skip && new RegExp(skip, 'i').test(t)) && !(skipPosts && new RegExp(skipPosts, 'i').test(t));
}

// Everything the page needs from the database: { firms, reads }.
export async function topicData(env, topic) {
  const like = topic.study.like; // a first, wide sieve in SQL; aboutTopic decides
  const picks = topic.reads.picks.map((p) => p.url);
  const { results: rows } = await env.DB.prepare(
    `SELECT p.id, p.firm_slug AS firmSlug, p.title, p.url, p.published_at AS publishedAt, p.image_url AS image, f.name AS firmName, f.handle AS handle, f.city AS city, f.province AS province, f.featured AS featured,
            EXISTS (SELECT 1 FROM json_each(f.data, '$.caseTypes') c WHERE c.value = ?1) AS takes
     FROM firm_posts p JOIN firm_feeds ff ON ff.firm_slug = p.firm_slug AND ff.enabled = 1
     JOIN firms f ON f.slug = p.firm_slug AND f.status = 'live' AND (ff.page_only = 0 OR f.featured = 1)
     WHERE p.url IN (SELECT value FROM json_each(?2)) OR ${like.map((_, i) => `p.title LIKE ?${i + 3}`).join(' OR ')}
     ORDER BY p.url IN (SELECT value FROM json_each(?2)) DESC, p.published_at DESC, p.id DESC LIMIT 1500`).bind(topic.caseType, JSON.stringify(picks), ...like).all();
  const posts = rows.filter((r) => picks.includes(r.url) || aboutTopic(topic, r.title));
  const byUrl = new Map(); // offices of one firm share a blog: one card per article, under the record that was added first
  for (const r of posts) if (!byUrl.has(r.url) || r.id < byUrl.get(r.url).id) byUrl.set(r.url, r);
  const reads = topic.reads.picks.filter((p) => byUrl.has(p.url)).map((p) => ({ ...byUrl.get(p.url), note: p.note }));

  const named = topic.practice.map((p) => p.slug), left = new Set(Object.keys(topic.reviewedOut || {}));
  const wrote = [...new Set([...byUrl.values()].filter((r) => r.takes).map((r) => r.firmSlug))];
  const { results } = await env.DB.prepare(
    `SELECT slug, handle, name, city, province, featured, rating, review_count AS count, json_extract(data, '$.src') AS src, json_extract(data, '$.type') AS type, json_extract(data, '$.dark') AS dark,
            json_extract(data, '$.logoBg') AS logoBg, json_extract(data, '$.phone') AS phone
     FROM firms WHERE status = 'live' AND (slug IN (SELECT value FROM json_each(?1)) OR slug IN (SELECT new_slug FROM firm_redirects WHERE old_slug IN (SELECT value FROM json_each(?1))))`).bind(JSON.stringify([...named, ...wrote])).all();
  const firms = results.filter((f) => f.name && f.province && !left.has(f.slug)).map((f) => ({ ...f, featured: !!f.featured, dark: f.dark === 1 || f.dark === true, count: Number(f.count) || 0, rating: Number(f.rating) || 0 }));
  firms.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.featured && isFirst(b)) - Number(a.featured && isFirst(a)) || b.count - a.count || a.name.localeCompare(b.name));
  return { firms, reads };
}
