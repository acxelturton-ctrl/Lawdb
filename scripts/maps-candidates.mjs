// Turns saved Nimble `google_maps_search` results into candidate firms for a new batch (the way batch 14 was made, see docs/ARCHITECTURE.md).
//   node scripts/maps-candidates.mjs --out=data/reserve/candidates-batch-15.json <result file> [<result file> ...]
// A result file is what the Nimble tool saves when a search is large: { data: { results: [{ entities: { SearchResult: [...] } }] }, url }.
// A candidate is: open, a phone number, a website, a law-firm category or a law word in the name (notaries, immigration and visa consultants, paralegals, legal-aid and community legal
// clinics, insolvency trustees, process servers, mediators, courthouses and lawyer-matching services are out), rated 4.4 or better from at least 10 Google reviews, not the same phone
// number as a firm already listed or held back, and not the same website as a firm already listed in the same city. Everything else is left out; the pictures come later
// (scripts/enrich-firm-batch.mjs for the logo, scripts/find-firm-photos.mjs and scripts/find-firm-covers.mjs for the cover) and a firm is listed only with both.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const out = (args.find((a) => a.startsWith('--out=')) || '').slice(6);
const files = args.filter((a) => !a.startsWith('--'));
if (!out || !files.length) { console.error('usage: node scripts/maps-candidates.mjs --out=<file> <result file> ...'); process.exit(1); }

const PROVINCES = { AB: 'ab', BC: 'bc', MB: 'mb' };
const digits = (p) => String(p || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// what is already listed or was looked at before
const owner = existsSync('data/owner-firms.json') ? JSON.parse(readFileSync('data/owner-firms.json', 'utf8')) : [];   // firms an owner listed through the admin
const known = [...JSON.parse(readFileSync('firms_data.json', 'utf8')), ...owner, ...readdirSync('data').filter((f) => /^firms-batch-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(`data/${f}`, 'utf8')))];
const heldBack = existsSync('data/reserve/firms-batch-14-held-back.json') ? JSON.parse(readFileSync('data/reserve/firms-batch-14-held-back.json', 'utf8')) : [];
const earlier = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : [];
const phones = new Set([...known, ...heldBack, ...earlier].map((f) => digits(f.phone)).filter(Boolean));
const siteByCity = new Set([...known, ...heldBack, ...earlier].map((f) => `${hostOf(f.website)}|${f.city}|${f.province}`));
const slugs = new Set(known.map((f) => f.slug));

const OUT_NAME = /notar|immigration consult|immigration services|rcic|cric|ccic|consulting|consultants|visa|paralegal|legal aid|community legal|insolvency|trustee|bankrupt|process serv|mediat|courthouse|crown prosecut|law society|matching service|referral|eviction|collection|debt|credit counsel|\bcpa\b|accounting|real estate agent|realty|mortgage|title insurance/i;
const OUT_CAT = /notary|process server|bankruptcy service|government|association|real estate agen|insurance agen|accountant|consultant|mediation service$|paralegal|legal aid|immigration.*naturalization service|visa/i;
const LAWISH_CAT = /law firm|attorney|lawyer|legal services|solicitor|barrister/i;
const LAWISH_NAME = /\blaw\b|\blegal\b|lawyer|llp|barrister|solicitor|\bq\.?c\.?\b|law corporation|avocat|notaire/i;

const found = [], dropped = {};
const drop = (why) => { dropped[why] = (dropped[why] || 0) + 1; };
for (const f of files) {
  const d = JSON.parse(readFileSync(f, 'utf8'));
  const rows = d.data?.results?.[0]?.entities?.SearchResult || [];
  for (const r of rows) {
    const cats = r.business_category || [];
    const rating = parseFloat(String(r.rating || '').replace(/[^0-9.]/g, '')), count = parseInt(r.number_of_reviews || '0', 10);
    const province = ((r.address || '').match(/\b(AB|BC|MB)\b/) || [])[1];
    const phone = digits(r.phone_number), site = r.place_information?.website_url;
    if (!province || !PROVINCES[province]) { drop('not Alberta, British Columbia or Manitoba'); continue; }
    if (r.business_status && r.business_status !== 'OPERATIONAL') { drop('not open'); continue; }
    if (!(rating >= 4.4 && count >= 10)) { drop('under 4.4 or under 10 reviews'); continue; }
    if (phone.length !== 10) { drop('no phone number'); continue; }
    if (!site) { drop('no website'); continue; }
    if (OUT_NAME.test(r.title || '') || (cats.length && cats.every((c) => OUT_CAT.test(c)))) { drop('not a law firm (notary, consultant, paralegal, clinic, trustee, agent ...)'); continue; }
    if (!(cats.some((c) => LAWISH_CAT.test(c)) || LAWISH_NAME.test(r.title || ''))) { drop('no law category or name'); continue; }
    if (phones.has(phone)) { drop('same phone number as a firm already listed or held back'); continue; }
    const city = r.city || ((r.address || '').split(',').slice(-3, -2)[0] || '').trim();
    if (!city) { drop('no city'); continue; }
    const host = hostOf(site);
    if (siteByCity.has(`${host}|${city}|${province}`)) { drop('same website as a firm already listed in the same city'); continue; }
    const name = String(r.title).replace(/\s+/g, ' ').trim();
    let slug = `${slugify(name)}-${slugify(city)}`, n = 2;
    while (slugs.has(slug)) slug = `${slugify(name)}-${slugify(city)}-${n++}`;
    slugs.add(slug); phones.add(phone); siteByCity.add(`${host}|${city}|${province}`);
    const origin = (() => { try { return new URL(site).origin; } catch { return site; } })();
    found.push({
      name, city, province, address: (r.address || '').replace(/, Canada$/, ''), phone: `+1${phone}`, rating, count, slug, website: origin.replace(/^http:\/\//, 'https://'),
      lat: Number(r.latitude), lng: Number(r.longitude), categories: cats.slice(0, 6), mapsUrl: r.place_url || '',
    });
  }
}
const all = [...earlier, ...found];
writeFileSync(out, JSON.stringify(all, null, 1) + '\n');
console.log(`${found.length} new candidates (${all.length} in ${out})`);
console.log('left out:', JSON.stringify(dropped, null, 1));
const byCity = {};
for (const f of all) byCity[`${f.city}, ${f.province}`] = (byCity[`${f.city}, ${f.province}`] || 0) + 1;
console.log(Object.entries(byCity).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c}: ${n}`).join('\n'));
