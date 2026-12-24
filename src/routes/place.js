// What a location page shows under its map (24 December 2026; the owner sent recordings of MSPdatabase's California page: "our location pages need to look like this, we can
// scroll the news of the law firms related to the search ... our map like MSPdatabase"): the firms to swipe through, news from the area's own firms, and the firm rows.
//   GET /api/place?province=ON&city=toronto&type=injury          the numbers, 12 cards, 20 rows and the first news
//   GET /api/place?...&news=10                                   the next stories only
//   GET /api/place-pins?province=ON&city=toronto&type=injury     the pins of the page's small map
//   GET /api/firm-news?firms=a-law,b-law&province=ON&type=family    news from the firms a search on the Find page listed (up to 40), or with nothing given, from all of Canada
// city is a name or the word in the page's address ("st-catharines"). type is a practice area, or nothing. The pages are drawn by city-pages.js and place-map.js.
import { json, HttpError } from '../lib/http.js';
import { firmPath } from '../lib/firm-handle.js';
import { storyPath, slugify } from '../lib/stories.js';
import { loadCandidates, placePosts, isPracticeType } from '../lib/home-feed.js';
import { isFirst, firstFor } from '../lib/partners.js';
import { PRACTICE, PROVINCE_PATH } from '../lib/practice.js';
import { PROVINCES } from '../render/firm-page.js';

export const NEWS = 10, CARDS = 12, ROWS = 20, MIN_NEWS = 3, LISTED = 40;
const TTL = 600;

const abs = (p) => { const s = String(p || ''); return !s ? '' : /^https?:\/\//.test(s) || s.startsWith('/') ? s : '/' + s; };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// A description as plain words: one line, no @lawyer tags ("@tim-boland" is "Tim Boland").
export const plain = (s) => String(s || '').replace(/@([a-z]+(?:-[a-z]+)+)/g, (_, n) => n.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')).replace(/\s+/g, ' ').trim();
// The rating is on the row already, so the sentence that repeats it is left out.
const short = (s, n) => { const t = plain(s).replace(/\s*Rated [\d.]+ from [\d,]+ Google reviews?\./, ''); return t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n)).replace(/[\s,;:.]+$/, '') + '…'; };

// "Family Law / Divorce" -> "family", "Business / Corporate" -> "business": the word that goes before "law firms"
export const whatOf = (type) => PRACTICE[type][1].split(' / ')[0].replace(/ Law$/, '').toLowerCase();

async function placeOf(env, params) {
  const province = String(params.get('province') || '').toUpperCase();
  if (!PROVINCE_PATH[province]) throw new HttpError(404, 'No such province');
  const type = isPracticeType(params.get('type') || '') ? params.get('type') : '';
  const want = slugify(String(params.get('city') || '').slice(0, 80));
  if (!params.get('city')) return { province, city: '', type };
  const { results } = await env.DB.prepare("SELECT DISTINCT city FROM firms WHERE status = 'live' AND province = ?").bind(province).all();
  const hit = results.find((r) => slugify(r.city) === want);
  if (!hit) throw new HttpError(404, 'No such city');
  return { province, city: hit.city, type };
}

// The same order as the page's own list (scripts/refresh-hub-counts.mjs): the owner's partners, then Featured firms (always labelled), then by Google rating and number of reviews.
export async function placeFirms(env, { province, city, type }) {
  const where = ["status = 'live'", 'province = ?'], args = [province];
  if (city) { where.push('city = ?'); args.push(city); }
  if (type) { where.push("EXISTS (SELECT 1 FROM json_each(firms.data, '$.caseTypes') WHERE value = ?)"); args.push(type); }
  const w = where.join(' AND ');
  const [stats, list] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n, AVG(CASE WHEN rating > 0 AND review_count > 0 THEN rating END) AS avg, SUM(CASE WHEN rating > 0 THEN review_count ELSE 0 END) AS reviews, SUM(rating >= 4.5 AND review_count > 0) AS top FROM firms WHERE ${w}`).bind(...args).first(),
    env.DB.prepare(`SELECT slug, handle, name, city, rating, review_count AS count, featured, about, data FROM firms WHERE ${w} ORDER BY featured DESC, rating DESC, review_count DESC, name LIMIT 60`).bind(...args).all(),
  ]);
  const leads = (f) => f.featured && (isFirst(f) || (!!type && !!city && ((firstFor(f) || {})[type] || []).includes(city)));
  const firms = list.results.map((r) => {
    let d = {}; try { d = JSON.parse(r.data || '{}'); } catch { /* the columns are enough for a row */ }
    const f = { slug: r.slug, handle: r.handle || d.handle || '', name: r.name, city: r.city, featured: !!r.featured };
    return { ...f, first: !!leads(f), href: firmPath(f), rating: r.count > 0 ? Number(r.rating) || 0 : 0, count: Number(r.count) || 0, tag: (d.tags || [])[0] || '',
      logo: d.type === 'logo' ? abs(d.src) : '', cover: abs(d.heroImage), site: /^https?:\/\//.test(d.website || '') ? d.website : '', host: hostOf(d.website), text: r.about ? short(r.about, 230) : '' };
  });
  firms.sort((a, b) => (b.first ? 1 : 0) - (a.first ? 1 : 0)); // stable: everyone else keeps the order above
  return { stats: { firms: stats.n, avg: stats.avg ? Number(stats.avg).toFixed(1) : '', reviews: stats.reviews || 0, top: stats.top || 0 }, firms };
}

// The news, and the words over it: the first of the places that has at least MIN_NEWS stories. A try is { firms: [...] }, { province, city, type } or {} (all of Canada).
async function newsOf(env, tries, offset) {
  let posts = [], used = {};
  for (const t of tries) { used = t; posts = placePosts(await loadCandidates(env, t), { type: t.type }); if (posts.length >= MIN_NEWS) break; }
  if (posts.length < MIN_NEWS) return { items: [], next: null };
  const items = posts.slice(offset, offset + NEWS).map((p) => ({ id: p.id, title: p.title, href: storyPath(p.firmSlug, p.id, p.title), image: p.image, at: String(p.publishedAt).replace(' ', 'T').replace(/Z?$/, 'Z'),
    firm: p.firmName, firmHref: firmPath({ slug: p.firmSlug, handle: p.handle }), place: [p.city, PROVINCES[p.province] || p.province].filter(Boolean).join(', '), logo: p.logoType === 'logo' ? abs(p.logo) : '' }));
  const words = used.firms ? ['News from ', 'the firms listed'] : [used.type ? `News from ${whatOf(used.type)} firms in ` : 'Law firm news in ', used.city || PROVINCES[used.province] || 'Canada'];
  return { lead: words[0], where: words[1], items, next: offset + items.length < posts.length ? offset + items.length : null };
}

// A small town whose firms have written little gets its province's news, and the heading says so.
export const placeNews = (env, place, offset = 0) => newsOf(env, [place, place.city && { ...place, city: '' }, place.type && { ...place, city: '', type: '' }].filter(Boolean), offset);

async function edge(request, exec, env, build) {
  const ttl = Number(env.PUBLIC_CACHE_TTL ?? 60) === 0 ? 0 : TTL; // 0 is the local and test setting: nothing is kept
  const url = new URL(request.url); url.searchParams.sort();
  const key = new Request(url.toString(), { method: 'GET' });
  if (ttl > 0) { const hit = await caches.default.match(key); if (hit) return hit; }
  const res = json(await build(url.searchParams), 200, { 'cache-control': ttl > 0 ? `public, max-age=${ttl}, s-maxage=${ttl}` : 'no-cache' });
  if (ttl > 0) exec(caches.default.put(key, res.clone()));
  return res;
}

export const placeApi = ({ request, env, exec }) => edge(request, exec, env, async (q) => {
  const place = await placeOf(env, q), offset = Math.min(500, Math.max(0, Number.parseInt(q.get('news') || '0', 10) || 0));
  if (offset) return { news: await placeNews(env, place, offset) };
  const [{ stats, firms }, news] = await Promise.all([placeFirms(env, place), placeNews(env, place)]);
  // the swipe row is pictures, so firms with a logo and a cover come first; the rows keep the list's own order
  const pics = (f) => (f.first ? 4 : 0) + (f.featured ? 3 : 0) + (f.logo && f.cover ? 2 : f.logo ? 1 : 0);
  const cards = [...firms].sort((a, b) => pics(b) - pics(a)).slice(0, CARDS).map(({ text, site, host, ...f }) => f);
  return { name: place.city || PROVINCES[place.province], province: PROVINCES[place.province], what: place.type ? whatOf(place.type) : '', stats, cards, rows: firms.slice(0, ROWS), news };
});

export const placePinsApi = ({ request, env, exec }) => edge(request, exec, env, async (q) => {
  const { province, city, type } = await placeOf(env, q), args = [province, city, type].filter(Boolean);
  const { results } = await env.DB.prepare(`SELECT slug, handle, name, city, rating, review_count AS count, featured, COALESCE(lat, json_extract(data, '$.lat')) AS lat, COALESCE(lng, json_extract(data, '$.lng')) AS lng FROM firms
     WHERE status = 'live' AND province = ?${city ? ' AND city = ?' : ''}${type ? " AND EXISTS (SELECT 1 FROM json_each(firms.data, '$.caseTypes') WHERE value = ?)" : ''} ORDER BY featured DESC, rating DESC, review_count DESC LIMIT 3000`).bind(...args).all();
  return results.filter((r) => Number(r.lat) && Number(r.lng)).map((r) => [Number(r.lng), Number(r.lat), r.name, firmPath(r), r.count > 0 ? Number(r.rating) || 0 : 0, r.count || 0, r.featured ? 1 : 0, r.city]);
});

export const firmNewsApi = ({ request, env, exec }) => edge(request, exec, env, async (q) => {
  const firms = [...new Set(String(q.get('firms') || '').split(',').filter((s) => /^[\w-]{1,120}$/.test(s)))].slice(0, LISTED);
  const province = PROVINCE_PATH[String(q.get('province') || '').toUpperCase()] ? q.get('province').toUpperCase() : '', type = isPracticeType(q.get('type') || '') ? q.get('type') : '';
  const offset = Math.min(500, Math.max(0, Number.parseInt(q.get('news') || '0', 10) || 0));
  return { news: await newsOf(env, [firms.length && { firms }, province && type && { province, type }, province && { province }, {}].filter(Boolean), offset) };
});
