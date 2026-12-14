// The owner's first partners (src/lib/partners.js): Amer Ali Law leads every Featured list, and only Featured lists.
//   node --no-warnings scripts/test-first-partners.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FIRST_HANDLES, FIRST_SQL, isFirst, FIRST_FOR, firstFor } from '../src/lib/partners.js';
import { slimRow } from '../src/routes/dynamic.js';
import { ranked } from './practice-pages-core.mjs';
import { loadSiteFirms } from './lib/site-firms.mjs';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(p, 'utf8');
// the line every page runs (scripts/apply-first-partners.mjs), read from the script without running it
const PAGE_LINE = new Function('return ' + read('scripts/apply-first-partners.mjs').match(/^const LINE = (".*");$/m)[1])();

ok(FIRST_HANDLES.join() === 'ameralilaw' && isFirst({ handle: 'AmerAliLaw' }) && !isFirst({ handle: 'marwahlaw' }) && !isFirst(null) && FIRST_SQL === "(handle IN ('ameralilaw'))", 'the first partner is Amer Ali Law (by its public address), matched without regard to case');

// the firm list the pages use: a Featured partner is marked, a firm that is not Featured is not (an expired plan puts it back in the ordinary order)
const row = (featured) => JSON.stringify({ slug: 'amer-ali-law', handle: 'ameralilaw', name: 'Amer Ali Law', featured });
ok(JSON.parse(slimRow(row(true))).first === true && !('first' in JSON.parse(slimRow(row(false)))) && !('first' in JSON.parse(slimRow(JSON.stringify({ slug: 'x', handle: 'marwahlaw', featured: true })))), '/firms_data.json marks a Featured first partner, and nobody else');

// every page with a Featured list sorts on it
const pages = [];
(function walk(dir) { for (const n of readdirSync(dir)) { if (['node_modules', '.git', '.wrangler', 'images', 'scripts', 'src', 'data', 'db', 'docs', 'migrations'].includes(n)) continue; const p = join(dir, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.html')) pages.push(p); } })('.');
const withList = pages.filter((p) => read(p).includes('currentFeatured = featuredMatches;'));
ok(withList.length > 60 && withList.every((p) => read(p).includes(PAGE_LINE.trim())) && withList.includes('find-lawyers.html'), `the Find page and ${withList.length - 1} city and province pages put the first partner first in their Featured list`);

// the baked tables
const site = loadSiteFirms();
const amer = site.find((f) => f.handle === 'ameralilaw');
ok(!!amer && amer.featured === true && amer.first === true, 'the baked pages know Amer Ali Law as a Featured first partner');
const list = [{ name: 'Z Law', featured: true, rating: 5, count: 900 }, { ...amer }, { name: 'A Law', featured: false, rating: 5, count: 1000 }];
ok(ranked(list)[0].name === 'Amer Ali Law' && ranked(list)[1].name === 'Z Law' && ranked(list)[2].name === 'A Law', 'in a baked table the first partner leads, then the other Featured firms, then the rest by rating');
const firstRow = {
  'ontario/ottawa/real-estate-lawyers.html': (h) => (h.match(/<tr><td><a href="\/([a-z0-9]+)">[^<]+<\/a>(.*?)<\/td>/) || []).slice(1),
  'ontario/index.html': (h) => (h.match(/class="frow" href="\/([a-z0-9]+)"><span class="rname">[^<]+(.*?)<\/span>/) || []).slice(1),
  'ontario/real-estate-lawyers.html': (h) => { const m = h.match(/<article class="pp-card pp-feat">(.*?)<\/article>/s); return m ? [(m[1].match(/<h3><a href="\/([a-z0-9]+)">/) || [])[1], (m[1].match(/<span class="pp-ribbon">.*?Featured<\/span>/) || [''])[0]] : []; },
};
for (const [f, get] of Object.entries(firstRow)) {
  const [handle, label] = get(read(f));
  ok(handle === 'ameralilaw' && /Featured/.test(label || ''), `${f}: Amer Ali Law is the first row and it says Featured`);
}
ok(/1 firm is a Featured partner and is listed first/.test(read('ontario/ottawa/real-estate-lawyers.html')) && /The highest-rated is Marwah Law/.test(read('ontario/ottawa/real-estate-lawyers.html')), 'the Ottawa page still says plainly that the Featured partner is listed first and who is highest rated');

// a profile's nearby firms
ok(/FIRST_SQL/.test(read('src/routes/firm-page.js')) && /\(featured = 1 AND \$\{FIRST_SQL\}\) DESC, featured DESC/.test(read('src/routes/firm-page.js')), "a profile's nearby firms put a Featured first partner first");

// what is never reordered: anything that presents itself as neutral
const neutral = ['src/lib/ai-match.js', 'src/routes/ai.js', 'src/routes/social.js', 'ai-search.js'];
ok(neutral.every((f) => !/partners\.js|FIRST_HANDLES|FIRST_FOR|firstFor|isFirst|FIRST_SQL/.test(read(f))), 'the LawDB AI matcher and My network suggestions are not reordered for a partner');

// ---- Boland Romaine LLP: first in the Featured list for personal injury in Toronto and Aurora (the owner, 14 December 2026)
ok(JSON.stringify(FIRST_FOR) === '{"bolandromainellp":{"injury":["Toronto","Aurora"]}}' && JSON.stringify(firstFor({ handle: 'BolandRomaineLLP' })) === '{"injury":["Toronto","Aurora"]}' && firstFor({ handle: 'marwahlaw' }) === null && firstFor(null) === null && !isFirst({ handle: 'bolandromainellp' }), 'Boland Romaine leads for personal injury in Toronto and Aurora only (it is not a first partner everywhere)');
const bolandRow = (featured) => JSON.stringify({ slug: 'boland-romaine-llp-toronto', handle: 'bolandromainellp', name: 'Boland Romaine LLP', featured });
ok(JSON.stringify(JSON.parse(slimRow(bolandRow(true))).ff) === '{"injury":["Toronto","Aurora"]}' && !('ff' in JSON.parse(slimRow(bolandRow(false)))) && !('first' in JSON.parse(slimRow(bolandRow(true)))) && !('ff' in JSON.parse(slimRow(row(true)))), 'the firm list marks a Featured Boland Romaine (and only while it is Featured; an expired plan puts it back in the ordinary order)');
{
  // `firms` is every firm on the page; featuredMatches is what the page's own filter kept (the Featured firms of the page's region)
  const run = (list, ctx, firmsOnPage = list) => { const featuredMatches = list.slice(); new Function('featuredMatches', 'firms', 'ctx', 'var selectedCase = ctx.c, selectedCityName = ctx.n; ' + PAGE_LINE)(featuredMatches, firmsOnPage, ctx); return featuredMatches.map((f) => f.name); };
  const boland = { name: 'Boland', featured: true, ff: { injury: ['Toronto', 'Aurora'] } }, amer = { name: 'Amer', featured: true, first: true }, z = { name: 'Z', featured: true }, y = { name: 'Y', featured: true };
  const list = [z, amer, y, boland];
  ok(run(list, { c: 'injury', n: 'Toronto' }).join() === 'Boland,Amer,Z,Y', 'personal injury in Toronto: Boland Romaine first, then the other first partner, then the rest in their order');
  ok(run(list, { c: 'injury', n: 'Aurora' })[0] === 'Boland', 'personal injury in Aurora: Boland Romaine first');
  ok(run(list, { c: 'injury', n: 'Ottawa' }).join() === 'Amer,Z,Y,Boland', 'personal injury in Ottawa: not first (it only leads in Toronto and Aurora)');
  ok(run(list, { c: 'family', n: 'Toronto' }).join() === 'Amer,Z,Y,Boland', 'family law in Toronto: not first (it only leads for personal injury)');
  ok(run(list, { c: null, n: 'Toronto' }).join() === 'Amer,Z,Y,Boland' && run(list, { c: 'injury', n: null }).join() === 'Amer,Z,Y,Boland', 'with no case, or no city, chosen: not first');
  ok(run([z, y], { c: 'injury', n: 'Toronto' }).join() === 'Z,Y', 'with neither partner in the list the order is untouched');
  // the Aurora page keeps only the Featured firms of its own region (York and Durham): Boland Romaine is a Toronto firm, so the line adds it, first, when the case and the city are its
  const auroraFiltered = [z, y];
  ok(run(auroraFiltered, { c: 'injury', n: 'Aurora' }, [z, y, boland]).join() === 'Boland,Z,Y', 'personal injury in Aurora: Boland Romaine (a Toronto firm) is added to the Featured list, first');
  ok(run(auroraFiltered, { c: 'injury', n: 'Aurora' }, [z, y]).join() === 'Z,Y' && run(auroraFiltered, { c: 'injury', n: 'Markham' }, [z, y, boland]).join() === 'Z,Y' && run(auroraFiltered, { c: 'family', n: 'Aurora' }, [z, y, boland]).join() === 'Z,Y', 'it is not added for another city, another case, or when the page does not have it');
  const notFeatured = { name: 'Boland', featured: false, ff: { injury: ['Toronto', 'Aurora'] } };
  ok(run(auroraFiltered, { c: 'injury', n: 'Aurora' }, [z, y, notFeatured]).join() === 'Z,Y', 'a firm that is not Featured is never added');
  ok(run([boland, z], { c: 'injury', n: 'Toronto' }, [boland, z, boland]).join() === 'Boland,Z', 'a firm already in the list is not added twice');
  // a page that has no such variables must not break
  const bare = new Function('featuredMatches', 'firms', PAGE_LINE.trim() + '\n return featuredMatches.map(function(f){return f.name;});')(list.slice(), list);
  ok(bare.join() === 'Amer,Z,Y,Boland', 'a page without selectedCase or selectedCityName does not break, and still puts the first partner first');
}
if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nfirst partner checks passed');
