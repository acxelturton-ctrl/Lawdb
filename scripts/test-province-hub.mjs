// The province hub pages (ontario/, alberta/, british-columbia/, manitoba/, quebec/) had no logos and looked thin (the owner, 19 December 2026): the top-rated firms are now logo cards, the numbers
// band is light, there is a call to search the whole province, and the long list of city and practice-area pages folds. scripts/refresh-hub-counts.mjs writes it; city-pages.css / .js style it.
//   node scripts/test-province-hub.mjs
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };
const HUBS = { ontario: 'ON', alberta: 'AB', 'british-columbia': 'BC', manitoba: 'MB', quebec: 'QC' };

for (const [dir, code] of Object.entries(HUBS)) {
  const html = readFileSync(`${dir}/index.html`, 'utf8');
  const rows = [...html.matchAll(/<a class="frow" href="[^"]+">([\s\S]*?)<\/a>/g)].map((m) => m[1]);
  ok(/<section class="seo-city seo-prov" id="firms-list">/.test(html), `${dir}: the section carries the province hub class (the page's own look)`);
  ok(rows.length >= 1 && rows.every((r) => r.startsWith('<span class="rname">')), `${dir}: ${rows.length} firm rows, each still begins with the firm's name (the first-partner check and the tests read it that way)`);
  ok(rows.every((r) => r.endsWith('</span>') && /<span class="rlogo( rmono)?"/.test(r.slice(r.lastIndexOf('<span class="rlogo')))), `${dir}: every row ends with a logo tile, which the style puts first`);
  const imgs = [...html.matchAll(/<span class="rlogo"><img src="\/([^"]+)"/g)].map((m) => m[1]);
  ok(imgs.every((s) => /^(?:images\/logos\/[\w.-]+|img\/[\w-]+)$/.test(s) && existsSync(s)), `${dir}: ${imgs.length} logos, each a file that exists in the repository, none from another site`);
  const monos = [...html.matchAll(/<span class="rlogo rmono" aria-hidden="true"><b>(\p{Lu}{1,2})<\/b><\/span>/gu)]; // \p{Lu}: an initial can carry an accent (É, Quebec and Manitoba)
  ok(imgs.length + monos.length === rows.length, `${dir}: a firm without a logo file gets its initials in a tile (${monos.length}), so no row is left without one`);
  ok(rows.every((r) => /<span class="rrate">/.test(r)), `${dir}: each row has its rating line`);
  const cta = html.match(/<!--hub-cta--><div class="seo-cta">([\s\S]*?)<\/div><!--\/hub-cta-->/);
  ok(!!cta && cta[1].includes(`href="/find-lawyers?province=${code}"`), `${dir}: the call to search the whole province links to /find-lawyers?province=${code}`);
  ok(html.indexOf('<div class="seo-stats">') < html.indexOf('<!--hub-cta-->') && html.indexOf('<!--hub-cta-->') < html.indexOf('<h3>Browse by city</h3>'), `${dir}: the call sits between the numbers and the city list`);
}

const css = readFileSync('city-pages.css', 'utf8'), js = readFileSync('city-pages.js', 'utf8');
ok(/\.seo-prov \.seo-stats \{ background:#fff;/.test(css) && /\.seo-prov \.seo-stats b \{ color:#c9a050; \}/.test(css), 'the numbers band on a province hub is white with gold numbers, not the dark band');
ok(/\.seo-prov \.frow \{ display:grid; grid-template-columns:56px/.test(css) && /\.seo-prov \.frow \.rlogo \{ grid-area:logo;/.test(css), 'the logo sits in the first column of the card, ahead of the name, whatever its place in the markup');
ok(/padding:14px 112px 14px 14px !important/.test(css), 'the room for the Follow button at the right of a row (site.css) is kept');
ok(/\.wrap:has\(\+ \.seo-prov\) \{ padding-bottom:20px; \}/.test(css), 'the blank band under the title is gone');
ok(/\.seo-chips\.seo-fold:not\(\.open\) > a:nth-child\(n\+13\) \{ display:none; \}/.test(css), 'the folded list shows twelve links until it is opened');
ok(/City and practice-area pages/.test(js) && /list\.children\.length < 20\) return;/.test(js) && /'Show all ' \+ total \+ ' pages'/.test(js) && /aria-expanded/.test(js), 'city-pages.js folds the long list and gives the button its state; a short list is left alone');
ok(/im\.closest\('\.rlogo'\)/.test(js) && /classList\.add\('rmono'\)/.test(js), 'a logo that fails to load turns into the firm\'s initials');
ok(/\.seo-city \.seo-wrap > \.seo-cta/.test(js), 'the call to search fades in with the rest of the page');

// the generator is the source of truth: running it again changes nothing, and the styles use palette colours only
let stale = false;
try { execFileSync('node', ['scripts/refresh-hub-counts.mjs', '--check'], { stdio: 'pipe' }); } catch { stale = true; }
ok(!stale, 'scripts/refresh-hub-counts.mjs --check: the hub pages are exactly what the generator writes');
try { execFileSync('node', ['scripts/test-palette.mjs'], { stdio: 'pipe' }); ok(true, 'the new styles use palette colours only (scripts/test-palette.mjs)'); } catch { ok(false, 'the new styles use palette colours only (scripts/test-palette.mjs)'); }

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nprovince hub checks passed');
