// Which listings are offices of ONE firm (the owner, 26 December 2026: "their multiple offices show up in the search results. It should just be that main firm, and that one lists all
// the offices"). Some firms have a listing per city, each with its own Google rating and its own place in that city's list. They stay separate listings, so the firm is still found in every
// city, but the search boxes draw them as one firm with its cities beside it, and each of their profiles lists all the offices.
//
// Two listings are the same firm when
//  - the admin or the owner linked them (firm_locations), or
//  - they share a website and one name begins with the other ("Spectrum Family Law" and "Spectrum Family Lawyers"; "Share Lawyers" and "Share Lawyers Calgary"), or
//  - they are in CONFIRMED: one firm with a website per city, checked on the firm's own websites.
// The same name is never enough, even with a similar web address: Khurana Law (Surrey, khuranalaw.ca) and Khurana Law Firm (Brampton, khuranalawyer.com) are two firms, and so are
// Advocate Law (Calgary) and Advocate Law Firm (Moose Jaw).
import { officeList } from './offices.js';
import { brandKey, hostKey } from './multi-location.js'; // the admin's merge tool: what a company's name and website are, once the legal form, the city and www are ignored

const CONFIRMED = [
  ['preszler-injury-lawyers', 'preszler-injury-lawyers-toronto', 'preszler-injury-lawyers-calgary', 'preszler-injury-lawyers-halifax'], // its four websites link to each other
  ['keyork-immigration-law-montreal', 'keyork-immigration-law-north-york'], // immigrating-to-canada.com: "Keyork Immigration Law ... based in Toronto and Montreal"
];

// words that say what kind of business it is, not which one
const KIND = new Set('law laws lawyer lawyers attorney attorneys avocat avocats avocate avocates firm office offices the me maitre cabinet'.split(' '));
export const coreName = (name, city) => brandKey(name, city).split(' ').filter((w) => w && !KIND.has(w));
const beginsWith = (long, short) => short.length > 0 && short.length <= long.length && short.every((w, i) => w === long[i]);

const named = (r) => (r.city && String(r.name).includes(r.city) ? 1 : 0); // "Share Lawyers" speaks for the firm before "Share Lawyers Calgary"
const sameFirm = (a, b) => a.host === b.host && (beginsWith(a.core, b.core) || beginsWith(b.core, a.core));

// rows: [{ slug, name, city, website, featured, count }], links: [{ main, location }]. Map: slug -> the slugs of its firm, main listing first; only for a firm with two listings or more.
// The main listing is the one the others are linked to; otherwise the Featured one, otherwise one whose name has no city in it, otherwise the one with the most Google reviews.
export function groupFirms(rows, links = []) {
  const at = new Map(rows.map((r) => [r.slug, r])), up = new Map();
  const root = (s) => { while (up.has(s)) s = up.get(s); return s; };
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y && at.has(a) && at.has(b)) up.set(x, y); };
  const byWord = new Map(); // names of one firm begin with the same word: only those are compared
  for (const r of rows) {
    const x = { slug: r.slug, core: coreName(r.name, r.city), host: hostKey(r.website) };
    if (!x.core.length || !x.host) continue;
    if (!byWord.has(x.core[0])) byWord.set(x.core[0], []);
    const others = byWord.get(x.core[0]);
    for (const o of others) if (sameFirm(x, o)) join(x.slug, o.slug);
    others.push(x);
  }
  for (const set of CONFIRMED) for (const s of set.slice(1)) join(s, set[0]);
  for (const l of links) join(l.location, l.main);
  const mains = new Set(links.map((l) => l.main)), sets = new Map(), out = new Map();
  for (const r of rows) { const k = root(r.slug); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); }
  for (const set of sets.values()) {
    if (set.length < 2) continue;
    set.sort((a, b) => (mains.has(b.slug) - mains.has(a.slug)) || (!!b.featured - !!a.featured) || (named(a) - named(b)) || ((b.count || 0) - (a.count || 0)) || (a.slug < b.slug ? -1 : 1));
    const slugs = set.map((r) => r.slug);
    for (const s of slugs) out.set(s, slugs);
  }
  return out;
}

export const linksOf = async (env) => (await env.DB.prepare('SELECT location_slug AS location, main_slug AS main FROM firm_locations').all()).results;

// What the search boxes need to draw one row per firm. firms: the firms' records (JSON). Map: slug -> { of: [{ c: city, p: province, a: address of the page, s?: slug of its own listing }] }
// for a firm with two offices or more (on its main listing), slug -> { om: slug of the main listing } for its other listings.
export function officesForSearch(firms, links = []) {
  const at = new Map(firms.map((f) => [f.slug, f])), out = new Map();
  const groups = groupFirms(firms, links);
  for (const f of firms) {
    const slugs = groups.get(f.slug);
    if (slugs && slugs[0] !== f.slug) continue; // its main listing speaks for it
    if (!slugs && !(Array.isArray(f.offices) && f.offices.length)) continue;
    const list = officeList(f, (slugs || []).slice(1).map((s) => at.get(s)));
    if (!list.length) continue;
    for (const s of (slugs || []).slice(1)) out.set(s, { om: f.slug });
    const count = {}; for (const o of list) { const k = `${o.city}|${o.province || ''}`; count[k] = (count[k] || 0) + 1; }
    out.set(f.slug, {
      of: list.map((o) => ({
        c: count[`${o.city}|${o.province || ''}`] > 1 && o.address ? `${o.city} (${o.address.split(',')[0]})` : o.city, // two offices in one town: the street says which
        p: o.province || '',
        a: o.here ? f.handle || f.slug : o.href.slice(1),
        ...(o.here ? { s: f.slug } : o.slug ? { s: o.slug } : {}),
      })),
    });
  }
  return out;
}

// The firm's other listings, from the whole list. It reads every live firm, so the answer is kept for five minutes (not when caching is off, as in the tests).
let kept = null;
export async function sisterSlugs(env, slug) {
  const keep = Number(env.PUBLIC_CACHE_TTL ?? 60) > 0;
  if (!keep || !kept || Date.now() - kept.at > 300000) {
    const rows = (await env.DB.prepare("SELECT slug, name, city, featured, review_count AS count, json_extract(data, '$.website') AS website FROM firms WHERE status = 'live'").all()).results;
    kept = { at: Date.now(), groups: groupFirms(rows, await linksOf(env)) };
  }
  return (kept.groups.get(slug) || []).filter((s) => s !== slug);
}
