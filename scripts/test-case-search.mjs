// A search for one kind of law lists only the firms that do it, so the count is true, and a link with a city keeps the kind of law (24 December 2026: a personal injury
// search for all of Ontario said "834 lawyers" when 116 firms do it, and links for real estate in Ottawa opened every Ottawa firm).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');
const firm = (slug, province, region, city, caseTypes, featured) => ({ slug, province, region, city, caseTypes, featured: !!featured, rating: 4.5, rank: null });
const firms = [firm('t-inj', 'ON', 'gta', 'Toronto', ['injury']), firm('t-fam', 'ON', 'gta', 'Toronto', ['family']), firm('o-inj', 'ON', 'east', 'Ottawa', ['injury', 'family']), firm('o-fam', 'ON', 'east', 'Ottawa', ['family']), firm('t-feat', 'ON', 'gta', 'Toronto', ['injury'], true), firm('o-feat', 'ON', 'east', 'Ottawa', ['realestate'], true), firm('m-fam', 'MB', 'mb', 'Winnipeg', ['family'])];
// the page's own lines, from the comment to the end of the Featured list
const lines = (page) => { const s = read(page), i = s.indexOf('  // A kind of case narrows the list'), j = s.indexOf('featuredMatches = firms.filter(', i), k = s.indexOf(';\n', j); return s.slice(i, k + 1); };
const run = (page, o) => { const c = { firms, selectedCase: null, selectedProvince: 'ON', selectedRegion: null, selectedCityName: null, caseLabel: (x) => x, PROVINCE_LABEL: { ON: 'Ontario', MB: 'Manitoba' }, out: null, ...o }; c.inProvince = (f) => !c.selectedProvince || f.province === c.selectedProvince; vm.createContext(c);
  vm.runInContext(`{ ${lines(page)}\n out = { rest: regional.map((f) => f.slug), feat: featuredMatches.map((f) => f.slug), note: typeof widenedNote === 'string' ? widenedNote : '' }; }`, c); return c.out; };
for (const page of ['find-lawyers.html', 'alberta/index.html']) {
  const a = run(page, { selectedCase: 'injury' }); ok(a.rest.join() === 't-inj,o-inj' && a.feat.join() === 't-feat' && !a.note, `${page}: personal injury in a whole province lists only the firms that do it`);
  ok(run(page, {}).rest.length === 4, `${page}: with no kind of law, every firm of the province`);
  const n = run(page, { selectedCase: 'traffic', selectedProvince: 'MB' }); ok(n.rest.join() === 'm-fam', `${page}: nobody does it there: everyone is listed`);
}
ok(/tagged for <strong>traffic<\/strong> in Manitoba yet/.test(run('find-lawyers.html', { selectedCase: 'traffic', selectedProvince: 'MB' }).note), 'and the Find page says so, with the name of the province');
{ const r = run('find-lawyers.html', { selectedCase: 'realestate' }); ok(!r.rest.length && r.feat.join() === 'o-feat' && !r.note, 'only a Featured firm does it: just that firm, and no note saying nobody does'); }
// links with a city
{
  const s = read('find-lawyers.html'), src = s.slice(s.indexOf('function goToCity('), s.indexOf('  selectedCase = caseId || null;', s.indexOf('function goToCity('))) + '}';
  const go = (kase) => { const c = { window: { location: { href: '' } }, cityPageUrl: () => '/ontario/ottawa/' }; vm.createContext(c); vm.runInContext(src + `\ngoToCity({ name: 'Ottawa', province: 'ON' }, true, ${JSON.stringify(kase)});`, c); return c.window.location.href; };
  ok(go('realestate') === '/ontario/ottawa/?case=realestate' && go(null) === '/ontario/ottawa/', 'a link with a city and a kind of law opens the city page with that kind of law');
  const pages = []; for (const p of ['ontario', 'quebec', 'british-columbia', 'alberta', 'manitoba']) { pages.push(`${p}/index.html`); for (const d of readdirSync(p)) if (existsSync(`${p}/${d}/index.html`)) pages.push(`${p}/${d}/index.html`); }
  const own = pages.filter((f) => read(f).includes('cityFiltering')), old = own.filter((f) => /cityFiltering = selectedCityName && selectedCase|href = pageUrl;/.test(read(f)));
  ok(own.length > 70 && !old.length, `every location page has both (${old.slice(0, 3).join(', ') || own.length + ' pages'})`);
}
ok(/' and nearby'/.test(read('lawdb-map.js')), 'a city list that also has firms from nearby towns says "and nearby"');
if (bad) { console.error(`${bad} check(s) failed`); process.exit(1); }
console.log('case search checks passed');
