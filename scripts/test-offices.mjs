// The offices card on a profile (src/lib/offices.js, officesHtml in src/render/firm-page.js, startOffices in firm-map.js): one card, a map with a pin per office over a row per office.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { officeList, officesTitle, placeOfAddress, keepPositions, placeOffices, spotKey } from '../src/lib/offices.js';
import { officeFrom } from '../src/lib/firm-merge.js';
import { renderFirmPage } from '../src/render/firm-page.js';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// firm-map.js is a plain browser script: run it with a `module` to hand its functions to
const box = { module: { exports: {} }, Intl, Date, Math, JSON, Promise, Number, Object, console }; vm.runInNewContext(read('firm-map.js'), box); const M = box.module.exports;
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.error('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)})`);

eq(placeOfAddress('151 Eglinton Ave W, Toronto, ON M4R 1A6, Canada'), { city: 'Toronto', province: 'ON' }, 'city and province are read from an address');
eq(placeOfAddress("279 Duckworth St, St. John's, NL A1C 1A9"), { city: "St. John's", province: 'NL' }, 'a city with a dot and an apostrophe');
eq(placeOfAddress('1 Rue X, Montréal, Québec H3B 3V2'), { city: 'Montréal', province: 'QC' }, 'a province written out');
eq(placeOfAddress('516, Sector 11-B, Chandigarh 160011'), {}, 'an address outside Canada has no province');
ok(spotKey('1 Main St., Surrey, BC V3S 1A1, Canada') === spotKey('1 main st, Surrey BC  V3S 1A1'), 'the same address with other punctuation is the same address');

const firm = { slug: 'foo-law', name: 'Foo Law', city: 'Halifax', province: 'NS', type: 'mono', address: '1 Main St, Halifax, NS B3K 1H9', phone: '9025550100', website: 'https://foo.example/', lat: 44.65, lng: -63.6, tags: [], caseTypes: [] };
const O = [{ name: 'Moncton', address: '2 Main St, Moncton, NB E1C 0R9', phone: '+15065550101', website: 'https://www.foo.example', lat: 46.08, lng: -64.78 }, { name: 'Foo Law', address: '3 King St, Toronto, ON M5L 1B9, Canada', website: 'https://toronto.example/x' }, { address: '1 Main St, Halifax NS, B3K 1H9' }];
const list = officeList({ ...firm, offices: O });
eq(list.map((o) => o.city), ['Halifax', 'Moncton', 'Toronto'], "the page's own office first, each address once, and an office named after the firm goes by its city");
ok(list[0].here && list[1].lat === 46.08 && !('lat' in list[2]), 'positions come along; an office without one has none');
eq(officeList(firm), [], 'a firm with one address has no office list');
eq(officeList({ ...firm, offices: [O[2]] }), [], 'the same address twice is one office');
eq(officeList({ ...firm, lat: null, offices: [{ ...O[0], lat: 0, lng: 0 }] }).map((o) => 'lat' in o), [false, false], 'a position outside Canada is not used');
const sib = officeList(firm, [{ slug: 'foo-calgary', handle: 'foocalgary', name: 'Foo Law Calgary', city: 'Calgary', province: 'AB', address: '9 St, Calgary, AB', lat: 51, lng: -114 }, { slug: 'foo-law', city: 'x' }]);
ok(sib.length === 2 && sib[1].slug === 'foo-calgary' && sib[1].lat === 51, "the firm's other pages are in the same list");
ok(officesTitle(list) === '3 offices in 3 provinces' && officesTitle([{ province: 'ON' }, { province: 'ON' }]) === '2 offices in Ontario' && officesTitle([{ province: 'ON' }, {}]) === '2 offices', 'the heading counts offices and provinces, and says neither more nor less than is known');

const page = renderFirmPage({ firm: { ...firm, offices: O }, locations: [{ slug: 'foo-calgary', handle: 'foocalgary', name: 'Foo', city: 'Calgary', province: 'AB', address: '9 Main St, Calgary, AB T2P 1A1', phone: '4035550100', lat: 51, lng: -114 }] });
const card = page.slice(page.indexOf('<section class="pf-loc offices"'), page.indexOf('</section>', page.indexOf('<section class="pf-loc offices"')));
ok((page.match(/class="pf-loc/g) || []).length === 1 && !page.includes('class="pf-addr"') && !page.includes('class="pmc"'), 'one card takes the place of the location card: no second map and no second address');
ok(!page.includes('Other locations') && (card.match(/<li data-office=/g) || []).length === 4, 'offices and office pages are in that one card');
const data = JSON.parse((card.match(/id="pfMapData">([\s\S]*?)<\/script>/) || [])[1]);
eq([data.offices, data.pins.map((p) => [p.i, p.n])], [1, [[0, 'Halifax'], [1, 'Moncton'], [3, 'Calgary']]], 'a pin for every office with a position, tied to its row');
ok((card.match(/<button type="button" class="of-pick">/g) || []).length === 3 && (card.match(/<div class="of-pick">/g) || []).length === 1, 'only an office with a pin is a button');
ok((card.match(/class="office-site"/g) || []).length === 1 && card.includes('https://toronto.example/x'), "an office's website is shown only when it is not the firm's own");
ok(card.includes('aria-label="Call the Moncton office, (506) 555-0101"') && card.includes('aria-label="Directions to the Moncton office"'), 'the icon buttons say what they do');
ok(card.includes('See this office') && card.includes('href="/foocalgary"'), "an office with its own page on LawDB links to it");
ok(card.includes('3 King St, Toronto, ON <span>M5L 1B9</span></span>'), 'the address drops "Canada" and keeps the postal code in one piece');
const eight = Array.from({ length: 8 }, (_, i) => ({ name: 'Town ' + i, address: `${i + 5} Main St, Town ${i}, ON` }));
const long = renderFirmPage({ firm: { ...firm, offices: eight } });
ok(long.includes('<summary>Show 5 more offices</summary>') && (long.match(/<li data-office=/g) || []).length === 9, 'a long list shows four, and the rest are in the page behind one tap');
ok(!renderFirmPage({ firm: { ...firm, offices: eight.slice(0, 4) } }).includes('of-more"><summary>'), 'five offices are all shown');
const evil = renderFirmPage({ firm: { ...firm, offices: [{ name: '</script><img src=x onerror=alert(1)>', address: '2 <b>Main</b> St, Moncton, NB', website: 'javascript:alert(1)', phone: '"><i>', lat: 46, lng: -64.7 }] } });
ok(!evil.includes('<img src=x') && !evil.includes('<b>Main') && !evil.includes('javascript:alert') && !evil.includes('"><i>'), 'nothing typed into an office is put in as markup');
const one = renderFirmPage({ firm });
ok(!one.includes('id="pfOffices"') && one.includes('class="pmc"') && one.includes('class="pf-addr"'), 'a firm with one address keeps the location card it had');

// the nearest office: only from a position the visitor already shared, and only when it is close enough to matter
const P = data.pins;
ok(M.nearestOffice(P, { lat: 46.1, lng: -64.8 }).n === 'Moncton' && M.nearestOffice(P, { lat: 51.1, lng: -114.1 }).n === 'Calgary', 'the nearest office is the nearest one');
ok(M.nearestOffice(P, null) === null && M.nearestOffice(P, {}) === null && M.nearestOffice(P, { lat: 62.4, lng: -114.4 }) === null && M.nearestOffice([P[0]], { lat: 44.6, lng: -63.6 }) === null, 'no shared position, too far away, or only one pin: nothing is said');
const js = read('firm-map.js');
ok(!/geolocation|innerHTML|insertAdjacentHTML/.test(js) && /sessionStorage\.getItem\('lawdb\.near'\)/.test(js), 'the page never asks for a location, and puts nothing in as HTML');

// saving
const kept = keepPositions([{ address: '2 Main St, Moncton, NB E1C 0R9, Canada', phone: 'x' }, { address: 'new' }], O);
ok(kept[0].lat === 46.08 && kept[0].phone === 'x' && !('lat' in kept[1]), 'an edited list keeps the position of an address that did not change');
const env = { DEV_ECHO_LINK: '1', DB: { prepare: () => ({ bind: (city) => ({ first: async () => (city === 'Moncton' ? { lat: 46.09, lng: -64.78, n: 3 } : { lat: null, lng: null, n: 0 }) }) }) } };
const placed = await placeOffices(env, [{ address: '7 Elm St, Moncton, NB' }, { address: '1 A St, Nowhere, ON' }, { address: 'Sector 11-B, Chandigarh' }, { address: 'x', lat: 45, lng: -75 }]);
eq(placed.map((o) => [o.lat ?? null, o.approx ?? false]), [[46.09, true], [null, false], [null, false], [45, false]], 'an address that cannot be found gets the middle of its town, marked approximate, or no pin');
const ed = read('src/lib/firm-edit.js');
ok(/keepPositions\(next, firm\.offices\)/.test(ed) && /await placeOffices\(env, firm\.offices\)/.test(ed) && !/lat/.test(ed.slice(ed.indexOf('  offices: (v)'), ed.indexOf('  appointmentOnly: (v)'))), 'positions are looked up on save and never taken from the browser');
ok(officeFrom({ city: 'Calgary', address: '1 St', lat: 51, lng: -114 }).lat === 51 && !('lat' in officeFrom({ city: 'Calgary', address: '1 St' })), 'a merged listing brings its position along');

// the migration: fills in positions once, only at an address that is still the one it was written for
const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE firms (slug TEXT, data TEXT)');
const put = (slug, offices) => db.prepare('INSERT INTO firms VALUES (?, ?)').run(slug, JSON.stringify({ name: 'x', offices }));
put('torys-llp', [{ name: 'Calgary', address: '525 8 Ave SW, 46th Floor, Eighth Avenue Place East, Calgary, AB T2P 1G1' }]);
put('fasken', [{ name: 'Calgary', address: 'moved somewhere else' }]);
put('dentons-canada-llp', []);
const sql = read('migrations/0071_office_positions.sql');
db.exec(sql); db.exec(sql);
const at = (s) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(s).data).offices;
ok(at('torys-llp')[0].lat === 51.0452732 && at('torys-llp')[0].name === 'Calgary' && !('lat' in at('fasken')[0]) && at('dentons-canada-llp').length === 0, 'the migration fills in a position, leaves a changed address alone and adds no office');
ok((sql.match(/^UPDATE /gm) || []).length === 36 && (sql.match(/IS NULL;$/gm) || []).length === 36, 'every line is guarded');

console.log(`${n - bad}/${n} office checks passed`);
process.exit(bad ? 1 : 0);
