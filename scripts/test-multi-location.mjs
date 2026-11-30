// One company, one profile: finding the companies that have a listing for each city (src/lib/multi-location.js) and folding them into one profile.
//   node --no-warnings scripts/test-multi-location.mjs
// The names below are real ones from the directory. What is checked: a company is recognised by its website and name, not by name alone; two listings in one city are never
// "several locations"; a "(Montreal)" tag, a legal form or a province on the end does not make a different company; the listing kept is the one with an owner, then Featured,
// then untagged, then the most reviews; a stale screen cannot merge the wrong way round; the city tag leaves the kept name; and the wiring is admin only.
import { readFileSync } from 'node:fs';
import { brandKey, nameKey, hostKey, findGroups, rank, untagged, mergeGroupOf } from '../src/lib/multi-location.js';
import { loadSiteFirms } from './lib/site-firms.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
const f = (slug, name, city, province, website, extra = {}) => ({ slug, name, city, province, website, reviews: 0, featured: false, owners: 0, ...extra });

// ---- names and addresses
ok(brandKey('Stikeman Elliott LLP', 'Toronto') === 'stikeman elliott' && brandKey('Stikeman Elliott (Montreal)', 'Montreal') === 'stikeman elliott', 'a legal form and a "(Montreal)" tag are not part of who the company is');
ok(brandKey('Prelia Canada (Quebec)', 'Quebec City') === 'prelia' && brandKey('Juriseo Avocats inc.', 'Terrebonne') === 'juriseo avocats', '"Canada", "inc." and a tag all fall away');
ok(brandKey('The Riley Divorce & Family Law Firm NS Inc.', 'Halifax') === brandKey('The Riley Divorce & Family Law Firm', 'Hamilton'), 'a province on the end ("NS Inc.") does not make a different company');
ok(brandKey('Stikeman Elliott Montreal', 'Montreal') === 'stikeman elliott', "the firm's own city on the end of its name is dropped");
ok(brandKey('McCarthy Tétrault LLP', 'Toronto') === brandKey('McCarthy Tetrault', 'Calgary'), 'accents do not matter');
ok(brandKey('Smith Law', 'Calgary') !== brandKey('Smythe Law', 'Calgary'), 'different names stay different');
ok(nameKey('  Keyork  Immigration Law ') === nameKey('KEYORK immigration law') && nameKey('A & B') !== nameKey('A B C'), 'the same name differs only by case, spacing and punctuation');
ok(hostKey('https://www.dentons.com/en/find-your-dentons-team/offices/canada') === 'dentons.com' && hostKey('http://www.prelia.com/') === 'prelia.com' && hostKey('immigrating-to-canada.com') === 'immigrating-to-canada.com' && hostKey('') === '' && hostKey('not a url ::') === '', 'a website is reduced to its host, with or without www, a path or a scheme');

// ---- who is the same company
const set = [
  f('stik-t', 'Stikeman Elliott LLP', 'Toronto', 'ON', 'https://www.stikeman.com', { reviews: 39 }),
  f('stik-c', 'Stikeman Elliott LLP', 'Calgary', 'AB', 'https://www.stikeman.com', { reviews: 4 }),
  f('stik-m', 'Stikeman Elliott (Montreal)', 'Montreal', 'QC', 'https://www.stikeman.com/', { reviews: 25 }),
  f('dent-t', 'Dentons Canada LLP', 'Toronto', 'ON', 'https://www.dentons.com/en/find-your-dentons-team/offices/canada', { reviews: 41 }),
  f('dent-c', 'Dentons Canada LLP', 'Calgary', 'AB', 'https://www.dentons.com', { reviews: 22 }),
  f('sor-w', 'SorbaraLaw', 'Waterloo', 'ON', 'http://www.sorbaralaw.com/', { reviews: 252 }),
  f('sor-m', 'SorbaraLaw (Markham)', 'Markham', 'ON', 'https://www.sorbaralaw.com/', { reviews: 98 }),
  // a lawyer and the firm they work at, in the SAME city: a duplicate, not two locations
  f('mck-f', 'McKiggan Hebert Lawyers', 'Halifax', 'NS', 'https://apmlawyers.com', { reviews: 60 }),
  f('mck-j', 'John McKiggan K.C.', 'Halifax', 'NS', 'https://apmlawyers.com', { reviews: 90 }),
  // the same name by chance, different websites, different cities
  f('kez-m', 'Keyork Immigration Law', 'Montreal', 'QC', 'https://keyorkimmigrationlaw.com', { reviews: 90 }),
  f('kez-n', 'Keyork Immigration Law', 'North York', 'ON', 'https://immigrating-to-canada.com', { reviews: 69 }),
  // different firms on different websites with different names
  f('x1', 'Anderson Law', 'Calgary', 'AB', 'https://anderson-law.example'),
  f('x2', 'Baker Law', 'Halifax', 'NS', 'https://baker-law.example'),
  // the same website but a different name (a directory or an association page): not merged
  f('y1', 'Northern Legal Clinic', 'Thunder Bay', 'ON', 'https://shared-host.example'),
  f('y2', 'Southern Mediation Services', 'Windsor', 'ON', 'https://shared-host.example'),
  // no website at all: only the name could connect it, and that is only ever "check"
  f('z1', 'Quiet Law', 'Regina', 'SK', ''),
  f('z2', 'Quiet Law', 'Saskatoon', 'SK', ''),
];
const g = findGroups(set);
const names = (grp) => [grp.main.slug, ...grp.others.map((o) => o.slug)].sort().join();
ok(g.sure.length === 3, `three sure groups (Stikeman, Dentons, SorbaraLaw): found ${g.sure.length}`);
ok(g.sure.some((x) => names(x) === ['stik-c', 'stik-m', 'stik-t'].sort().join()), 'Stikeman: Toronto, Calgary and the "(Montreal)" listing are one company');
ok(g.sure.some((x) => names(x) === ['dent-c', 'dent-t'].sort().join()), 'Dentons: a website with a path and one without are the same website');
ok(g.sure.some((x) => names(x) === ['sor-m', 'sor-w'].sort().join()), 'SorbaraLaw: http and https, and a "(Markham)" tag, do not matter');
ok(!g.sure.some((x) => [x.main, ...x.others].some((m) => m.slug.startsWith('mck'))), 'two listings in one city on one website are a duplicate, not several locations');
ok(!g.sure.some((x) => [x.main, ...x.others].some((m) => /^[xyz]/.test(m.slug))), 'unrelated firms, a shared website with different names, and no-website firms are never "sure"');
ok(g.check.length === 2 && g.check.some((x) => names(x) === ['kez-m', 'kez-n'].sort().join()) && g.check.some((x) => names(x) === ['z1', 'z2'].sort().join()), 'the same name with a different (or no) website is a "check" group, for a person to decide');
ok(![...g.sure, ...g.check].some((x) => new Set([x.main, ...x.others].map((m) => m.city + m.province)).size < 1 + x.others.length), 'no group ever holds two listings from one city');
ok(findGroups([]).sure.length === 0 && findGroups([f('a', 'Only One', 'X', 'ON', 'https://a.example')]).check.length === 0, 'nothing in, nothing out; one listing is not a group');

// ---- which listing is kept
{
  const base = f('b', 'Acme LLP', 'Toronto', 'ON', 'https://acme.example', { reviews: 10 });
  const sorted = (...x) => x.sort(rank).map((m) => m.slug).join();
  ok(sorted(f('a', 'Acme LLP', 'Calgary', 'AB', 'https://acme.example', { reviews: 500 }), { ...base, owners: 1 }) === 'b,a', 'a listing with an approved owner is kept over one with more reviews');
  ok(sorted(f('a', 'Acme LLP', 'Calgary', 'AB', 'https://acme.example', { reviews: 500 }), { ...base, featured: true }) === 'b,a', 'then a Featured one');
  ok(sorted(f('a', 'Acme (Calgary)', 'Calgary', 'AB', 'https://acme.example', { reviews: 500 }), base) === 'b,a', 'then one whose name is not tagged with a city');
  ok(sorted(f('a', 'Acme LLP', 'Calgary', 'AB', 'https://acme.example', { reviews: 500 }), base) === 'a,b', 'then the one with the most Google reviews');
  ok(sorted(f('b2', 'Acme LLP', 'Halifax', 'NS', 'u', { reviews: 10 }), base) === 'b,b2', 'a tie is broken the same way every time (by address)');
  const pre = [f('p-van', 'Preszler Injury Lawyers', 'Vancouver', 'BC', 'https://preszlerlawbc.com', { reviews: 360, owners: 1 }), f('p-ott', 'Preszler Injury Lawyers', 'Ottawa', 'ON', 'https://preszlerlaw.com', { reviews: 109, owners: 1 }), f('p-cal', 'Preszler Injury Lawyers', 'Calgary', 'AB', 'https://preszlerlawalberta.com', { reviews: 47 })];
  const pg = findGroups(pre).check[0];
  ok(pg.main.slug === 'p-van' && pg.others.length === 2, 'Preszler (a website per province) is a "check" group, and Vancouver, which has an owner and the most reviews, is the profile kept');
}

// ---- the city tag leaves the kept name
ok(untagged('Cain Lamarre (Chicoutimi)', ['Saguenay', 'Chicoutimi', 'Rouyn-Noranda']) === 'Cain Lamarre', 'a tag that is one of the offices\' cities is dropped from the kept name');
ok(untagged('Aitken Robertson (Kingston)', ['Kingston', 'Peterborough']) === 'Aitken Robertson' && untagged('Prelia Canada (Montréal)', ['Montreal', 'Quebec City']) === 'Prelia Canada', 'accents in the tag do not matter');
ok(untagged('Acme (Special Team)', ['Toronto']) === null && untagged('Acme LLP', ['Toronto']) === null && untagged('(Toronto)', ['Toronto']) === null, 'a parenthesis that is not a city, no parenthesis, or nothing left of the name, changes nothing');

// ---- the merge itself, with a pretend database
function fakeEnv(rows) {
  const log = [];
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => (/FROM firms f WHERE f\.status = 'live'/.test(sql) ? { results: rows } : { results: [] }),
    first: async () => null, run: async () => { log.push({ sql, args }); return {}; }, sql, args,
  });
  return { log, DB: { prepare: (sql) => stmt(sql), batch: async () => [] } };
}
{
  const stale = await mergeGroupOf(fakeEnv(set), { id: 1 }, 'stik-c').then(() => null, (e) => e.status);
  ok(stale === 409, 'asking to keep a listing that would not be the one kept (a stale screen) is refused before anything changes');
}

// ---- the real directory
{
  const firms = loadSiteFirms().map((x) => ({ slug: x.slug, name: x.name, city: x.city, province: x.province, website: x.website, reviews: x.count || 0, featured: !!x.featured, owners: 0 }));
  const real = findGroups(firms);
  ok(real.sure.length >= 24 && real.sure.length <= 40, `the real directory has ${real.sure.length} companies listed once per city, found by website and name`);
  const folded = real.sure.reduce((n, x) => n + x.others.length, 0);
  ok(folded >= 30, `folding them in removes ${folded} extra listings`);
  const want = ['Stikeman Elliott', 'Bennett Jones', 'Fasken', 'Torys', 'Osler', 'Miller Thomson', 'MLT Aikins', 'McCarthy', 'Dentons', 'Gowling', 'Norton Rose', 'Blake', 'NOVA Injury', 'MacGillivray', 'Aitken Robertson', 'Cain Lamarre'];
  const missing = want.filter((w) => !real.sure.some((x) => [x.main, ...x.others].some((m) => m.name.includes(w))));
  ok(missing.length === 0, `the well-known multi-office firms are all found${missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''}`);
  ok(real.sure.every((x) => new Set([x.main, ...x.others].map((m) => m.city + m.province)).size === 1 + x.others.length), 'no group in the real directory holds two listings from one city');
  ok(real.sure.every((x) => new Set([x.main, ...x.others].map((m) => hostKey(m.website))).size === 1), 'every sure group is on exactly one website');
}

// ---- the wiring
{
  const admin = read('src/routes/admin.js'), worker = read('src/worker.js'), ui = read('admin/admin.js');
  ok(/route\('GET', '\/api\/admin\/multi-location', admin\.multiLocationList\)/.test(worker) && /route\('POST', '\/api\/admin\/multi-location\/merge', admin\.multiLocationMerge\)/.test(worker), 'the two routes are registered');
  ok(/export async function multiLocationList[\s\S]{0,120}requireAdmin/.test(admin) && /export async function multiLocationMerge[\s\S]{0,120}requireAdmin/.test(admin), 'and both are admin only');
  ok(/Same company, several cities/.test(ui) && /Merge all \$\{sure\.length\}/.test(ui) && /Click again to confirm/.test(ui), 'the Firms tab has the panel, with a confirm step before it deletes anything');
  ok(/for \(const r of results\) if \(r\.owners\.length\) mailInBackground/.test(admin), 'an owner of a merged-away listing is told they can now manage the one profile');
}

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
console.log('\nmulti-location checks passed');
