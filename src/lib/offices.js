// A firm's offices, in one list: the page's own address, the offices written in the profile (`offices`: [{ name, address, phone?, website?, lat?, lng?, approx? }])
// and the firm's other pages on LawDB (firm_locations). The profile page draws them as one card, a map with a pin per office over a list (src/render/firm-page.js), and every
// office has a page of its own that its pin and its row lead to: /<handle>/offices/<city>, or, for an office that is a listing itself, that listing's page.
// `lat`/`lng` are never typed or sent by the browser: they are looked up when the office is saved (placeOffices), or come from the listing that was merged into the profile.
import { geocode } from './geocode.js';
import { firmPath, slugify } from './firm-handle.js';

export const PROV_NAMES = { ON: 'Ontario', QC: 'Quebec', BC: 'British Columbia', AB: 'Alberta', MB: 'Manitoba', SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', PE: 'Prince Edward Island', YT: 'Yukon', NT: 'Northwest Territories', NU: 'Nunavut' };
const PROV_RE = new RegExp(`(?:,\\s*([^,]+?))?,\\s*(${Object.keys(PROV_NAMES).join('|')}|${Object.values(PROV_NAMES).join('|')}|Québec)(?![A-Za-z])`, 'g');

// the same address written with other punctuation, capitals or a trailing "Canada" is the same address
export const spotKey = (a) => String(a || '').toLowerCase().replace(/,?\s*canada\s*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const inCanada = (lat, lng) => typeof lat === 'number' && typeof lng === 'number' && lat >= 41 && lat <= 84 && lng >= -142 && lng <= -52;

// "151 Eglinton Ave W, Toronto, ON M4R 1A6" -> { city: 'Toronto', province: 'ON' }; an address in no province we know -> {}
export function placeOfAddress(address) {
  const m = [...String(address || '').matchAll(PROV_RE)].pop();
  if (!m) return {};
  const province = PROV_NAMES[m[2]] ? m[2] : m[2] === 'Québec' ? 'QC' : Object.keys(PROV_NAMES).find((k) => PROV_NAMES[k] === m[2]);
  return { city: (m[1] || '').trim(), province };
}

// Every office, this page's own first, each address once: [{ city, town, province, address, phone, website, key, href, here?, slug?, handle?, lat?, lng?, approx? }]. `city` is what the office
// is called (its city, or the name the firm gave it), `town` the city in its address, `key` its part of the address of its page and `href` that page. Fewer than two: [].
export function officeList(f, locations = []) {
  const all = [];
  const add = (o) => {
    const k = spotKey(o.address), same = k && all.find((x) => spotKey(x.address) === k);
    if (same) { if (o.slug && !same.here) { same.slug = o.slug; same.handle = o.handle; } return; }
    if (!o.here && !(typeof o.phone === 'string' && /^\+?[0-9 ()\-.]{7,30}$/.test(o.phone))) o.phone = ''; // a phone that is not a phone is not shown (the page shows the firm's)
    if (!o.here && !(typeof o.website === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(o.website))) o.website = '';
    if (!inCanada(o.lat, o.lng)) { delete o.lat; delete o.lng; delete o.approx; }
    all.push(o);
  };
  if (typeof f.address === 'string' && f.address.trim()) add({ here: true, city: f.city, town: f.city, province: f.province, address: f.address.trim(), phone: f.phone, website: f.website, lat: Number(f.lat), lng: Number(f.lng), ...(f.approxCoords ? { approx: true } : {}) });
  for (const o of (Array.isArray(f.offices) ? f.offices : []).filter((x) => x && typeof x.address === 'string' && x.address.trim()).slice(0, 8)) {
    const at = placeOfAddress(o.address), name = String(o.name || '').trim();
    // an office named after the firm itself says nothing about where it is: its city does
    const own = name && name.toLowerCase() !== String(f.name || '').trim().toLowerCase();
    add({ city: own ? name : at.city || 'Office', town: at.city || name, province: at.province, address: o.address.trim(), phone: o.phone, website: o.website, lat: o.lat, lng: o.lng, ...(o.approx ? { approx: true } : {}) });
  }
  for (const l of (Array.isArray(locations) ? locations : []).filter((x) => x && x.slug && x.slug !== f.slug).slice(0, 12)) {
    add({ city: l.city || l.name, town: l.city, province: l.province, address: typeof l.address === 'string' ? l.address.trim() : '', phone: l.phone, website: l.website, slug: l.slug, handle: l.handle, lat: l.lat, lng: l.lng, ...(l.approx ? { approx: true } : {}) });
  }
  if (all.length < 2) return [];
  const used = new Set();
  for (const o of all) {
    if (o.slug) { o.href = firmPath(o); continue; }
    const base = slugify(o.city).slice(0, 60) || 'office';
    let key = base; for (let i = 2; used.has(key); i++) key = `${base}-${i}`; // two offices in one city: calgary, calgary-2
    used.add(key); o.key = key; o.href = firmPath(f, `offices/${key}`);
  }
  return all;
}

// The office a page is about, from the last part of its address; null when the firm has no such office (the route answers 404).
export const officeAt = (f, locations, key) => officeList(f, locations).find((o) => o.key && o.key === key) || null;

// "Calgary" -> "Calgary office"; a name that already says what it is ("Downtown Branch") stays as it is
export const officeName = (o) => (/\b(office|branch|location|centre|center)\b/i.test(o.city) ? o.city : `${o.city} office`);

// "4 offices in 3 provinces", "2 offices in Ontario", "3 offices" when one of them is in no province we know
export function officesTitle(list) {
  const p = new Set(list.map((o) => o.province || ''));
  const n = `${list.length} offices`;
  if (p.has('') || [...p].some((k) => !PROV_NAMES[k])) return n;
  return p.size === 1 ? `${n} in ${PROV_NAMES[[...p][0]]}` : `${n} in ${p.size} provinces`;
}

// An edited list keeps the position of every office whose address did not change (the editor sends none).
export function keepPositions(next, before) {
  const old = new Map((Array.isArray(before) ? before : []).filter((o) => o && inCanada(o.lat, o.lng)).map((o) => [spotKey(o.address), o]));
  return next.map((o) => { const was = old.get(spotKey(o.address)); return was ? { ...o, lat: was.lat, lng: was.lng, ...(was.approx ? { approx: true } : {}) } : o; });
}

// Looks up the offices that have no position yet: the exact address, otherwise the middle of the town (`approx`). One at a time (the lookup service asks for that) and for a few
// seconds at most; an office that is not found is still listed, only without a pin.
export async function placeOffices(env, offices, { budgetMs = 6000 } = {}) {
  const until = Date.now() + budgetMs;
  for (const o of offices) {
    if (inCanada(o.lat, o.lng)) continue;
    const at = placeOfAddress(o.address);
    if (!at.province) continue;
    const city = at.city || o.name || '';
    const exact = Date.now() < until ? await geocode(env, { address: o.address, city, province: at.province }) : null;
    if (exact && inCanada(exact.lat, exact.lng)) { o.lat = exact.lat; o.lng = exact.lng; continue; }
    try {
      const near = city ? await env.DB.prepare("SELECT AVG(lat) AS lat, AVG(lng) AS lng, COUNT(*) AS n FROM firms WHERE status = 'live' AND city = ? COLLATE NOCASE AND province = ? AND lat IS NOT NULL AND lng IS NOT NULL").bind(city, at.province).first() : null;
      if (near && near.n > 0 && inCanada(near.lat, near.lng)) { o.lat = near.lat; o.lng = near.lng; o.approx = true; }
    } catch { /* no pin */ }
  }
  return offices;
}
