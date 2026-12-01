// One company, one profile: find the companies that have a listing for each city, so they can be folded into one profile with their other locations inside it
// (the owner's rule, 30 November 2026; the merge itself is mergeFirms with `asOffice`, src/lib/firm-merge.js).
//
// What counts as the same company (never the same city: two listings in one city are duplicates, which the ordinary merge deals with):
//   SURE   the same website AND the same name once the legal form, a "(Montreal)" tag and a trailing city are ignored ("Stikeman Elliott LLP" and
//          "Stikeman Elliott (Montreal)"; "SorbaraLaw" and "SorbaraLaw (Markham)"; one name inside the other, "Robb MacDonald" and "Robb MacDonald, Criminal Lawyer");
//   CHECK  exactly the same name but a different website (or none). Plenty of small firms share a name by chance ("Anderson Law"), so these are shown to a person
//          and are never merged in bulk.
// Which listing is kept: the one with an approved owner, then a Featured one, then one whose name is not tagged with a city, then the most Google reviews.
//
// THE RULE (the owner, 1 December 2026): only a firm that pays for Featured may have more than one listing (a page for every office, one plan for all of them, src/lib/locations.js).
// Everyone else has ONE profile with its other offices inside it. So a company in which any listing is Featured, or is linked as an office page, is never merged here (it is shown
// on its own list, "paying"), and a new listing or a claim for another location of a company that is not Featured is refused (companyOf).
import { HttpError } from './http.js';
import { mergeFirms } from './firm-merge.js';
import { audit } from './audit.js';

const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PROVINCE_CODES = new Set(['ab', 'bc', 'mb', 'nb', 'nl', 'ns', 'nt', 'nu', 'on', 'pe', 'qc', 'sk', 'yt']);
// words that say what kind of company it is, not which one
const FORM = new Set(['llp', 'lp', 'llc', 'pc', 'inc', 'incorporated', 'ltd', 'limited', 'ltee', 'corp', 'corporation', 'professional', 'canada', 'canadian', 'senc', 'srl', 'cie', 'co', 'company']);

// The name as a company would be recognised: no accents, no "(Montreal)", no legal form, no province tag or the firm's own city on the end.
export function brandKey(name, city = '') {
  let s = strip(name).replace(/\([^)]*\)/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  let words = s.split(' ').filter((w) => w && !FORM.has(w));
  const c = strip(city).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (c.length && words.length > c.length && words.slice(-c.length).join(' ') === c.join(' ')) words = words.slice(0, -c.length);
  while (words.length > 1 && PROVINCE_CODES.has(words[words.length - 1])) words.pop();
  return words.join(' ');
}

// the same name, only differences of case, accents, spacing and punctuation
export const nameKey = (name) => strip(name).replace(/[^a-z0-9]+/g, ' ').trim();

export function hostKey(website) {
  let w = String(website || '').trim();
  if (!w) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(w)) w = `https://${w}`;
  try { return new URL(w).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

const placeKey = (f) => `${strip(f.city)}|${strip(f.province)}`;
const cityTagged = (name) => /\([^)]*\)/.test(String(name || ''));

// Which listing to keep, best first.
export function rank(a, b) {
  return (b.owners > 0) - (a.owners > 0) || (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (cityTagged(a.name) ? 1 : 0) - (cityTagged(b.name) ? 1 : 0)
    || (b.reviews || 0) - (a.reviews || 0) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

const prep = (f) => ({ ...f, host: hostKey(f.website), brand: brandKey(f.name, f.city), exact: nameKey(f.name) });
const sameBrand = (a, b) => !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));
// Two listings are surely the same company: the same website, a matching name, and not the same place.
const surely = (a, b) => !!a.host && a.host === b.host && placeKey(a) !== placeKey(b) && sameBrand(a.brand, b.brand);

// firms: [{ slug, name, city, province, website, reviews, featured, owners, linked }] (live listings). Returns { sure, check, paying }: groups of
// { main, others: [firm], reason }, `main` the listing to keep. `paying` holds the groups in which a listing is Featured or linked as an office page: those may have several listings
// and are only listed, never merged.
export function findGroups(firms) {
  const list = firms.map(prep);
  const parent = list.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (i, j) => { parent[find(i)] = find(j); };

  // SURE: the same website and the same brand, in different places
  const byHost = new Map();
  list.forEach((f, i) => { if (f.host) { if (!byHost.has(f.host)) byHost.set(f.host, []); byHost.get(f.host).push(i); } });
  for (const ids of byHost.values()) for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
    if (surely(list[ids[x]], list[ids[y]])) join(ids[x], ids[y]);
  }
  const make = (ids, reason) => {
    const members = ids.map((i) => list[i]).sort(rank);
    return { main: members[0], others: members.slice(1), reason };
  };
  const groups = new Map();
  list.forEach((_, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  const sure = [], inSure = new Set();
  for (const ids of groups.values()) {
    // a group that is only one place twice would be a duplicate, not several locations
    if (ids.length > 1 && new Set(ids.map((i) => placeKey(list[i]))).size > 1) { sure.push(make(ids, 'the same website and name')); ids.forEach((i) => inSure.add(i)); }
  }

  // CHECK: exactly the same name in different places, not already settled above
  const byName = new Map();
  list.forEach((f, i) => { if (!inSure.has(i) && f.exact) { if (!byName.has(f.exact)) byName.set(f.exact, []); byName.get(f.exact).push(i); } });
  const check = [];
  for (const ids of byName.values()) if (ids.length > 1 && new Set(ids.map((i) => placeKey(list[i]))).size > 1) check.push(make(ids, 'the same name, but not the same website'));

  const order = (g1, g2) => (g1.main.name < g2.main.name ? -1 : g1.main.name > g2.main.name ? 1 : 0);
  // a company that pays (any listing Featured, or tied to others as an office page) keeps its several listings
  const pays = (grp) => [grp.main, ...grp.others].some((m) => m.featured || m.linked);
  return { sure: sure.filter((x) => !pays(x)).sort(order), check: check.filter((x) => !pays(x)).sort(order), paying: [...sure, ...check].filter(pays).sort(order) };
}

// The company a NEW listing, or the one being claimed, belongs to: the live listings that are surely the same company (same website and name, another place). `paying` is true when any
// of them is Featured or an office page, because a paying company may have a listing for each office. candidate: { name, website, city, province, slug? }; firms as for findGroups.
export function companyOf(firms, candidate) {
  const me = prep(candidate);
  const listings = firms.map(prep).filter((f) => f.slug !== candidate.slug && surely(me, f));
  return { listings: listings.map(slim), paying: listings.some((f) => f.featured || f.linked) || !!candidate.featured || !!candidate.linked };
}

const slim = (f) => ({ slug: f.slug, name: f.name, city: f.city, province: f.province, website: f.website || '', reviews: f.reviews || 0, owners: f.owners || 0, featured: !!f.featured, linked: !!f.linked });

export async function liveFirms(env) {
  const { results } = await env.DB.prepare(
    `SELECT f.slug, f.name, f.city, f.province, json_extract(f.data, '$.website') AS website, f.review_count AS reviews, f.featured,
            (SELECT COUNT(*) FROM firm_members m WHERE m.firm_slug = f.slug AND m.status = 'approved') AS owners,
            (f.slug IN (SELECT main_slug FROM firm_locations) OR f.slug IN (SELECT location_slug FROM firm_locations)) AS linked
     FROM firms f WHERE f.status = 'live'`
  ).all();
  return results;
}

// For the claim and new-listing checks: the surely-same-company listings of this candidate, and whether that company pays.
export async function companyListings(env, candidate) {
  return companyOf(await liveFirms(env), candidate);
}

export async function listMultiLocation(env) {
  const g = findGroups(await liveFirms(env));
  const out = (grp) => ({ main: slim(grp.main), others: grp.others.map(slim), reason: grp.reason });
  return { sure: g.sure.map(out), check: g.check.map(out), paying: g.paying.map(out) };
}

// Merges every other listing of the group that the given profile belongs to into that profile. The group is worked out here (never taken from the browser), and the
// profile must be the one that would be kept, so a stale screen cannot merge the wrong way round. Returns { merged, failed, owners, main }.
export async function mergeGroupOf(env, admin, mainSlug, { include = ['sure', 'check'] } = {}) {
  const g = findGroups(await liveFirms(env));
  if (g.paying.some((x) => x.main.slug === mainSlug)) throw new HttpError(409, 'This company pays for Featured, so it may have a listing for each office. Leave them, or link them as office pages so one plan covers all.');
  const grp = include.flatMap((k) => g[k]).find((x) => x.main.slug === mainSlug);
  if (!grp) throw new HttpError(409, 'That group has changed since the list was loaded. Reload the list and try again.');
  return mergeListings(env, admin, grp);
}

// "Cain Lamarre (Chicoutimi)" kept as the one profile of a firm with several offices should not keep one office's city in its name. The name without the tag, only when
// the tag is a city this group has an office in; null otherwise.
const TAG = /\s*\(([^)]*)\)\s*$/;
export function untagged(name, cities) {
  const m = TAG.exec(String(name || ''));
  if (!m) return null;
  const clean = (v) => strip(v).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!cities.some((c) => clean(c) === clean(m[1]))) return null;
  const out = String(name).replace(TAG, '').trim();
  return out.length >= 2 ? out : null;
}

export async function mergeListings(env, admin, grp) {
  const merged = [], failed = [], owners = new Set();
  for (const o of grp.others) {
    try {
      const r = await mergeFirms(env, admin, o.slug, grp.main.slug, { asOffice: true });
      merged.push({ slug: o.slug, city: o.city, province: o.province, office: r.office, pictures: r.pictures });
      for (const e of r.owners) owners.add(e);
    } catch (err) {
      failed.push({ slug: o.slug, city: o.city, error: err instanceof HttpError ? err.message : 'Something went wrong' });
      if (!(err instanceof HttpError)) console.error('multi-location merge failed', o.slug, err);
    }
  }
  let name = grp.main.name;
  if (merged.length) {
    const clean = untagged(name, [grp.main.city, ...merged.map((m) => m.city)]);
    if (clean) {
      try {
        await env.DB.prepare("UPDATE firms SET name = ?1, data = json_set(data, '$.name', ?1), updated_at = datetime('now') WHERE slug = ?2").bind(clean, grp.main.slug).run();
        await audit(env, admin, 'firm.rename_tag', 'firm', grp.main.slug, { from: name, to: clean });
        name = clean;
      } catch (err) { console.error('multi-location: name not tidied', grp.main.slug, err); }
    }
  }
  return { main: { slug: grp.main.slug, name }, merged, failed, owners: [...owners] };
}

// Every SURE group, one after another. Returns a result per group.
export async function mergeAllSure(env, admin) {
  const g = findGroups(await liveFirms(env));
  const results = [];
  for (const grp of g.sure) results.push(await mergeListings(env, admin, grp));
  return results;
}
