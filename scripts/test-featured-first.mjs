// Featured firms are always at the top of a list of firms, whatever it is sorted by, and the pages say so (the owner, 24 December 2026).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import vm from 'node:vm';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const read = (f) => readFileSync(f, 'utf8');

// ---- "near you" and a town with no firm of its own (lawdb-places.js)
{
  const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(read('lawdb-places.js'), ctx); const P = ctx.window.LawdbPlaces;
  const firm = (slug, km, o = {}) => ({ slug, lat: 44 + km / 111.2, lng: -79.4, caseTypes: ['family'], province: 'ON', ...o });
  const firms = Array.from({ length: 50 }, (_, i) => firm('n' + i, 1 + i * 0.1)).concat(firm('feat-20', 20, { featured: true }), firm('feat-45', 45, { featured: true, province: 'QC' }), firm('feat-90', 90, { featured: true }), firm('feat-crim', 3, { featured: true, caseTypes: ['criminal'] }));
  const a = P.nearest(firms, 44, -79.4, { max: 40, featKm: 60, caseId: 'family' }), names = a.list.map((x) => x.f.slug);
  ok(names.slice(0, 3).join() === 'feat-20,feat-45,n0' && names.length === 40, 'near you: Featured firms within 60 km lead, then the nearest, 40 in all');
  ok(!names.includes('feat-90') && !names.includes('feat-crim'), 'not a Featured firm far away, and not one that does another kind of law');
  ok(a.closest.f.slug === 'n0', 'the closest firm is still known (it decides the province, not the Featured one)');
  ok(P.nearest(firms, 44, -79.4, { max: 1, minCase: 1, caseId: 'family' }).list[0].f.slug === 'n0', 'a question for the single nearest firm is answered with the nearest');
  ok(/max: 40, featKm: 60 \}/.test(read('find-lawyers.html')) && /near\.closest\.f\.province/.test(read('find-lawyers.html')), 'the Find page asks for it that way');
}
// ---- the map list: every sort
{
  const js = read('lawdb-map.js'), cut = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
  const src = cut('function featFirst(v)', '/* ------------------------------------------------------------ panel rendering */');
  const base = [{ slug: 'a', rating: 5, count: 900, lat: 0, lng: 0 }, { slug: 'f1', rating: 4.1, count: 3, lat: 9, lng: 9, featured: true }, { slug: 'b', rating: 4.9, count: 50, lat: 1, lng: 1 }, { slug: 'f2', rating: 4.7, count: 80, lat: 5, lng: 5, featured: true }];
  const run = (sort) => { const c = { base, F: { sort }, areaB: null, view: [], viewSig: '', page: 1, flowN: 5, FLOW: 5, userPos: { lat: 0, lng: 0 }, mapOK: false, km: (a1, b1, a2, b2) => Math.hypot(a1 - a2, b1 - b2), openInfo: () => null }; vm.createContext(c); vm.runInContext(src + '\ncomputeView();', c); return c.view.map((f) => f.slug).join(); };
  ok(run('rec') === 'f1,f2,a,b', 'Recommended: Featured first, the rest in their order');
  ok(run('top') === 'f2,f1,a,b' && run('rev') === 'f2,f1,a,b' && run('near') === 'f2,f1,a,b', 'Highest rated, Most reviewed and Nearest: Featured first, each group in the chosen order');
  ok(js.includes("' · Featured first'"), 'and the line above the list says "Featured first"');
}
// ---- the lists on city pages, the signed-in suggestions
{
  const c = read('city-pages.js'); ok((c.match(/out\.sort\(function \(a, b\) \{ return feat\(a, b\) \|\|/g) || []).length === 3 && /var rank = function \(a, b\) \{\s*return feat\(a, b\) \|\|/.test(c), 'a city page: Highest rated, Most reviews, A to Z and Recommended all start with Featured');
  ok(/ORDER BY near DESC, f\.featured DESC,/.test(read('src/routes/social.js')), 'My network suggestions: Featured first among equally near firms');
}
// ---- the words on the pages
{
  const pages = []; for (const p of ['ontario', 'quebec', 'british-columbia', 'alberta', 'manitoba']) { pages.push(`${p}/index.html`); for (const d of readdirSync(p)) if (existsSync(`${p}/${d}/index.html`)) pages.push(`${p}/${d}/index.html`); }
  const wrong = pages.filter((f) => /ranked by rating|ordered by Google rating weighted|>Firms are ordered by/.test(read(f)));
  ok(pages.length > 70 && !wrong.length, `no location page says its list goes by rating alone (${wrong.slice(0, 3).join(', ') || pages.length + ' pages'})`);
  ok(/Every Toronto firm in our directory on one map: Featured firms first, then by Google rating\./.test(read('ontario/toronto/index.html')), 'they say Featured firms come first');
}
if (bad) { console.error(`${bad} check(s) failed`); process.exit(1); }
console.log('featured-first checks passed');
