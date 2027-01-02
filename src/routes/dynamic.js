// Public pages and data files that are rendered from the database at the edge.
//
// The static site ships firms_data.json, blog_data.json, firms_hours.json, and 64 pages (the city hubs and
// two province hubs) with the firm list baked into an inline <script>. /find-lawyers no longer has one: it fetches /firms_data.json on demand. Those
// static files are now only the FALLBACK: when the database answers, visitors get live data, so admin
// edits show up everywhere within the cache window. If the database fails for any reason, the static
// file is served unchanged, so these pages can never go down because of the database.
import { withHomeNews } from './home-news.js';
import { isFirst, firstFor } from '../lib/partners.js';
import { lawyersOf, lawyerHasPage, shortPhoto } from '../lib/lawyers.js';
import { lawyerDirectory } from '../lib/lawyer-address.js';
import { withFeaturedFirms } from './home-firms.js';
import { officesForSearch, linksOf } from '../lib/firm-groups.js';
import { searchIndexBody } from '../lib/search-index.js';
import { topicCounts } from '../lib/topics.js';

const cacheSeconds = (env) => {
  const n = Number(env.PUBLIC_CACHE_TTL ?? 60);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};

// What the browser needs to list and map a firm. These stay in the database (and on the firm's own page) but are not sent with the
// directory list: a Maps link nobody reads, a one-line blurb, the picture files of the firm's own page, the Directions link, which the
// page rebuilds from the address (see SHIM), and the social links, which only the firm's own page shows (about a sixth of the list).
export const DROPPED_FIELDS = ['mapsUrl', 'blurb', 'dirUrl', 'heroImage', 'bioImage', 'details', 'bookingUrl', 'social', 'comments', 'commentsOff', 'faqs', 'faqsOff', 'lawyers', 'lawyersOff', 'lawyersLocked', 'lawyersSolo', 'lawyerPhotos', 'offices'];
export const slimRow = (json, dir = null, offices = null) => {
  const o = typeof json === 'string' ? JSON.parse(json) : json;
  // The Featured lawyers of a Featured firm, and any lawyer on an individual plan (each has a page of their own) travel as `fl`, a name, the lawyer's slug (s) and the address of the page (a, /<a>) each: the map gives each one a pin of their own.
  const fl = Array.isArray(o.lawyers) && (o.featured ? o.lawyers.some((l) => l && l.featured === true) : o.lawyers.some((l) => l && l.featured === true && l.solo === true)) ? lawyersOf(o).filter(lawyerHasPage).slice(0, 12).map((l) => ({ n: l.name, s: l.slug, a: ((dir && dir.byFirm.get(o.slug)) || {})[l.slug] || l.slug })) : [];
  // Every lawyer that has a page of their own (a Featured lawyer at a Featured firm, a lawyer on an individual plan, a lawyer LawDB has verified), so the search box can find a lawyer by name: `lp`, a name (n), the address of the page (a, /<a>), the role (t) and the picture (p) each. A lawyer with no address in the directory is left out, so a suggestion never links to a page that is not there.
  const own = (dir && dir.byFirm.get(o.slug)) || {};
  const lp = Array.isArray(o.lawyers) && dir ? lawyersOf(o).filter((l) => lawyerHasPage(l) && own[l.slug]).slice(0, 40).map((l) => ({ n: l.name, a: own[l.slug], ...(l.title ? { t: String(l.title).slice(0, 60) } : {}), ...(l.photo ? { p: shortPhoto(l.photo) } : {}) })) : [];
  for (const k of DROPPED_FIELDS) delete o[k];
  if (fl.length) o.fl = fl;
  if (lp.length) o.lp = lp;
  if (offices) Object.assign(o, offices); // `of`, the firm's offices, or `om`, the listing that has them: one row per firm in the search boxes (src/lib/firm-groups.js)
  if (o.featured && isFirst(o)) o.first = true; // a Featured partner the owner puts first (src/lib/partners.js); the Featured lists in the pages sort on it
  if (o.featured && firstFor(o)) o.ff = firstFor(o); // a Featured firm that leads for one kind of case in some cities: { injury: ['Toronto', 'Aurora'] }
  return JSON.stringify(o);
};

// The firm list as JSON. With a province, only that province's firms (a city page lists one province; lawdb-map.js fetches the rest
// the first time someone uses the search box).
async function firmsBody(env, province = null) {
  const dir = await lawyerDirectory(env).catch((err) => { console.error('lawyer pages for the firm list failed', err); return null; });
  const st = env.DB.prepare("SELECT data FROM firms WHERE status = 'live'" + (province ? ' AND province = ?' : '') + ' ORDER BY rowid');
  const { results } = await (province ? st.bind(province) : st).all();
  if (province) return '[' + results.map((r) => slimRow(r.data, dir)).join(',') + ']'; // lawdb-map.js takes the offices from the whole list
  const firms = results.map((r) => JSON.parse(r.data));
  let offices = new Map();
  try { offices = officesForSearch(firms, await linksOf(env)); } catch (err) { console.error('offices for the firm list failed', err); } // the list never fails because of them
  return '[' + firms.map((f) => slimRow(f, dir, offices.get(f.slug))).join(',') + ']';
}

// A city page or province hub lists one province; anything else gets everything.
const SCOPES = { ontario: 'ON', quebec: 'QC', 'british-columbia': 'BC', alberta: 'AB', manitoba: 'MB' };
export const scopeOf = (pathname) => SCOPES[pathname.split('/')[1]] || null;

// Runs right after the list: the Directions link is rebuilt from the address.
const SHIM = "\nfirms.forEach(function(f){ if(!f.dirUrl) f.dirUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(f.address || f.name).replace(/%20/g, '+'); });";

async function blogBody(env) {
  const { results } = await env.DB.prepare('SELECT data FROM blog_posts ORDER BY sort_order').all();
  return '[' + results.map((r) => r.data).join(',') + ']';
}

async function hoursBody(env) {
  const { results } = await env.DB.prepare("SELECT slug, hours FROM firms WHERE hours IS NOT NULL AND status = 'live' ORDER BY rowid").all();
  return '{' + results.map((r) => JSON.stringify(r.slug) + ':' + r.hours).join(',') + '}';
}

// Safe to embed inside an HTML <script>: no "</script>" and no JS line-separator surprises.
const LS = new RegExp(String.fromCharCode(0x2028), 'g');
const PS = new RegExp(String.fromCharCode(0x2029), 'g');
const forScript = (json) => json.replace(/</g, '\\u003c').replace(LS, '\\u2028').replace(PS, '\\u2029');

const INLINE_FIRMS = /^const firms = \[.*\];$/gm;

// Totals typed into a static page (home page, For Law Firms, the Browse-by-city chips) are marked data-live="firms" | "cities" | "city:PROV|City" | "topic:<id>" (the firms on a case page).
// The numbers in the file are the fallback; when the database answers, the page shows today's count, so a firm that lists itself or a batch
// that is released never leaves a stale number behind.
async function liveStats(env) {
  const total = await env.DB.prepare("SELECT COUNT(*) AS firms, COUNT(DISTINCT province || '|' || city) AS cities, COUNT(DISTINCT province) AS provinces FROM firms WHERE status = 'live'").first();
  const { results } = await env.DB.prepare("SELECT province || '|' || city AS k, COUNT(*) AS n FROM firms WHERE status = 'live' GROUP BY 1").all();
  return { firms: total.firms, cities: total.cities, provinces: total.provinces, byCity: Object.fromEntries(results.map((r) => [r.k, r.n])), topics: await topicCounts(env) };
}
const withLiveStats = async (html, stats) => {
  const num = (n) => Number(n).toLocaleString('en-CA');
  return new HTMLRewriter().on('[data-live]', {
    element(el) {
      const k = el.getAttribute('data-live');
      const v = k === 'firms' ? stats.firms : k === 'cities' ? stats.cities : k === 'provinces' ? stats.provinces : k.startsWith('city:') ? stats.byCity[k.slice(5)] : k.startsWith('topic:') ? stats.topics[k.slice(6)] : undefined;
      if (v !== undefined) el.setInnerContent(num(v));
    },
  }).transform(new Response(html)).text();
};

const cacheKey = (request) => {
  const u = new URL(request.url);
  return new Request(u.origin + u.pathname, { method: 'GET' }); // one entry per path, ignoring query strings
};

const respond = (body, contentType, ttl) =>
  new Response(body, {
    headers: {
      'content-type': contentType,
      'cache-control': ttl > 0 ? `public, max-age=${ttl}` : 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-lawdb-source': 'database',
    },
  });

async function serveData({ request, env, ctx }, build) {
  const ttl = cacheSeconds(env);
  const key = cacheKey(request);
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }
  let body;
  try {
    body = await build();
  } catch (err) {
    console.error('database read failed, serving static file', new URL(request.url).pathname, err);
    return env.ASSETS.fetch(request);
  }
  const res = respond(body, 'application/json; charset=utf-8', ttl);
  if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

export const firmsJson = (c) => serveData(c, () => firmsBody(c.env));
// What the search box needs beyond the firm list, fetched once someone types (src/lib/search-index.js)
// (an /api route is given `exec` where a page is given `ctx`)
export const searchIndexJson = ({ request, env, exec }) => serveData({ request, env, ctx: { waitUntil: exec } }, () => searchIndexBody(env));
export const blogJson = (c) => serveData(c, () => blogBody(c.env));
export const hoursJson = (c) => serveData(c, () => hoursBody(c.env));

// Any HTML page that carries the inline firm list gets the database's list instead.
// Everything else (redirects, 404s, pages without the list) passes through untouched.
export async function page({ request, env, ctx }) {
  const ttl = cacheSeconds(env);
  const key = cacheKey(request);
  if (ttl > 0) {
    const hit = await caches.default.match(key);
    if (hit) return hit;
  }

  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 200 || !(asset.headers.get('content-type') || '').includes('text/html')) return asset;

  const html = await asset.text();
  const passthrough = () => new Response(html, { status: asset.status, headers: asset.headers });
  if (html.includes('data-live="')) {
    let live;
    try { live = await withLiveStats(html, await liveStats(env)); } catch (err) { console.error('live totals failed, serving static page', new URL(request.url).pathname, err); return passthrough(); }
    try { live = await withHomeNews(live, env); } catch (err) { console.error('home news failed', err); } // the home page's LawDB News feed (does nothing on other pages, and never fails the page)
    const beforeStrip = live;
    try { live = await withFeaturedFirms(live, env); } catch (err) { console.error('featured firms failed', err); } // the home page's Featured firms strip (does nothing on other pages, and never fails the page)
    const res = respond(live, 'text/html; charset=utf-8', ttl);
    if (live !== beforeStrip) res.headers.set('x-lawdb-home-strip', 'featured'); // says the Featured firms strip was filled in (header absent: no Featured firm, so the section stays hidden)
    if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  }
  if ((html.match(INLINE_FIRMS) || []).length !== 1) return passthrough(); // not a page we know how to refresh

  let out;
  try {
    const scope = scopeOf(new URL(request.url).pathname);
    const json = forScript(await firmsBody(env, scope));
    // function replacer: "$" in data must not be interpreted
    out = html.replace(INLINE_FIRMS, () => `const firms = ${json};${SHIM}${scope ? `\nvar LAWDB_SCOPE = ${JSON.stringify(scope)};` : ''}`);
  } catch (err) {
    console.error('database read failed, serving static page', new URL(request.url).pathname, err);
    return passthrough();
  }
  const res = respond(out, 'text/html; charset=utf-8', ttl);
  if (ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
