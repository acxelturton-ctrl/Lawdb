// The address lookup for new listings (src/lib/geocode.js) and the exact map positions given to the firms that had only an approximate one (migrations/0052_exact_map_pins.sql):
//   node --no-warnings scripts/test-geocode.mjs
// The lookup is tested with a pretend fetch, so nothing here needs the internet.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync } from 'node:fs';
import { geocode, streetOf } from '../src/lib/geocode.js';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// the street line of an address
const cases = {
  '280 Metcalfe St Ste 200': '280 Metcalfe St',
  '65 Queen St W Ste 1240, Toronto, ON M5H 2M8, Canada': '65 Queen St W',
  '370 King Street West, Suite #805': '370 King Street West',
  'Mississauga Law Chambers, 201 City Centre Drive, Suite 200': '201 City Centre Drive',
  '11-1155 North Service Road West, Oakville, ON L6M 3E3': '1155 North Service Road West',
  '2250 Bovaird Dr E Suite #401': '2250 Bovaird Dr E',
  '100 King St W, 50th Floor': '100 King St W',
  '33 Bloor St E #200': '33 Bloor St E',
  'Suite 200, 280 Metcalfe St': '280 Metcalfe St',
  '1 Elgin St': '1 Elgin St',
  'M5C 2G3': '', 'Toronto': '', '': '',
};
for (const [a, want] of Object.entries(cases)) ok(streetOf(a) === want, `streetOf(${JSON.stringify(a)}) is ${JSON.stringify(want)}`);
ok(streetOf(undefined) === '' && streetOf(null) === '', 'and nothing at all is nothing');

// the lookup: the street alone first (and only a hit with a house number counts), then the whole address as one line
const realFetch = globalThis.fetch;
const calls = [];
const answer = (hits) => async (url) => { calls.push(String(url)); return { ok: true, json: async () => hits }; };
globalThis.fetch = answer([{ lat: '45.4157927', lon: '-75.6914876', address: { house_number: '280', road: 'Metcalfe Street' } }]);
let g = await geocode({}, { address: '280 Metcalfe St Ste 200', city: 'Ottawa', province: 'ON' });
ok(g && g.lat === 45.4157927 && g.lng === -75.6914876 && calls.length === 1 && /street=280\+Metcalfe\+St&/.test(calls[0]) && /city=Ottawa/.test(calls[0]) && /state=ON/.test(calls[0]) && !/Ste/.test(calls[0]), 'an address with a suite is looked up by its street alone, with the city and province as separate fields (one request)');
calls.length = 0;
globalThis.fetch = answer([{ lat: '51.0461667', lon: '-114.0679208', address: { road: '2 Street SW' } }]);
g = await geocode({}, { address: '1818 2nd St. SW.', city: 'Calgary', province: 'AB' });
ok(calls.length === 2 && /street=/.test(calls[0]) && /[?&]q=/.test(calls[1]) && g && g.lat === 51.0461667, 'a hit that is only a street is not taken as the exact address: the whole address is tried as one line next, as before');
calls.length = 0;
globalThis.fetch = answer([]);
ok(await geocode({}, { address: '1 Nowhere Rd', city: 'Ottawa', province: 'ON' }) === null && calls.length === 2, 'nothing found is null (and the caller falls back to the middle of the city)');
calls.length = 0;
globalThis.fetch = answer([{ lat: '45.4', lon: '-75.7', address: {} }]);
await geocode({}, { address: 'K1P 5J2', province: 'ON' });
ok(calls.length === 1 && /[?&]q=/.test(calls[0]), 'a postal code on its own goes straight to the one-line lookup');
calls.length = 0;
globalThis.fetch = answer([{ lat: '10', lon: '10', address: { house_number: '1' } }]);
ok(await geocode({}, { address: '1 Main St', city: 'Ottawa', province: 'ON' }) === null, 'a position outside Canada is refused');
globalThis.fetch = async () => { throw new Error('offline'); };
ok(await geocode({}, { address: '280 Metcalfe St Ste 200', city: 'Ottawa', province: 'ON' }) === null, 'a failed lookup is null, never an error');
globalThis.fetch = async () => { throw new Error('must not be called'); };
ok(await geocode({ DEV_ECHO_LINK: '1' }, { address: '280 Metcalfe St', city: 'Ottawa', province: 'ON' }) === null, 'in local development it never goes to the internet');
globalThis.fetch = realFetch;

// the migration: run on a database with the six firms, marked approximate, and with one whose position was set by hand
const db = new DatabaseSync(':memory:');
for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql') && x < '0052').sort()) db.exec(read(`migrations/${f}`));
const put = (slug, lat, lng, approx) => db.prepare("INSERT INTO firms (slug, name, city, province, region, lat, lng, data, status) VALUES (?, ?, 'Ottawa', 'ON', 'eastern', ?, ?, ?, 'live')").run(slug, slug, lat, lng, JSON.stringify({ name: slug, lat, lng, ...(approx ? { approxCoords: true } : {}) }));
put('nutakor-law-ottawa', 45.397, -75.699, true); put('glg-llp', 43.675, -79.368, true); put('saggi-law-firm-brampton', 43.707, -79.737, true);
put('berry-family-law-oakville', 43.4, -79.6, false);       // an owner already set this one by hand: it must not move
const mig = read('migrations/0052_exact_map_pins.sql');
db.exec(mig);
const row = (s) => { const r = db.prepare('SELECT lat, lng, data FROM firms WHERE slug = ?').get(s); return { lat: r.lat, lng: r.lng, d: JSON.parse(r.data) }; };
const n = row('nutakor-law-ottawa');
ok(n.lat === 45.4157927 && n.lng === -75.6914876 && n.d.lat === 45.4157927 && n.d.lng === -75.6914876 && !('approxCoords' in n.d) && n.d.name === 'nutakor-law-ottawa', 'Nutakor Law gets its exact position in the column and in the record, loses the "approximate" mark, and keeps the rest of its record');
ok(row('glg-llp').lat === 43.6515637 && !('approxCoords' in row('glg-llp').d) && row('saggi-law-firm-brampton').lng === -79.7388024, 'so do the others that are there');
ok(row('berry-family-law-oakville').lat === 43.4 && row('berry-family-law-oakville').lng === -79.6, 'a position that was not approximate is never overwritten');
db.exec(mig);
ok(row('nutakor-law-ottawa').lat === 45.4157927, 'running it again changes nothing');
const slugs = [...mig.matchAll(/slug = '([a-z0-9-]+)'/g)].map((m) => m[1]);
ok(slugs.length === 6 && new Set(slugs).size === 6 && /Resolve Legal Group/.test(mig) && !slugs.includes('resolve-legal-group-calgary'), 'six firms are fixed; the Calgary firm whose street cannot be found to the building is left as it is, and the file says why');
ok(/\[0-9\]|geocode/.test(read('docs/ARCHITECTURE.md')) && /streetOf/.test(read('docs/ARCHITECTURE.md')), 'the docs describe the street lookup');
ok(/test-geocode\.mjs/.test(read('package.json')), 'the test is part of npm run check');

console.log(bad ? `\n${bad} check(s) failed` : '\nAddress lookup checks passed');
process.exit(bad ? 1 : 0);
