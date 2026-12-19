// The Toronto page opened zoomed out to the north (the owner, 19 December 2026, with a photo of the screen): Preszler Injury Lawyers' Toronto office was saved with Ottawa's coordinates, so the
// map fitted Toronto AND Ottawa. Two fixes, both checked here: the data migration (run against a real SQLite table) and the map's guard against a stray pin (the real function, run in Node).
//   node --no-warnings scripts/test-preszler-pin.mjs
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };

// ---- the migration
const sql = readFileSync('migrations/0070_preszler_toronto_pin.sql', 'utf8');
const SLUG = 'preszler-injury-lawyers-toronto';
const mk = () => { const d = new DatabaseSync(':memory:'); d.exec('CREATE TABLE firms (slug TEXT PRIMARY KEY, lat REAL, lng REAL, data TEXT, updated_at TEXT)'); return d; };
const put = (d, slug, lat, lng, extra = {}) => d.prepare('INSERT INTO firms VALUES (?,?,?,?,?)').run(slug, lat, lng, JSON.stringify({ name: slug, address: '151 Eglinton Ave W, Toronto, ON M4R 1A6, Canada', lat, lng, ...extra }), '2026-12-01');
const row = (d, s) => { const r = d.prepare('SELECT lat, lng, data, updated_at FROM firms WHERE slug = ?').get(s); return { ...r, d: JSON.parse(r.data) }; };

const db = mk(); put(db, SLUG, 45.4193633, -75.6905281, { approxCoords: true, blurb: 'keep me' }); put(db, 'preszler-injury-lawyers-calgary', 51.0419769, -114.0711226); put(db, 'other-toronto-firm', 45.4, -75.7);
db.exec(sql);
const r = row(db, SLUG);
ok(r.lat === 43.7054354 && r.lng === -79.4034839 && r.d.lat === 43.7054354 && r.d.lng === -79.4034839, 'the Toronto office moves from Ottawa to 151 Eglinton Ave W (the column and the record agree)');
ok(r.d.approxCoords === undefined && r.d.blurb === 'keep me' && r.updated_at !== '2026-12-01', 'its position stops being marked approximate, nothing else on the record changes, and it is marked updated');
ok(row(db, 'preszler-injury-lawyers-calgary').lat === 51.0419769 && row(db, 'other-toronto-firm').lat === 45.4, 'no other firm is touched, not even another one with an Ottawa position');
db.prepare('UPDATE firms SET lat = 43.7101, lng = -79.4000 WHERE slug = ?').run(SLUG);
db.exec(sql);
ok(row(db, SLUG).lat === 43.7101 && row(db, SLUG).lng === -79.4, 'run again, or after the owner or the admin has set a position by hand, it changes nothing');
const empty = mk(); empty.exec(sql);
ok(empty.prepare('SELECT COUNT(*) AS n FROM firms').get().n === 0, 'where the firm is not there, it does nothing');
ok(Math.abs(43.7054354 - 43.6532) < 0.1 && Math.abs(-79.4034839 + 79.3832) < 0.1, 'the new position is in Toronto (within about 10 km of the city centre)');

// ---- the map's guard: the real functions, cut out of lawdb-map.js
const js = readFileSync('lawdb-map.js', 'utf8');
const grab = (name) => { const i = js.indexOf(`  function ${name}(`); if (i < 0) throw new Error('no ' + name); let depth = 0, j = js.indexOf('{', i); const start = j; for (; j < js.length; j++) { if (js[j] === '{') depth++; else if (js[j] === '}' && --depth === 0) break; } return js.slice(i, j + 1); };
const { withoutStrays } = new Function(`${grab('km')}\n${grab('withoutStrays')}\nreturn { withoutStrays };`)();
const tor = [[43.6532, -79.3832], [43.6426, -79.3871], [43.6629, -79.3957], [43.7054, -79.4035], [43.6487, -79.3815], [43.7615, -79.4111], [43.6840, -79.7600]].map(([lat, lng], i) => ({ name: 'f' + i, lat, lng }));
const ottawa = { name: 'stray', lat: 45.4193633, lng: -75.6905281 };
const kept = withoutStrays(tor.concat([ottawa]), 40);
ok(!kept.includes(ottawa) && tor.slice(0, 6).every((f) => kept.includes(f)), 'a Toronto firm saved with Ottawa coordinates is left out of the zoom, the Toronto firms stay');
const hamilton = { name: 'far', lat: 43.2557, lng: -79.8711 };
ok(withoutStrays(tor, 40).length === tor.length && withoutStrays(tor.concat([hamilton]), 40).every((f) => f !== hamilton), 'a firm 30 km out (the west of the GTA) is kept for a city zoom, one 65 km out (Hamilton) is left out');
ok(withoutStrays(tor.concat([ottawa]), 100).every((f) => f !== ottawa), 'for a region (100 km) Ottawa is still left out');
ok(withoutStrays(tor.slice(0, 2), 40).length === 2 && withoutStrays([], 40).length === 0, 'two firms or none: the list is returned as it is');
const apart = [{ lat: 43.65, lng: -79.38 }, { lat: 45.42, lng: -75.69 }, { lat: 49.28, lng: -123.12 }];
ok(withoutStrays(apart, 40).length >= 1, 'a list that is all far apart never comes back empty');
ok(/if\(cityPts\.length \|\| regionPts\.length\) use = withoutStrays\(use, cityPts\.length \? 40 : 100\);/.test(js), 'fitView uses it only when zooming to a city or a region, never for a whole province or country');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nPreszler pin and stray-pin checks passed');
