// The offices card on a profile (src/lib/offices.js, officesHtml in src/render/firm-page.js, startOffices in firm-map.js): one card, a map with a pin per office over a row per office.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { officeList, officeAt, officeName, officesTitle, placeOfAddress, keepPositions, placeOffices, spotKey } from '../src/lib/offices.js';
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
eq(list.map((o) => o.href), ['/foo-law/offices/halifax', '/foo-law/offices/moncton', '/foo-law/offices/toronto'], 'every office has the address of its page');
ok(sib[1].href === '/foocalgary' && !sib[1].key, "an office that is a listing itself leads to that listing's page");
const twin = officeList({ ...firm, offices: [{ name: 'Calgary', address: '1 A St, Calgary, AB' }, { name: 'Calgary', address: '2 B St, Calgary, AB' }] });
eq(twin.map((o) => o.key), ['halifax', 'calgary', 'calgary-2'], 'two offices in one city have two addresses');
ok(officeAt({ ...firm, offices: O }, [], 'moncton').phone === '+15065550101' && officeAt({ ...firm, offices: O }, [], 'nowhere') === null && officeAt(firm, [], 'halifax') === null, 'an office is found by its address; one the firm does not have is not');
ok(officeName({ city: 'Calgary' }) === 'Calgary office' && officeName({ city: 'Downtown Branch' }) === 'Downtown Branch', 'the name of an office reads naturally');
ok(officesTitle(list) === '3 offices in 3 provinces' && officesTitle([{ province: 'ON' }, { province: 'ON' }]) === '2 offices in Ontario' && officesTitle([{ province: 'ON' }, {}]) === '2 offices', 'the heading counts offices and provinces, and says neither more nor less than is known');

const page = renderFirmPage({ firm: { ...firm, offices: O }, locations: [{ slug: 'foo-calgary', handle: 'foocalgary', name: 'Foo', city: 'Calgary', province: 'AB', address: '9 Main St, Calgary, AB T2P 1A1', phone: '4035550100', lat: 51, lng: -114 }] });
const card = page.slice(page.indexOf('<section class="pf-loc offices"'), page.indexOf('</section>', page.indexOf('<section class="pf-loc offices"')));
ok((page.match(/class="pf-loc/g) || []).length === 1 && !page.includes('class="pf-addr"') && !page.includes('class="pmc"'), 'one card takes the place of the location card: no second map and no second address');
ok(!page.includes('Other locations') && (card.match(/<li data-office=/g) || []).length === 4, 'offices and office pages are in that one card');
const data = JSON.parse((card.match(/id="pfMapData">([\s\S]*?)<\/script>/) || [])[1]);
eq([data.offices, data.pins.map((p) => [p.i, p.n, p.h])], [1, [[0, 'Halifax', '/foo-law/offices/halifax'], [1, 'Moncton', '/foo-law/offices/moncton'], [3, 'Calgary', '/foocalgary']]], 'a pin for every office with a position, tied to its row and leading to its page');
eq([...card.matchAll(/<a class="of-row" href="([^"]+)">/g)].map((m) => m[1]), ['/foo-law/offices/halifax', '/foo-law/offices/moncton', '/foo-law/offices/toronto', '/foocalgary'], 'every row is a link to that office (the owner: "make them all clickable")');
ok(!card.includes('tel:') && !card.includes('maps/dir') && !card.includes('<button') && !card.includes('toronto.example'), 'no call or directions buttons in the list');
ok(card.includes('3 King St, Toronto, ON <span>M5L 1B9</span></span>'), 'the address drops "Canada" and keeps the postal code in one piece');

// one office's page
const at = (o, x = {}) => renderFirmPage({ firm: { ...firm, about: 'A long description of the firm.', rating: 4.9, count: 80, offices: [...O.slice(0, 2), { name: 'Chandigarh', address: '516, Sector 11-B, Chandigarh 160011', phone: '09875950786' }], ...x }, hours: { monday: { open: '09:00', close: '17:00' } }, view: { tab: 'office', office: o } });
const mon = at('moncton'), tor = at('toronto'), chd = at('chandigarh');
ok(/<title>Foo Law \u2013 Moncton office \| LawDB<\/title>/.test(mon) && mon.includes('<link rel="canonical" href="https://lawdb.ca/foo-law/offices/moncton">') && (mon.match(/<h1/g) || []).length === 1 && mon.includes('<h1>Moncton office</h1>'), "an office's page has its own title, address and one heading");
ok(mon.includes('href="tel:+15065550101"') && !mon.includes('tel:9025550100') && mon.includes('Moncton, New Brunswick, Canada') && mon.includes('destination=2+Main+St'), "it shows the office's own phone, place and directions");
ok(tor.includes('href="tel:9025550100"') && tor.includes('toronto.example'), "an office with no phone of its own shows the firm's");
ok(!mon.includes('A long description') && !mon.includes('Google reviews') && !mon.includes('hours-card') && !/4\.9/.test(mon.slice(mon.indexOf('<body'))), "what is known only for the firm (description, rating, hours) is not shown as the office's");
const mc = mon.slice(mon.indexOf('id="pfOffices"')); const mr = [...mc.matchAll(/class="of-row" href="([^"]+)"/g)].map((m) => m[1]);
eq(mr, ['/foo-law/offices/halifax', '/foo-law/offices/toronto', '/foo-law/offices/chandigarh'], 'it links the other offices, not itself');
ok(mon.includes('class="of-row of-full" href="/foo-law"') && mon.includes('href="/foo-law#contact"'), 'and the full profile and its contact form');
eq(JSON.parse(mon.match(/id="pfMapData">([\s\S]*?)<\/script>/)[1]).pins, [{ i: 0, n: 'Moncton', h: '', lat: 46.08, lng: -64.78 }], 'its map is that one office');
const mld = JSON.parse(mon.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]);
ok(mld.address.addressLocality === 'Moncton' && mld.telephone === '+15065550101' && mld.parentOrganization.url === 'https://lawdb.ca/foo-law' && mld.url.endsWith('/offices/moncton'), 'search engines are told the same thing');
ok(!chd.includes('Chandigarh, ,') && !/undefined|, , Canada/.test(chd.slice(chd.indexOf('<body'))) && !chd.includes('>Canada</a>') && !chd.includes('id="pfMap"'), 'an office outside Canada has no province, no "Canada" and no map');
ok(at('nowhere') === null && renderFirmPage({ firm, view: { tab: 'office', office: 'halifax' } }) === null, 'an office the firm does not have has no page');
const route = read('src/routes/firm-page.js'), worker = read('src/worker.js');
ok(/offices\\\/\[a-z0-9\]/.test(route) && /view\?\.tab === 'office' \|\|/.test(route) && /offices\\\/\[\^\/\]\+\$/.test(worker), 'the address is routed, and the short page is kept out of search engines');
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
const rowsOf = (s) => JSON.parse(db.prepare('SELECT data FROM firms WHERE slug = ?').get(s).data).offices;
ok(rowsOf('torys-llp')[0].lat === 51.0452732 && rowsOf('torys-llp')[0].name === 'Calgary' && !('lat' in rowsOf('fasken')[0]) && rowsOf('dentons-canada-llp').length === 0, 'the migration fills in a position, leaves a changed address alone and adds no office');
ok((sql.match(/^UPDATE /gm) || []).length === 36 && (sql.match(/IS NULL;$/gm) || []).length === 36, 'every line is guarded');

console.log(`${n - bad}/${n} office checks passed`);
process.exit(bad ? 1 : 0);
