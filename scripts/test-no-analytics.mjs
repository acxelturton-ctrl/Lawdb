// No analytics bar, no Google Analytics, no bottom sign-in bar (13 December 2026, the owner: "get rid of the analytics and the sign in button at the bottom").
//   node --no-warnings scripts/test-no-analytics.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

let bad = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${label}`); if (!c) bad++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

ok(!existsSync(new URL('../consent.js', import.meta.url)) && !existsSync(new URL('../scripts/test-consent.mjs', import.meta.url)), 'the analytics choice script and its test are gone');
// nothing the site serves (pages, scripts, the Worker's page builders) names Google's analytics tag or its address
const SKIP = new Set(['node_modules', '.wrangler', '.git', 'docs', 'migrations', 'db', 'data', 'images', 'email-previews', 'scripts']);
const found = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name), st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(html|js|css|jsonc?)$/.test(name) && /googletagmanager|G-4RQ70F9Z15|gtag\(|lawdb\.consent|LawdbConsent|lwcons/.test(readFileSync(p, 'utf8'))) found.push(p.replace(new URL('..', import.meta.url).pathname, ''));
  }
})(new URL('..', import.meta.url).pathname);
ok(!found.length, `no served file loads Google's tag or asks for the analytics choice${found.length ? ' (found in: ' + found.slice(0, 5).join(', ') + ')' : ''}`);
const site = read('site.js');
ok(!/consent/i.test(site), 'site.js loads no consent script');
const home = read('index.html');
ok(!/join-sheet|joinSheet|has-sheet|Find a lawyer you can trust/.test(home), 'the home page has no sign-in bar along the bottom');
const pp = read('privacy-policy.html');
ok(!/data-lw-consent|only if you accept|analytics bar|Change my analytics choice/.test(pp) && /LawDB does not use Google Analytics or any other third-party analytics service/.test(pp) && /id="analytics"/.test(pp), 'the privacy policy says LawDB uses no Google Analytics and has no analytics button');

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); }
console.log('\nno-analytics checks passed');
