// The "Featured law firms" strip on the home page: every live Featured firm, in a different order each time the page is opened.
//
// The owner's decision (10 December 2026): this strip used to be twelve top-rated firms picked each day; it now holds only Featured firms, shuffled.
// How it stays random on a page the site keeps in its cache:
//   - the Worker puts a card for every Featured firm (at most MAX_CARDS, drawn at random if there are more) between the <!--featured-firms--> markers, in a random order;
//   - a few lines in index.html, right after the section, shuffle the cards again in the visitor's browser each time the page opens and keep SHOWN of them, so two visits
//     differ even when both got the same cached page. Without scripts the order is whatever the cache holds, and every Featured firm is still on the page for search engines.
// The static index.html has the section hidden and empty: with no Featured firm, or if the database cannot answer, the strip is simply not there (it never shows firms that are not Featured).
import { homeFirmCard } from '../render/home-cards.js';

export const SHOWN = 12, MAX_CARDS = 36;
const TTL = 5 * 60 * 1000; // a newly Featured firm is on the strip within five minutes of the page cache refreshing

let memo = null; // { at, firms } kept by each server, so the database is asked once in a while, not once a visit
export const resetFeaturedMemo = () => { memo = null; };

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// The live Featured firms, as card data.
export async function featuredFirms(env, now = Date.now()) {
  if (memo && now - memo.at < TTL) return memo.firms;
  const { results } = await env.DB.prepare("SELECT slug, handle, name, city, province, rating, review_count AS count, data FROM firms WHERE status = 'live' AND featured = 1 ORDER BY name LIMIT 100").all();
  const firms = [];
  for (const r of results) {
    let d = {}; try { d = JSON.parse(r.data || '{}'); } catch { /* a record with unreadable details still gets a card from its columns */ }
    if (!r.name) continue;
    firms.push({ slug: r.slug, handle: r.handle || d.handle, name: r.name, city: r.city, province: r.province, rating: r.rating, count: r.count, tags: d.tags, phone: d.phone, src: d.type === 'logo' ? d.src : '', heroImage: d.heroImage });
  }
  memo = { at: now, firms };
  return firms;
}

// Fills the strip and un-hides the section. Does nothing (the section stays hidden) when there is no Featured firm or no markers; a database error is the caller's to catch.
export async function withFeaturedFirms(html, env) {
  if (!html.includes('<!--featured-firms-->')) return html;
  const firms = await featuredFirms(env);
  if (!firms.length) return html;
  const cards = shuffle(firms).slice(0, MAX_CARDS).map(homeFirmCard).join('');
  return html
    .replace(/<!--featured-firms-->[\s\S]*<!--\/featured-firms-->/, () => '<!--featured-firms-->' + cards + '<!--/featured-firms-->')
    .replace('<section class="top-c" id="firms" hidden', '<section class="top-c" id="firms"');
}
